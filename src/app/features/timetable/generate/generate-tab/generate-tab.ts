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
  untracked,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { catchError, exhaustMap, forkJoin, of, Subscription, timer } from 'rxjs';

import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ApiResponse } from '../../../../core/models/api-response';
import {
  TimetableDraft,
  TimetableInputs,
  TimetableJob,
  TimetableJobResult,
  TimetableJobStatus,
  TimetableProblem,
  TimetableVersion,
  TimetableVersionItem,
  TimetableVersionStatus,
} from '../../../../core/models/timetable';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { TimetableService } from '../../../../core/services/timetable';
import {
  ConfirmDialog,
  ConfirmDialogData,
} from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { ActionResult } from '../../../../shared/services/action-result';
import { formatApiDateTime, fromApiDateTime } from '../../../../shared/utils/date-time';
import { pluralKey } from '../../../../shared/utils/plural';

import { TimetableInputsStore } from '../../shared/timetable-inputs-store';
import { getWeekPeriods } from '../../shared/timetable-shared';
import { toDraftLessons } from '../../draft-view/draft-shared';
import { DraftView } from '../../draft-view/draft-view/draft-view';
import { DraftCount } from '../draft-count/draft-count';
import { DraftsBar } from '../drafts-bar/drafts-bar';
import { ProblemsList } from '../problems-list/problems-list';


// How often a running generation is asked about (the API suggests 2 to 3
// seconds), and how many failed answers in a row stop the asking.
const POLL_MS = 2500;
const MAX_POLL_FAILURES = 4;

// The same list every time, so "no drafts" is not a change.
const NO_DRAFTS: TimetableDraft[] = [];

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
//   3. the drafts of the last job in one line, and the week of the chosen one
//   4. publishing the chosen draft, for every teacher, student and parent
// With drafts and nothing to fix, 1 is only a line under the drafts, so the
// week is on the first screen.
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
    DraftCount,
    DraftsBar,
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
  private readonly dialog = inject(MatDialog);
  private readonly language = inject(Language);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly inputs = input.required<TimetableInputs>();

  // Admin: can see the drafts.
  readonly canManage = input(false);

  // Not the Admin, or an inactive term: cannot generate.
  readonly readOnly = input(false);

  // The check and the generator use the saved inputs only.
  readonly hasUnsavedInputs = input(false);

  // "Fix" beside a problem that is in another tab.
  readonly openProblem = output<TimetableProblem>();

  // The last generation of the term was asked for (Admin): is there one to
  // show? The page opens on this tab then.
  readonly jobChecked = output<boolean>();

  // A draft was published.
  readonly published = output<void>();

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

  // The last job that ended with drafts. They stay on the screen while a new
  // generation is running.
  private readonly lastDone = signal<TimetableJob | null>(null);

  private readonly shownJob = computed(() => this.isRunning() ? this.lastDone() : this.job());

  // A job that failed can still have drafts.
  readonly drafts = computed(() => this.shownJob()?.versions ?? NO_DRAFTS);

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

  // The chosen draft in full, with its lessons. While another one loads the
  // last one stays on the screen, faded.
  readonly version = signal<TimetableVersion | null>(null);
  readonly versionLoading = signal(false);
  readonly versionError = signal('');

  // "Retry" loads the same draft again.
  private readonly versionReload = signal(0);

  readonly lessons = computed(() => {
    const version = this.version();

    return version ? toDraftLessons(version, this.isArabic()) : [];
  });

  // Every version of the term, read together with the chosen draft.
  private readonly versions = signal<TimetableVersionItem[]>([]);

  // The chosen draft in that list (null while another one is loading).
  private readonly versionItem = computed(() => {

    const id = this.draftId();

    return this.version()?.timetableVersionId === id
      ? this.versions().find(v => v.timetableVersionId === id) ?? null
      : null;
  });

  readonly publishedVersion = computed(() =>
    this.versions().find(v => v.status === TimetableVersionStatus.Published) ?? null
  );

  // Published before, and not any more: another one took its place, or the
  // school changed its current term.
  readonly archivedIds = computed(() =>
    this.versions()
      .filter(v => v.status === TimetableVersionStatus.Archived)
      .map(v => v.timetableVersionId)
  );

  // The chosen draft is one of them: it has no "Publish" button, and a line
  // says why.
  readonly isArchived = computed(() =>
    this.versionItem()?.status === TimetableVersionStatus.Archived
  );

  // The inputs or the published timetable changed after the draft was made:
  // it cannot be published.
  readonly isStale = computed(() => this.versionItem()?.isStale ?? false);

  // Which of the two, for the message.
  readonly isStaleByPublish = computed(() => {

    const createdAt = this.versionItem()?.createdAt;
    const publishedAt = this.publishedVersion()?.publishedAt;

    return !!createdAt && !!publishedAt
      && fromApiDateTime(publishedAt) > fromApiDateTime(createdAt);
  });


  // ===== Publishing =====

  readonly isPublishing = signal(false);

  // The API publishes for the current term only.
  readonly isOtherTerm = computed(() => this.store.selectedTerm()?.isCurrent === false);

  // The button shows for a draft that can be published…
  readonly showsPublish = computed(() =>
    !this.readOnly()
    && !this.isOtherTerm()
    && this.versionItem()?.status === TimetableVersionStatus.Draft
    && !this.isStale()
  );

  // …and waits while something is changing.
  readonly canPublish = computed(() =>
    this.showsPublish()
    && !this.hasUnsavedInputs()
    && !this.isRunning()
    && !this.isStarting()
    && !this.isPublishing()
    && !this.versionLoading()
  );


  // ===== Generating =====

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


  // The card of the check. With drafts on the screen it shows only when there
  // is something to fix; its line is in the bar of the drafts otherwise.
  readonly showsCheck = computed(() => {

    if (this.canManage() && this.jobLoading()) {
      return false;
    }

    return this.drafts().length === 0
      || this.store.readinessError() !== ''
      || (this.store.readiness()?.isReady === false && !this.isRunning());
  });

  readonly showsWarnings = signal(false);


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

  // The three counts in words, for TIMETABLE.GENERATE.SUMMARY.
  summaryTexts(): { sections: string; periods: string; teachers: string } {

    const { sections, periods, teachers } = this.summary();

    const toText = (key: string, count: number): string =>
      this.translate.instant(pluralKey(key, count), { count });

    return {
      sections: toText('TIMETABLE.SECTIONS', sections),
      periods: toText('TIMETABLE.GENERATE.PERIODS', periods),
      teachers: toText('TIMETABLE.GENERATE.TEACHERS', teachers),
    };
  }

  // "Generated 25 December 2026 at 12:15"
  generatedText(): string {

    const time = this.shownJob()?.finishedAt;

    return time
      ? this.translate.instant('TIMETABLE.GENERATE.DRAFTS.GENERATED_AT', {
          time: formatApiDateTime(time, this.isArabic()),
        })
      : '';
  }

  readonly pluralKey = pluralKey;


  constructor() {

    // GET /api/timetable/versions/{id} and the list of the versions: when
    // another draft is chosen, and again after every save (the drafts may be
    // out of date now). Together, so the rowVersion that is sent to publish
    // belongs to the lessons on the screen.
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

      const request = forkJoin({
        list: this.timetableService.getVersions(untracked(this.inputs).academicTermId),
        version: this.timetableService.getVersion(draftId),
      }).subscribe({
        next: ({ list, version }) => {

          this.versionLoading.set(false);

          const failed = ([list, version] as ApiResponse<unknown>[]).find(r => !r.success);

          if (failed) {
            this.showVersionError(this.apiMessageService.getMessage(failed));
            return;
          }

          this.versions.set(list.data);
          this.version.set(version.data);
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
            this.jobChecked.emit(false);
            return;
          }

          this.showJob(response.data);
          this.jobChecked.emit(this.isRunning() || this.drafts().length > 0);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the last generation:', error);

          this.jobLoading.set(false);
          this.jobError.set(this.apiMessageService.getErrorMessage(error));
          this.jobChecked.emit(false);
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


  // "Publish draft 2": asks first, everybody sees it at once.
  publish(): void {

    const draft = this.versionItem();

    if (!draft || !this.canPublish()) {
      return;
    }

    const number = this.drafts()
      .findIndex(d => d.timetableVersionId === draft.timetableVersionId) + 1;

    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        direction: this.language.currentDirection(),
        data: {
          icon: 'publish',
          titleKey: 'TIMETABLE.PUBLISH.TITLE',
          titleParams: { number },
          messageKey: this.publishedVersion()
            ? 'TIMETABLE.PUBLISH.MESSAGE_REPLACES'
            : 'TIMETABLE.PUBLISH.MESSAGE',
          confirmKey: 'TIMETABLE.PUBLISH.CONFIRM',
          tone: 'warn',
        },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(confirmed => {
        if (confirmed) {
          this.sendPublish(draft);
        }
      });
  }

  // POST /api/timetable/versions/{id}/publish
  private sendPublish(draft: TimetableVersionItem): void {

    this.isPublishing.set(true);

    this.timetableService
      .publishVersion(draft.timetableVersionId, draft.rowVersion)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.isPublishing.set(false);
          this.versionReload.update(count => count + 1);

          if (!response.success) {
            this.actionResult.show('error', this.apiMessageService.getMessage(response));
            return;
          }

          this.actionResult.show('success', this.apiMessageService.getMessage(response));
          this.published.emit();
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to publish the draft:', error);

          this.isPublishing.set(false);
          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));

          // The draft (409) or the inputs changed: show them as they are now.
          this.versionReload.update(count => count + 1);
          this.store.loadReadiness();
        },
      });
  }


  // Shows a job, and follows it while it is running.
  private showJob(job: TimetableJob | null): void {

    this.setJob(job);
    this.polling?.unsubscribe();

    if (job && this.isRunning()) {
      this.followJob(job.timetableJobId);
    }
  }

  private setJob(job: TimetableJob | null): void {

    this.job.set(job);

    if (!this.isRunning()) {
      this.lastDone.set(job);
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

        this.setJob(response.data);

        if (!this.isRunning()) {
          this.polling?.unsubscribe();
        }
      });
  }
}
