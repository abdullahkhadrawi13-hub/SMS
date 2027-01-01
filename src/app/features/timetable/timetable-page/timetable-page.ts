import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { map, Observable } from 'rxjs';

import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';

import { TranslatePipe } from '@ngx-translate/core';

import { TimetableProblem } from '../../../core/models/timetable';
import { LeaveConfirmation } from '../../../core/guards/unsaved-changes-guard';
import { Language } from '../../../core/services/language';
import { Permissions } from '../../../core/services/permissions';
import {
  ConfirmDialog,
  ConfirmDialogData,
} from '../../../shared/components/confirm-dialog/confirm-dialog';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import { StateCard } from '../../../shared/components/state-card/state-card';
import { pluralKey } from '../../../shared/utils/plural';

import { getTermLabel, TermOption } from '../../subjects/shared/subjects-shared';

import { GenerateTab } from '../generate/generate-tab/generate-tab';
import { PeriodTimesTab } from '../period-times/period-times-tab/period-times-tab';
import { PublishedTab } from '../published/published-tab/published-tab';
import { SchoolDaysTab } from '../school-days/school-days-tab/school-days-tab';
import { SubjectPeriodsTab } from '../subject-periods/subject-periods-tab/subject-periods-tab';
import { ProblemGuide } from '../shared/problem-guide';
import { ProblemStrip } from '../shared/problem-strip/problem-strip';
import { TimetableInputsStore } from '../shared/timetable-inputs-store';
import { getProblemPlace, TIMETABLE_TABS, TimetableTab } from '../shared/timetable-shared';


// The Timetable page (Admin; the Assistant Principal reads only).
// The admin enters the inputs, tab by tab, and the system builds the
// timetable from them (API Reference, section 16):
//   0. Current         -> published/published-tab (what everybody sees now)
//   1. Period times   -> period-times/period-times-tab
//   2. School days    -> school-days/school-days-tab
//   3. Subject periods -> subject-periods/subject-periods-tab
//   4. Generate        -> generate/generate-tab (the Assistant Principal
//                         sees only the check of the inputs there)
//
// 0 is one view of the page, and 1 to 4 are the steps of the other ("Setup").
// The page holds the header (with the term), the steps and the leave
// question. The saved inputs are in TimetableInputsStore, and each tab owns
// its unsaved changes. The tabs stay alive while switching ([hidden], not
// @if), so those changes are not lost.
//
// The open tab, the term and the class of the third tab are kept in the
// address:
//   /timetable?tab=subjects&termId=5&classId=1
@Component({
  selector: 'app-timetable-page',
  imports: [
    MatIconModule,
    MatTabsModule,
    TranslatePipe,
    PageHeader,
    StateCard,
    PeriodTimesTab,
    SchoolDaysTab,
    SubjectPeriodsTab,
    GenerateTab,
    ProblemStrip,
    PublishedTab,
  ],
  providers: [TimetableInputsStore, ProblemGuide],
  templateUrl: './timetable-page.html',
  styleUrl: './timetable-page.css',
})
export class TimetablePage implements OnInit, LeaveConfirmation {

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly element: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly language = inject(Language);
  private readonly permissions = inject(Permissions);
  private readonly injector = inject(Injector);

  readonly store = inject(TimetableInputsStore);
  private readonly guide = inject(ProblemGuide);

  // Only the Admin can change the inputs.
  readonly canManage = this.permissions.canManageTimetable;

  // The API refuses to change the inputs of an inactive term.
  readonly termInactive = computed(
    () => this.store.selectedTerm()?.isActive === false
  );

  readonly readOnly = computed(
    () => !this.canManage() || this.termInactive()
  );

  readonly activeTab = signal<TimetableTab>('periods');

  // The page opened with no tab in the address (from the sidebar): it starts
  // at the published timetable if there is one. If not, the Admin starts at
  // the drafts if there are any, and at the period times if not.
  // true until that is known.
  private readonly isTabPending = signal(false);

  readonly isChoosingTab = computed(() =>
    this.isTabPending()
    && !this.store.errorMessage()
    && (this.store.isLoading() || this.store.inputs() !== null)
  );

  // What the two tabs found (null: not known yet).
  private readonly hasPublished = signal<boolean | null>(null);
  private readonly hasDrafts = signal<boolean | null>(null);

  // The class picked in the subject periods tab (null: the tab chooses one).
  readonly classId = signal<number | null>(null);

  private readonly publishedTab = viewChild(PublishedTab);
  private readonly generateTab = viewChild(GenerateTab);
  private readonly periodTimesTab = viewChild(PeriodTimesTab);
  private readonly schoolDaysTab = viewChild(SchoolDaysTab);
  private readonly subjectPeriodsTab = viewChild(SubjectPeriodsTab);

  // A dot next to the name of a tab that has unsaved changes.
  readonly periodsChanged = computed(() => this.periodTimesTab()?.hasChanges() ?? false);
  readonly daysChanged = computed(() => this.schoolDaysTab()?.hasChanges() ?? false);
  readonly subjectsChanged = computed(() => this.subjectPeriodsTab()?.hasChanges() ?? false);

  // With unsaved changes the term cannot be changed, so nothing is lost.
  readonly hasChanges = computed(
    () => this.periodsChanged() || this.daysChanged() || this.subjectsChanged()
  );

  // What stops the generation and is fixed there.
  // Not before the first period: everything is still missing then.
  readonly tabErrors = computed(() => {

    const errors = { periods: 0, days: 0, subjects: 0 };

    if (!this.store.inputs()?.periods.length) {
      return errors;
    }

    for (const problem of this.store.readiness()?.problems ?? []) {

      const place = getProblemPlace(problem);

      if (!problem.isWarning && (place === 'periods' || place === 'days' || place === 'subjects')) {
        errors[place]++;
      }
    }

    return errors;
  });

  // The line about the problems, above the input tabs: only after "Fix".
  readonly stripTab = computed(() => {

    const tab = this.activeTab();

    return this.guide.isOn() && !this.readOnly() && tab !== 'generate' && tab !== 'published'
      ? tab
      : null;
  });

  // The Assistant Principal cannot generate, so the last tab is the check.
  readonly generateLabel = computed(
    () => this.canManage() ? 'TIMETABLE.TABS.GENERATE' : 'TIMETABLE.TABS.READINESS'
  );

  // The four steps of "Setup", with what is ready and what is not.
  readonly steps = computed(() => {

    const errors = this.tabErrors();
    const isChecked = !!this.store.inputs()?.periods.length && this.store.readiness() !== null;

    return [
      { tab: 'periods' as const, label: 'TIMETABLE.TABS.PERIODS', errors: errors.periods, isChanged: this.periodsChanged() },
      { tab: 'days' as const, label: 'TIMETABLE.TABS.DAYS', errors: errors.days, isChanged: this.daysChanged() },
      { tab: 'subjects' as const, label: 'TIMETABLE.TABS.SUBJECTS', errors: errors.subjects, isChanged: this.subjectsChanged() },
      { tab: 'generate' as const, label: this.generateLabel(), errors: 0, isChanged: false },
    ].map(step => ({
      ...step,
      isDone: step.tab === 'generate'
        ? this.hasPublished() === true
        : isChecked && step.errors === 0 && !step.isChanged,
    }));
  });

  readonly isSetup = computed(
    () => this.activeTab() !== 'published' && !this.isChoosingTab()
  );

  // "Setup" opens the step that was open last.
  private lastStep: TimetableTab | null = null;

  openSetup(): void {
    if (!this.isSetup()) {
      this.selectTab(this.lastStep ?? (this.hasDrafts() ? 'generate' : 'periods'));
    }
  }

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  readonly pluralKey = pluralKey;

  // The address was written once (see the effect in the constructor).
  private wroteUrl = false;


  constructor() {

    // Keep the address up to date, once the terms are loaded.
    //   - the first time it only fixes the address the page opened with
    //     (no new step for the browser's "Back")
    //   - after that, every tab, term or class the user picks is a new step
    effect(() => {

      if (!this.store.isReady() || this.isChoosingTab()) {
        return;
      }

      this.writeUrl(this.store.termId(), !this.wroteUrl);
      this.wroteUrl = true;
    });

    // "Back" / "Forward": the tab, term and class of that step.
    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe(params => this.syncWithUrl(params));
  }

  ngOnInit(): void {

    const params = this.route.snapshot.queryParamMap;

    this.isTabPending.set(!this.hasTab(params));
    this.activeTab.set(this.readTab(params));
    this.classId.set(this.readId(params, 'classId'));
    this.store.load(this.readId(params, 'termId'));
  }


  selectTab(tab: TimetableTab): void {

    if (tab === 'published' && this.isSetup()) {
      this.lastStep = this.activeTab();
    }

    this.isTabPending.set(false);
    this.activeTab.set(tab);
  }

  isActive(tab: TimetableTab): boolean {
    return this.activeTab() === tab && !this.isChoosingTab();
  }

  // The published tab knows whether there is a published timetable.
  onPublishedChecked(hasPublished: boolean): void {
    this.hasPublished.set(hasPublished);
    this.chooseFirstTab();
  }

  // The generate tab knows whether the term has drafts.
  onJobChecked(hasJob: boolean): void {
    this.hasDrafts.set(hasJob);
    this.chooseFirstTab();
  }

  private chooseFirstTab(): void {

    const hasPublished = this.hasPublished();
    const hasDrafts = this.canManage() ? this.hasDrafts() : false;

    if (!this.isTabPending() || hasPublished === null || (!hasPublished && hasDrafts === null)) {
      return;
    }

    this.selectTab(hasPublished ? 'published' : hasDrafts ? 'generate' : 'periods');
  }

  // A draft was published: show it as everybody sees it.
  onPublished(): void {
    this.publishedTab()?.reload();
    this.goToTab('published');
  }

  // "Copy and edit" on the current timetable: the generate tab makes the copy,
  // and opens it.
  readonly canEditCurrent = computed(() => this.generateTab()?.canCopy() ?? false);
  readonly hasWaitingCopy = computed(() => this.generateTab()?.hasWaitingCopy() ?? false);

  editCurrent(): void {
    this.generateTab()?.editCurrent();
  }

  // The timetables published before: the generate tab reads the list.
  readonly history = computed(() => this.generateTab()?.history() ?? []);

  readonly historyLoading = computed(
    () => this.canManage() && !(this.generateTab()?.versionsChecked() ?? false)
  );

  readonly canCopyPrevious = computed(() => this.generateTab()?.isSaving() === false);

  copyPrevious(versionId: number): void {
    this.generateTab()?.copyTimetable(versionId);
  }

  openCurrentTerm(): void {

    const term = this.store.terms().find(t => t.isCurrent);

    if (term) {
      this.guide.stop();
      this.store.selectTerm(term.academicTermId);
    }
  }

  // "Next" under a tab: the page starts from its top.
  goToTab(tab: TimetableTab): void {

    this.selectTab(tab);

    document.getElementById('main-content')?.scrollTo({ top: 0 });
  }


  // "Fix" beside a problem, or "Next problem": its tab, on its class, with
  // the cursor in the cell to change when the problem is about one.
  goToProblem(problem: TimetableProblem): void {

    const place = getProblemPlace(problem);

    if (place !== 'periods' && place !== 'days' && place !== 'subjects') {
      return;
    }

    this.guide.open(problem);

    if (place === 'subjects' && problem.classId !== null) {
      this.classId.set(problem.classId);
    }

    this.goToTab(place);

    // Once the tab and the class are on the screen.
    afterNextRender(() => this.showProblemCell(problem), { injector: this.injector });
  }

  // The tables name their cells: data-days="class-day",
  // data-subject="subject-section", data-section="section" (a column).
  private showProblemCell(problem: TimetableProblem): void {

    const find = (selector: string) =>
      this.element.nativeElement.querySelector<HTMLElement>(selector);

    const field = getProblemPlace(problem) === 'days'
      ? find(problem.dayOfWeek === null
          ? `[data-days^="${problem.classId}-"] input`
          : `[data-days="${problem.classId}-${problem.dayOfWeek}"] input`)
      : problem.subjectId === null
        ? null
        : find(`[data-subject="${problem.subjectId}-${problem.sectionId}"] input`);

    if (field instanceof HTMLInputElement) {
      field.focus();
      field.select();
      return;
    }

    find(`[data-section="${problem.sectionId}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }


  onTermSelect(value: string): void {

    this.guide.stop();
    this.store.selectTerm(Number(value));
  }

  getTermLabel(term: TermOption): string {
    return getTermLabel(term, this.isArabic());
  }


  // =========================
  // Address
  // =========================

  private writeUrl(termId: number | null, replaceUrl: boolean): void {

    const tab = this.activeTab();

    const urlTree = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: {
        tab,
        termId,
        classId: tab === 'subjects' ? this.classId() : null,
      },
    });

    // Already the address (e.g. after "Back"): nothing to write.
    if (this.router.serializeUrl(urlTree) !== this.router.url) {
      this.router.navigateByUrl(urlTree, { replaceUrl });
    }
  }

  private syncWithUrl(params: ParamMap): void {

    // Before the terms are loaded, ngOnInit() reads the address.
    if (!this.store.isReady()) {
      return;
    }

    const tab = this.readTab(params);
    const termId = this.readId(params, 'termId');

    this.activeTab.set(tab);

    if (tab === 'subjects') {
      this.classId.set(this.readId(params, 'classId'));
    }

    if (termId === this.store.termId()) {
      return;
    }

    const exists = this.store.terms().some(t => t.academicTermId === termId);

    // Another term would drop the unsaved changes: stay on this one,
    // and put it back in the address.
    if (termId === null || !exists || this.hasChanges()) {
      this.writeUrl(this.store.termId(), true);
      return;
    }

    this.store.selectTerm(termId);
  }

  private hasTab(params: ParamMap): boolean {
    return TIMETABLE_TABS.includes(params.get('tab') as TimetableTab);
  }

  private readTab(params: ParamMap): TimetableTab {

    if (this.hasTab(params)) {
      return params.get('tab') as TimetableTab;
    }

    // The link in the sidebar, while the page is open.
    if (this.hasPublished()) {
      return 'published';
    }

    return this.generateTab()?.drafts().length ? 'generate' : 'periods';
  }

  private readId(params: ParamMap, name: 'termId' | 'classId'): number | null {
    const id = Number(params.get(name));

    return Number.isInteger(id) && id > 0 ? id : null;
  }


  // =========================
  // Leaving the page
  // =========================

  // Called by unsavedChangesGuard before the router leaves the page.
  canLeave(): boolean | Observable<boolean> {

    if (!this.hasChanges()) {
      return true;
    }

    return this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        data: {
          icon: 'edit_note',
          titleKey: 'TIMETABLE.LEAVE.TITLE',
          messageKey: 'TIMETABLE.LEAVE.MESSAGE',
          confirmKey: 'TIMETABLE.LEAVE.CONFIRM',
          tone: 'danger',
        },
      })
      .afterClosed()
      .pipe(map(confirmed => confirmed === true));
  }

  // Closing or refreshing the tab: the browser asks its own question.
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasChanges()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
