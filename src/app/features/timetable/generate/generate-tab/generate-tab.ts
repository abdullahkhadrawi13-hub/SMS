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

import { catchError, exhaustMap, forkJoin, map, Observable, of, Subscription, switchMap, timer } from 'rxjs';

import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ApiResponse } from '../../../../core/models/api-response';
import {
  TimetableCopyProblem,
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

import { PreviousTimetableItem } from '../../published/previous-timetable/previous-timetable';
import { TimetableInputsStore } from '../../shared/timetable-inputs-store';
import { getWeekPeriods } from '../../shared/timetable-shared';
import { toDraftLessons } from '../../draft-view/draft-shared';
import { countLocked, LessonLock, LessonSwap } from '../../draft-view/draft-swap';
import { DraftView } from '../../draft-view/draft-view/draft-view';
import { CompareDialog, CompareDialogData } from '../compare-dialog/compare-dialog';
import { DraftCount } from '../draft-count/draft-count';
import { DraftRow, DraftsBar } from '../drafts-bar/drafts-bar';
import { ProblemsList } from '../problems-list/problems-list';
import { SetupSuggestion } from '../setup-suggestion/setup-suggestion';


// How often a running generation is asked about (the API suggests 2 to 3
// seconds), and how many failed answers in a row stop the asking.
const POLL_MS = 2500;
const MAX_POLL_FAILURES = 4;

// The same list every time, so "no drafts" is not a change.
const NO_DRAFTS: TimetableDraft[] = [];

// How many problems of a copy are written; the others are only counted.
const SHOWN_COPY_PROBLEMS = 5;

// What to do after a failed generation (TIMETABLE.GENERATE.ADVICE.<key>).
const ADVICE: Partial<Record<TimetableJobResult, string>> = {
  [TimetableJobResult.NoTimetable]: 'NO_TIMETABLE',
  [TimetableJobResult.TimeRanOut]: 'TIME_RAN_OUT',
  [TimetableJobResult.GeneratorError]: 'TRY_AGAIN',
  [TimetableJobResult.InputsChanged]: 'TRY_AGAIN',
  [TimetableJobResult.Interrupted]: 'TRY_AGAIN',
};


// The "Generate and timetables" tab. The screen says "proposed timetable" for
// a draft of the API, and "current timetable" for the published one:
//   1. the check of the saved inputs (readiness), with a link to each problem
//   2. 1 to 3 drafts: POST jobs, then GET jobs/{id} until the job ends
//   3. the drafts of the last job in one line, and the week of the chosen one
//      (compare-dialog: two or three of them side by side)
//   4. editing a draft: swap two lessons, lock lessons, delete it. The current
//      timetable is never edited: its copy is, and then it is published
//   5. publishing the chosen draft, for every teacher, student and parent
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
    SetupSuggestion,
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

  // The copy of the current timetable is ready to edit, in this tab.
  readonly copyOpened = output<void>();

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

  // The drafts of that job. A job that failed can still have some; when it has
  // none, the ones from before it are still there (with their locked lessons).
  private readonly proposals = computed<TimetableDraft[]>(() => {

    const drafts = this.shownJob()?.versions ?? NO_DRAFTS;

    if (drafts.length > 0 || !this.isFailed()) {
      return drafts;
    }

    const generated = this.versions().filter(v => v.timetableJobId !== null);
    const lastJobId = Math.max(...generated.map(v => v.timetableJobId!));

    return generated
      .filter(v => v.timetableJobId === lastJobId)
      .sort((a, b) => a.timetableVersionId - b.timetableVersionId);
  });

  // Every version of the term, read together with the chosen draft.
  private readonly versions = signal<TimetableVersionItem[]>([]);

  // The list was asked for (also when that failed).
  readonly versionsChecked = signal(false);

  // The timetables of the term that were published before, newest first. The
  // API gives only when each one was published: it ended when the next one
  // took its place (null: the term ended first, and that day is not known).
  readonly history = computed<PreviousTimetableItem[]>(() => {

    const published = this.versions()
      .filter(v => v.publishedAt !== null && v.status !== TimetableVersionStatus.Draft)
      .sort((a, b) =>
        fromApiDateTime(b.publishedAt!).getTime() - fromApiDateTime(a.publishedAt!).getTime()
      );

    return published
      .map((v, index) => ({
        timetableVersionId: v.timetableVersionId,
        publishedAt: v.publishedAt!,
        until: published[index - 1]?.publishedAt ?? null,
        status: v.status,
      }))
      .filter(v => v.status === TimetableVersionStatus.Archived);
  });

  private readonly deletedIds = signal<number[]>([]);

  // The bar: the drafts of the generation, then the copies of the current
  // timetable (also the one that was published after that generation).
  readonly drafts = computed<DraftRow[]>(() => {

    const proposals = this.proposals();
    const generatedAt = proposals[0]?.createdAt;

    const toRow = (draft: TimetableDraft, index: number, isCopy: boolean): DraftRow => {

      // Its numbers change when it is edited.
      const item = this.versions().find(v => v.timetableVersionId === draft.timetableVersionId);
      const isCurrent = item?.status === TimetableVersionStatus.Published;

      return {
        timetableVersionId: draft.timetableVersionId,
        kind: isCurrent ? 'CURRENT' : isCopy ? 'COPY' : 'PROPOSAL',
        number: index + 1,
        teacherGaps: (item ?? draft).teacherGaps,
        repeatedSubjects: (item ?? draft).repeatedSubjects,
        isUnderReview: item?.isUnderReview ?? false,
        isArchived: item?.status === TimetableVersionStatus.Archived,
      };
    };

    const copies = this.versions()
      .filter(v => v.timetableJobId === null && (
        v.status === TimetableVersionStatus.Draft
        || (v.status === TimetableVersionStatus.Published
          && (!generatedAt || fromApiDateTime(v.createdAt) > fromApiDateTime(generatedAt)))
      ))
      .sort((a, b) => a.timetableVersionId - b.timetableVersionId);

    return [
      ...proposals.map((draft, index) => toRow(draft, index, false)),
      ...copies.map((copy, index) => toRow(copy, index, true)),
    ].filter(row => !this.deletedIds().includes(row.timetableVersionId));
  });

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

  // The first one after a new generation, and when the chosen one is deleted.
  readonly draftId = linkedSignal<{ firstId?: number; ids: number[] }, number | null>({
    source: () => ({
      firstId: this.proposals()[0]?.timetableVersionId,
      ids: this.drafts().map(d => d.timetableVersionId),
    }),
    computation: ({ firstId, ids }, previous) =>
      previous?.value && previous.source.firstId === firstId && ids.includes(previous.value)
        ? previous.value
        : ids[0] ?? null,
  });

  private readonly draftRow = computed(
    () => this.drafts().find(d => d.timetableVersionId === this.draftId()) ?? null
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

  // The chosen draft in the list (null while another one is loading).
  private readonly versionItem = computed(() => {

    const id = this.draftId();

    return this.version()?.timetableVersionId === id
      ? this.versions().find(v => v.timetableVersionId === id) ?? null
      : null;
  });

  readonly publishedVersion = computed(() =>
    this.versions().find(v => v.status === TimetableVersionStatus.Published) ?? null
  );

  // Published before, and not any more (another one took its place, or the
  // school changed its current term): it has no "Publish" button, and a line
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


  // ===== Editing =====

  readonly isSaving = signal(false);

  readonly isDraft = computed(() => this.versionItem()?.status === TimetableVersionStatus.Draft);

  readonly canDelete = computed(() => !this.readOnly() && this.isDraft());

  readonly canEdit = computed(() => this.canDelete() && !this.isStale() && !this.isPublishing());

  readonly lockedCount = computed(() =>
    this.canEdit() ? countLocked(this.lessons()) : 0
  );

  // The last swap in the chosen draft (null: none since it opened).
  readonly swapped = linkedSignal<number | null, LessonSwap | null>({
    source: this.draftId,
    computation: () => null,
  });

  readonly isCurrentChosen = computed(() => this.draftRow()?.kind === 'CURRENT');
  readonly isCopyChosen = computed(() => this.draftRow()?.kind === 'COPY');

  // The chosen copy is of a timetable that was published before.
  readonly isCopyOfPrevious = computed(() => {

    const sourceId = this.versionItem()?.sourceVersionId;

    return this.history().some(v => v.timetableVersionId === sourceId);
  });

  // The copy of the current timetable that was not published yet.
  private readonly waitingCopy = computed(() =>
    this.versions().find(v =>
      v.timetableJobId === null
      && v.status === TimetableVersionStatus.Draft
      && !v.isStale
    ) ?? null
  );

  readonly hasWaitingCopy = computed(() => this.waitingCopy() !== null);

  // There is a current timetable to copy.
  readonly canCopy = computed(() =>
    !this.readOnly() && !this.isSaving() && this.publishedVersion() !== null
  );

  // What stops the new copy from being published (known only when it is made).
  private readonly copyProblems = signal<{ versionId: number; problems: TimetableCopyProblem[] } | null>(null);

  readonly copyProblemTexts = computed(() => {

    const copy = this.copyProblems();
    const isShown = copy !== null && copy.versionId === this.draftId() && this.isDraft();

    return isShown
      ? copy.problems.map(p => this.isArabic() ? p.messageAr : p.messageEn)
      : [];
  });

  readonly shownCopyProblems = computed(() => this.copyProblemTexts().slice(0, SHOWN_COPY_PROBLEMS));


  // ===== Comparing =====

  // The proposals and the copy. The API compares drafts only.
  readonly comparable = computed(() =>
    this.drafts().filter(d => d.kind !== 'CURRENT' && !d.isArchived)
  );

  compare(): void {

    this.dialog
      .open<CompareDialog, CompareDialogData, number>(CompareDialog, {
        width: '720px',
        maxWidth: '95vw',
        maxHeight: '90vh',
        // Shared dialog panel (styles.css): full screen on the phone
        panelClass: 'form-dialog',
        direction: this.language.currentDirection(),
        data: { drafts: this.comparable() },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(versionId => {
        if (versionId) {
          this.draftId.set(versionId);
        }
      });
  }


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
    && !this.isSaving()
    && this.copyProblemTexts().length === 0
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

  // The AI assistant can suggest the days and the periods that are missing
  // (the period times come first: everything is counted from them).
  readonly showsSuggestion = computed(() =>
    this.canManage()
    && !this.readOnly()
    && !this.hasUnsavedInputs()
    && !this.isRunning()
    && !this.isStarting()
    && this.inputs().periods.length > 0
    && this.store.readiness() !== null
    // A complete setup can be suggested again until a timetable is published.
    && (!this.store.readiness()!.isReady || (this.versionsChecked() && this.publishedVersion() === null))
  );

  // The admin approved the suggestion: generate as soon as the check of the
  // saved inputs says they are ready.
  readonly generateWhenReady = signal(false);

  generateSuggested(): void {
    // One is enough to look at, and each one takes about a minute.
    this.draftCount.set(1);
    this.generateWhenReady.set(true);
  }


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

    const job = this.shownJob();
    const time = job?.versions.length ? job.finishedAt : this.proposals()[0]?.createdAt;

    return time
      ? this.translate.instant('TIMETABLE.GENERATE.DRAFTS.GENERATED_AT', {
          time: formatApiDateTime(time, this.isArabic()),
        })
      : '';
  }

  readonly pluralKey = pluralKey;


  constructor() {

    effect(() => {
      if (!this.generateWhenReady() || this.store.readinessLoading()) {
        return;
      }

      const canGenerate = this.canGenerate();

      untracked(() => {
        this.generateWhenReady.set(false);

        // Not ready: the list of the problems says why.
        if (canGenerate) {
          this.generate();
        }
      });
    });

    // GET /api/timetable/versions/{id} and the list of the versions: when
    // another draft is chosen, and again after every save (the drafts may be
    // out of date now). Together, so the rowVersion that is sent to publish
    // belongs to the lessons on the screen.
    effect((onCleanup) => {

      const draftId = this.draftId();

      this.store.readiness()?.inputsFingerprint;
      this.versionReload();

      this.versionError.set('');

      // Not the Admin, or the last generation is not known yet.
      if (!this.canManage() || this.jobLoading()) {
        return;
      }

      this.versionLoading.set(draftId !== null);

      // The list also without a draft: there can be a copy of the current
      // timetable, and nothing generated.
      const request = forkJoin({
        list: this.timetableService.getVersions(untracked(this.inputs).academicTermId),
        version: draftId === null ? of(null) : this.timetableService.getVersion(draftId),
      }).subscribe({
        next: ({ list, version }) => {

          this.versionLoading.set(false);
          this.versionsChecked.set(true);

          const failed = ([list, version] as (ApiResponse<unknown> | null)[]).find(r => r?.success === false);

          if (failed) {
            this.showVersionError(this.apiMessageService.getMessage(failed));
            return;
          }

          this.versions.set(list.data);
          this.version.set(version?.data ?? null);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the draft:', error);

          this.versionLoading.set(false);
          this.versionsChecked.set(true);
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
  // keepLocks: the locked lessons of the chosen draft stay in their places.
  generate(keepLocks = false): void {

    if (!this.canGenerate()) {
      return;
    }

    this.isStarting.set(true);
    this.jobError.set('');

    this.timetableService
      .createJob({
        academicTermId: this.inputs().academicTermId,
        options: this.draftCount(),
        ...(keepLocks ? { fromVersionId: this.draftId()! } : {}),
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


  // =========================
  // Editing
  // =========================

  // PUT /api/timetable/versions/{id}/swap
  onSwap(swap: LessonSwap): void {

    const toPlace = ({ day, period }: LessonSwap['first']) => ({ dayOfWeek: day, periodNumber: period });

    this.saveEdit(
      ({ timetableVersionId, rowVersion }) => this.timetableService.swapLessons(timetableVersionId, {
        rowVersion,
        sectionId: swap.sectionId,
        first: toPlace(swap.first),
        second: toPlace(swap.second),
      }),

      // The line above the week says it, with "Undo".
      () => this.swapped.set(swap)
    );
  }

  // PUT /api/timetable/versions/{id}/locks
  onLock({ isLocked, lessons }: LessonLock): void {

    this.saveEdit(
      ({ timetableVersionId, rowVersion }) => this.timetableService.lockLessons(timetableVersionId, {
        rowVersion,
        isLocked,
        lessons: lessons.map(l => ({
          sectionId: l.sectionId,
          dayOfWeek: l.day,
          periodNumber: l.period,
        })),
      }),
      (message) => this.actionResult.show('success', message)
    );
  }

  // Sends a change of the chosen draft, then reads its lessons again. Both
  // show together: the numbers, the rowVersion and the week.
  private saveEdit(
    send: (draft: TimetableVersionItem) => Observable<ApiResponse<TimetableVersionItem>>,
    onSaved: (message: string) => void
  ): void {

    const draft = this.versionItem();

    if (!draft || !this.canEdit() || this.isSaving()) {
      return;
    }

    this.isSaving.set(true);

    send(draft)
      .pipe(
        switchMap(saved => saved.success
          ? this.timetableService.getVersion(draft.timetableVersionId).pipe(
              map(version => ({ saved, version }))
            )
          : of({ saved, version: null })
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ saved, version }) => {

          this.isSaving.set(false);

          if (!saved.success) {
            this.showEditError(this.apiMessageService.getMessage(saved));
            return;
          }

          this.versions.update(list => list.map(v =>
            v.timetableVersionId === saved.data.timetableVersionId ? saved.data : v
          ));

          // Another one was chosen in the meantime: nothing to show.
          if (version?.success && this.draftId() === draft.timetableVersionId) {
            this.version.set(version.data);
            onSaved(this.apiMessageService.getMessage(saved));
          }
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to change the draft:', error);

          this.isSaving.set(false);
          this.showEditError(this.apiMessageService.getErrorMessage(error));
        },
      });
  }

  // The draft may have changed in another window (409): show it as it is now.
  private showEditError(message: string): void {
    this.actionResult.show('error', message);
    this.versionReload.update(count => count + 1);
  }


  // "Copy and edit" on the current timetable: it is not edited, its copy is.
  // With a copy that waits already, that one opens.
  editCurrent(): void {

    const waiting = this.waitingCopy();
    const current = this.publishedVersion();

    if (waiting) {
      this.draftId.set(waiting.timetableVersionId);
      this.copyOpened.emit();
      return;
    }

    if (current) {
      this.copyTimetable(current.timetableVersionId);
    }
  }

  // Copies the current timetable, or one that was published before. There is
  // one copy at a time: with another one it asks first, and then replaces it.
  copyTimetable(versionId: number): void {

    if (this.readOnly() || this.isSaving()) {
      return;
    }

    const oldCopies = this.versions()
      .filter(v => v.timetableJobId === null && v.status === TimetableVersionStatus.Draft)
      .map(v => v.timetableVersionId);

    if (oldCopies.length === 0) {
      this.sendCopy(versionId, []);
      return;
    }

    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        direction: this.language.currentDirection(),
        data: {
          icon: 'content_copy',
          titleKey: 'TIMETABLE.COPY.REPLACE_TITLE',
          messageKey: 'TIMETABLE.COPY.REPLACE_MESSAGE',
          confirmKey: 'TIMETABLE.COPY.REPLACE_CONFIRM',
          tone: 'danger',
        },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(confirmed => {
        if (confirmed) {
          this.sendCopy(versionId, oldCopies);
        }
      });
  }

  // POST /api/timetable/versions/{id}/clone, then DELETE the old copies.
  // In this order: when the copy is refused, the old one is still there.
  private sendCopy(versionId: number, oldCopies: number[]): void {

    this.isSaving.set(true);

    this.timetableService
      .copyVersion(versionId)
      .pipe(
        switchMap(response => {

          if (!response.success || oldCopies.length === 0) {
            return of(response);
          }

          return forkJoin(oldCopies.map(id =>
            this.timetableService.deleteVersion(id).pipe(
              map(deleted => deleted.success ? id : null),
              catchError((error: HttpErrorResponse) => {
                console.error('Failed to delete the old copy:', error);
                return of(null);
              })
            )
          )).pipe(
            // One that was not deleted stays in the bar, with its bin.
            map(ids => {
              this.removeVersions(ids.filter(id => id !== null));
              return response;
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {

          this.isSaving.set(false);

          if (!response.success) {
            this.showEditError(this.apiMessageService.getMessage(response));
            return;
          }

          const { version, problems } = response.data;

          // No message: the copy opens, and its line says what to do.
          this.versions.update(list => [version, ...list]);
          this.copyProblems.set({ versionId: version.timetableVersionId, problems });
          this.draftId.set(version.timetableVersionId);
          this.copyOpened.emit();
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to copy the timetable:', error);

          this.isSaving.set(false);
          this.showEditError(this.apiMessageService.getErrorMessage(error));
        },
      });
  }

  private removeVersions(ids: number[]): void {
    this.deletedIds.update(deleted => [...deleted, ...ids]);
    this.versions.update(list => list.filter(v => !ids.includes(v.timetableVersionId)));
  }


  // The bin: asks first, it cannot be brought back.
  deleteDraft(): void {

    const draft = this.versionItem();
    const row = this.draftRow();

    if (!draft || !row || !this.canDelete() || this.isSaving()) {
      return;
    }

    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        direction: this.language.currentDirection(),
        data: {
          icon: 'delete',
          titleKey: 'TIMETABLE.DELETE.TITLE',
          titleParams: { name: this.getName(row) },
          messageKey: 'TIMETABLE.DELETE.MESSAGE',
          confirmKey: 'TIMETABLE.DELETE.CONFIRM',
          tone: 'danger',
        },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(confirmed => {
        if (confirmed) {
          this.sendDelete(draft.timetableVersionId);
        }
      });
  }

  // DELETE /api/timetable/versions/{id}
  private sendDelete(versionId: number): void {

    this.isSaving.set(true);

    this.timetableService
      .deleteVersion(versionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.isSaving.set(false);

          if (!response.success) {
            this.showEditError(this.apiMessageService.getMessage(response));
            return;
          }

          this.removeVersions([versionId]);
          this.actionResult.show('success', this.apiMessageService.getMessage(response));
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to delete the draft:', error);

          this.isSaving.set(false);
          this.showEditError(this.apiMessageService.getErrorMessage(error));
        },
      });
  }

  // "Proposal 2", "Copy for editing"
  private getName({ kind, number }: DraftRow): string {
    return this.translate.instant('TIMETABLE.GENERATE.DRAFTS.NAME.' + kind, { number });
  }


  // "Publish proposal 2": asks first, everybody sees it at once.
  publish(): void {

    const draft = this.versionItem();
    const row = this.draftRow();

    if (!draft || !row || !this.canPublish()) {
      return;
    }

    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        direction: this.language.currentDirection(),
        data: {
          icon: 'publish',
          titleKey: 'TIMETABLE.PUBLISH.TITLE',
          titleParams: { name: this.getName(row) },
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
