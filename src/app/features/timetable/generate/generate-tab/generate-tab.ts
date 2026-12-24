import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { catchError, exhaustMap, of, Subscription, timer } from 'rxjs';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { TranslatePipe } from '@ngx-translate/core';

import {
  TimetableInputs,
  TimetableJob,
  TimetableJobResult,
  TimetableJobStatus,
  TimetableVersion,
} from '../../../../core/models/timetable';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { TimetableService } from '../../../../core/services/timetable';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { ActionResult } from '../../../../shared/services/action-result';
import { pluralKey } from '../../../../shared/utils/plural';

import { TimetableInputsStore } from '../../shared/timetable-inputs-store';
import { getWeekPeriods } from '../../shared/timetable-shared';
import { DraftView } from '../../draft-view/draft-view/draft-view';
import { DraftsTable } from '../drafts-table/drafts-table';
import { ProblemsList, ProblemTab } from '../problems-list/problems-list';


// How often a running generation is asked about (the API suggests 2 to 3
// seconds), and how many failed answers in a row stop the asking.
const POLL_MS = 2500;
const MAX_POLL_FAILURES = 4;

// What to do after a failed generation (TIMETABLE.GENERATE.ADVICE.<key>).
const ADVICE: Partial<Record<TimetableJobResult, string>> = {
  [TimetableJobResult.NoTimetable]: 'NO_TIMETABLE',
  [TimetableJobResult.TimeRanOut]: 'TIME_RAN_OUT',
  [TimetableJobResult.GeneratorError]: 'TRY_AGAIN',
  [TimetableJobResult.InputsChanged]: 'TRY_AGAIN',
  [TimetableJobResult.Interrupted]: 'TRY_AGAIN',
};


// The "Generate and drafts" tab:
//   1. the check of the saved inputs (readiness), with a link to each problem
//   2. 1 to 3 drafts: POST jobs, then GET jobs/{id} until the job ends
//   3. the drafts of the last job, compared, and the week of the chosen one
//
// The generation runs in the server: the page can be closed, and opening it
// again finds the job with GET jobs/latest.
//
// The jobs are for the Admin only. The Assistant Principal sees the check.
@Component({
  selector: 'app-generate-tab',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    TranslatePipe,
    DraftsTable,
    DraftView,
    ProblemsList,
    StateCard,
  ],
  templateUrl: './generate-tab.html',
  styleUrl: './generate-tab.css',
})
export class GenerateTab implements OnInit {

  readonly store = inject(TimetableInputsStore);

  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly language = inject(Language);
  private readonly destroyRef = inject(DestroyRef);

  readonly inputs = input.required<TimetableInputs>();

  // Admin: can see the drafts.
  readonly canManage = input(false);

  // Not the Admin, or an inactive term: cannot generate.
  readonly readOnly = input(false);

  // The check and the generator use the saved inputs only.
  readonly hasUnsavedInputs = input(false);

  // "Fix" beside a problem that is in another tab.
  readonly openTab = output<ProblemTab>();

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // ===== The last job of the term =====

  readonly job = signal<TimetableJob | null>(null);
  readonly jobLoading = signal(false);
  readonly jobError = signal('');
  readonly isStarting = signal(false);

  private polling?: Subscription;

  readonly isRunning = computed(() => {
    const status = this.job()?.status;

    return status === TimetableJobStatus.Waiting || status === TimetableJobStatus.Running;
  });

  readonly isFailed = computed(() => this.job()?.status === TimetableJobStatus.Failed);

  // A job that failed can still have drafts.
  readonly drafts = computed(() => this.isRunning() ? [] : this.job()?.versions ?? []);

  readonly jobMessage = computed(() => {
    const job = this.job();

    return job ? (this.isArabic() ? job.messageAr : job.messageEn) : '';
  });

  readonly advice = computed(() => {
    const result = this.job()?.resultCode;

    return result ? ADVICE[result] ?? null : null;
  });

  // Fewer drafts than asked for: the message of the backend says so.
  readonly hasFewerDrafts = computed(
    () => this.job()?.resultCode === TimetableJobResult.FewerDrafts
  );


  // ===== The chosen draft =====

  // The first one after a new generation.
  readonly draftId = linkedSignal<number | null>(
    () => this.drafts()[0]?.timetableVersionId ?? null
  );

  readonly draftNumber = computed(
    () => this.drafts().findIndex(d => d.timetableVersionId === this.draftId()) + 1
  );

  // The chosen draft in full, with its lessons. While another one loads the
  // last one stays on the screen, faded.
  readonly version = signal<TimetableVersion | null>(null);
  readonly versionLoading = signal(false);
  readonly versionError = signal('');

  // "Retry" loads the same draft again.
  private readonly versionReload = signal(0);

  // The inputs changed after the drafts were made: the same for every draft
  // of a job, like the number of cells.
  readonly isStale = computed(() => this.version()?.isStale ?? false);

  readonly cellCount = computed(() =>
    this.version()?.sections.reduce((sum, s) => sum + s.lessons.length, 0) ?? null
  );


  // ===== Generating =====

  readonly draftCounts = [1, 2, 3] as const;
  readonly draftCount = signal<number>(3);

  readonly canGenerate = computed(() =>
    !this.readOnly()
    && !this.hasUnsavedInputs()
    && !this.isRunning()
    && !this.isStarting()
    && !this.jobLoading()
    && !this.store.readinessLoading()
    && (this.store.readiness()?.isReady ?? false)
  );


  // ===== What will be generated =====

  readonly summary = computed(() => {

    const { classes, weeklyDaysOff } = this.inputs();

    let sections = 0;
    let periods = 0;
    const teachers = new Set<number>();

    for (const schoolClass of classes) {

      const week = getWeekPeriods(schoolClass, weeklyDaysOff);

      if (week === 0) {
        continue;
      }

      sections += schoolClass.sections.length;
      periods += schoolClass.sections.length * week;

      for (const section of schoolClass.subjects.flatMap(s => s.sections)) {
        if (section.teacherId !== null && section.weeklyPeriods > 0) {
          teachers.add(section.teacherId);
        }
      }
    }

    return { sections, periods, teachers: teachers.size };
  });

  readonly pluralKey = pluralKey;


  constructor() {

    // GET /api/timetable/versions/{id}: when another draft is chosen, and
    // again after every save (the drafts may be out of date now).
    effect((onCleanup) => {

      const draftId = this.draftId();

      this.store.readiness()?.inputsFingerprint;
      this.versionReload();

      this.versionError.set('');

      if (draftId === null) {
        this.version.set(null);
        this.versionLoading.set(false);
        return;
      }

      this.versionLoading.set(true);

      const request = this.timetableService.getVersion(draftId).subscribe({
        next: (response) => {

          this.versionLoading.set(false);

          if (!response.success) {
            this.showVersionError(this.apiMessageService.getMessage(response));
            return;
          }

          this.version.set(response.data);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the draft:', error);

          this.versionLoading.set(false);
          this.showVersionError(this.apiMessageService.getErrorMessage(error));
        },
      });

      onCleanup(() => request.unsubscribe());
    });
  }

  private showVersionError(message: string): void {
    this.version.set(null);
    this.versionError.set(message);
  }

  retryVersion(): void {
    this.versionReload.update(count => count + 1);
  }

  ngOnInit(): void {
    if (this.canManage()) {
      this.loadLatestJob();
    }
  }


  // GET /api/timetable/jobs/latest
  loadLatestJob(): void {

    this.polling?.unsubscribe();
    this.jobLoading.set(true);
    this.jobError.set('');

    this.timetableService
      .getLatestJob(this.inputs().academicTermId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.jobLoading.set(false);

          if (!response.success) {
            this.jobError.set(this.apiMessageService.getMessage(response));
            return;
          }

          this.showJob(response.data);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the last generation:', error);

          this.jobLoading.set(false);
          this.jobError.set(this.apiMessageService.getErrorMessage(error));
        },
      });
  }


  // POST /api/timetable/jobs
  generate(): void {

    if (!this.canGenerate()) {
      return;
    }

    this.isStarting.set(true);
    this.jobError.set('');

    this.timetableService
      .createJob({
        academicTermId: this.inputs().academicTermId,
        options: this.draftCount(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.isStarting.set(false);

          if (!response.success) {
            this.actionResult.show('error', this.apiMessageService.getMessage(response));
            return;
          }

          // Already running (started in another window): that job shows.
          this.showJob(response.data.job);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to start the generation:', error);

          this.isStarting.set(false);
          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));

          // The inputs may not be ready any more (a teacher was removed).
          this.store.loadReadiness();
        },
      });
  }


  // Shows a job, and follows it while it is running.
  private showJob(job: TimetableJob | null): void {

    this.job.set(job);
    this.polling?.unsubscribe();

    if (job && this.isRunning()) {
      this.followJob(job.timetableJobId);
    }
  }

  // GET /api/timetable/jobs/{id} until the job ends.
  private followJob(jobId: number): void {

    let failures = 0;

    this.polling = timer(POLL_MS, POLL_MS)
      .pipe(
        // One question at a time, even when an answer is slow.
        exhaustMap(() => this.timetableService.getJob(jobId).pipe(
          catchError((error: HttpErrorResponse) => {
            console.error('Failed to ask about the generation:', error);
            return of(error);
          })
        )),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(response => {

        // A short network problem is not shown: the next question may work.
        if (response instanceof HttpErrorResponse) {

          failures++;

          if (failures >= MAX_POLL_FAILURES) {
            this.polling?.unsubscribe();
            this.job.set(null);
            this.jobError.set(this.apiMessageService.getErrorMessage(response));
          }

          return;
        }

        failures = 0;

        if (!response.success) {
          return;
        }

        this.job.set(response.data);

        if (!this.isRunning()) {
          this.polling?.unsubscribe();
        }
      });
  }
}
