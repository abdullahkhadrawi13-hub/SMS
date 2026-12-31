import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  Injector,
  OnInit,
  output,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';

import { MatDialog } from '@angular/material/dialog';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, forkJoin, map, Observable, of, Subscription } from 'rxjs';

import { RecordProgress } from '../record-progress/record-progress';
import { RecordSelector } from '../record-selector/record-selector';
import { RecordSheet } from '../record-sheet/record-sheet';
import {
  PickBoard,
  toSectionGroups
} from '../../../../shared/components/pick-board/pick-board';
import { DayOffCard } from '../../shared/day-off-card/day-off-card';

import {
  AttendanceDraft,
  AttendanceSheetStats,
  AttendanceSheetTarget,
  AttendanceStatusChange,
  SectionName,
  fromApiDate,
  getDayOff,
  toApiDate,
  toDaySections,
  todayApiDate
} from '../../shared/attendance-shared';

import { ApiResponse } from '../../../../core/models/api-response';
import { ApiMessageService } from '../../../../core/services/api-message';
import { AttendanceService } from '../../../../core/services/attendance';
import { AttendanceAccessService } from '../../../../core/services/attendance-access';
import { DashboardService } from '../../../../core/services/dashboard';
import { ExpiredSession } from '../../../../core/services/expired-session';
import { Language } from '../../../../core/services/language';
import { SchoolClassesService } from '../../../../core/services/school-classes';
import { SectionsService } from '../../../../core/services/sections';
import {
  ConfirmDialog,
  ConfirmDialogData
} from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { ActionResult } from '../../../../shared/services/action-result';
import { SchoolClassSimpleDto } from '../../../../core/models/school-class';
import { ActiveSectionDto } from '../../../../core/models/section';
import {
  ATTENDANCE_PRESENT,
  AttendanceDaySections,
  AttendanceEntry,
  AttendanceSheet as AttendanceSheetData,
  AttendanceSummarySection
} from '../../../../core/models/attendance';

// The result of one save request (one POST or one PUT).
// The message always comes from the backend (Arabic or English).
interface AttendanceSaveResult {
  success: boolean;
  message: string;

  // The HTTP status of a failed request (0 = no answer from the server).
  errorStatus?: number;
}

// The "Record attendance" tab of the attendance page:
// pick a class, a section and a date (record-selector), then mark each
// student present or absent and save (record-sheet).
// This component owns all the data of the tab and talks to the API;
// the two children only show it.
//
// The selection is kept in the URL, next to the tab:
//   /attendance?classId=3&sectionId=12&date=2026-11-10
// so a refresh (or a link) opens the same sheet again. "date" is left
// out when it is today. A change of the selection replaces the URL
// (it is not a new step for the browser's "Back").
//
// Unsaved changes are not lost by mistake:
//   - leaving the page asks first (unsavedChangesGuard + canLeave()),
//   - closing or refreshing the tab asks the browser's question (beforeunload),
//   - a save that fails (no internet) keeps the sheet on the screen,
//   - the session ends (401): the choices come back after the login
//     (ExpiredSession).
//
// On a day off (a weekly day off or a holiday) nothing new can be recorded:
// a card says so in the place of the sheet. A section that already has
// records opens its sheet to correct them only.
@Component({
  selector: 'app-record-tab',
  imports: [
    RecordProgress,
    RecordSelector,
    RecordSheet,
    DayOffCard,
    PickBoard,
    TranslatePipe
  ],
  templateUrl: './record-tab.html',
  styleUrl: './record-tab.css',
})
export class RecordTab implements OnInit {

  private readonly attendanceService = inject(AttendanceService);
  private readonly dashboardService = inject(DashboardService);
  private readonly attendanceAccess = inject(AttendanceAccessService);
  private readonly classesService = inject(SchoolClassesService);
  private readonly sectionsService = inject(SectionsService);

  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly dialog = inject(MatDialog);
  private readonly expiredSession = inject(ExpiredSession);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(Language);

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  // Today in the API format (YYYY-MM-DD). Future dates are not allowed.
  readonly today = todayApiDate();

  // The attendance officer records today only: the date is locked.
  // (my-access is already loaded: attendanceAccessGuard waits for it.)
  readonly todayOnly = this.attendanceAccess.todayOnly;

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // =========================
  // Selection
  // =========================

  readonly classes = signal<SchoolClassSimpleDto[]>([]);
  readonly sections = signal<ActiveSectionDto[]>([]);
  readonly sectionsLoading = signal(false);

  readonly classId = signal<number | null>(null);
  readonly sectionId = signal<number | null>(null);
  readonly date = signal(this.today);


  // =========================
  // Sheet
  // =========================

  // The sheet as saved in the backend.
  readonly sheet = signal<AttendanceSheetData | null>(null);

  // The status chosen on the screen for each student (not saved yet).
  readonly draft = signal<AttendanceDraft>({});

  readonly sheetLoading = signal(false);
  readonly sheetError = signal<string | null>(null);
  readonly saving = signal(false);

  readonly stats = computed<AttendanceSheetStats>(() => {

    const draft = this.draft();
    const isDayOff = this.sheet()?.isDayOff === true;

    const stats: AttendanceSheetStats = {
      total: 0,
      present: 0,
      absent: 0,
      unmarked: 0,
      unrecorded: 0,
      changes: 0
    };

    for (const student of this.sheet()?.students ?? []) {

      const status = draft[student.studentId] ?? null;

      stats.total++;

      if (isDayOff && student.attendanceId === null) {
        stats.unrecorded++;
      } else if (status === null) {
        stats.unmarked++;
      } else if (status === ATTENDANCE_PRESENT) {
        stats.present++;
      } else {
        stats.absent++;
      }

      if (status !== student.status) {
        stats.changes++;
      }
    }

    return stats;
  });

  // While there are unsaved changes (or a save is running) the
  // class / section / date cannot be changed, so nothing is lost by mistake.
  readonly selectionLocked = computed(
    () => this.stats().changes > 0 || this.saving()
  );

  // Names of the selected class and section, shown in the sheet title.
  readonly selectedClassName = computed(() => {

    const schoolClass = this.classes().find(
      c => c.schoolClassId === this.classId()
    );

    if (!schoolClass) {
      return '';
    }

    return this.isArabic()
      ? schoolClass.classNameAr
      : schoolClass.classNameEn;
  });

  readonly selectedSectionName = computed(() => {

    const section = this.sections().find(
      s => s.sectionId === this.sectionId()
    );

    if (!section) {
      return '';
    }

    return this.isArabic()
      ? section.sectionAr
      : section.sectionEn;
  });


  // =========================
  // Day off
  // =========================

  // The chosen date is a day off (null = a school day, or not known yet).
  // From the open sheet, else from the daily summary, so the card shows
  // before a section is chosen.
  readonly dayOff = computed(() =>
    getDayOff(this.sheet(), this.date())
    ?? getDayOff(this.daySummary(), this.date())
  );

  // The card takes the place of the sheet, unless the open section has
  // records to correct. (An error or a sheet that is loading shows as usual.)
  readonly showDayOffCard = computed(() =>
    this.dayOff() !== null
    && !this.sheetError()
    && !this.sheetLoading()
    && !(this.sheet()?.students ?? []).some(s => s.attendanceId !== null)
  );

  // Another section has records on this day off.
  readonly dayOffHasRecords = computed(() =>
    (this.daySummary()?.sections ?? []).some(s => s.recordedCount > 0)
  );


  // =========================
  // The sections of the day
  // =========================

  // "Show the absentees" once every section is recorded (the page opens the tab).
  readonly showAbsentees = output<void>();

  // Which sections are recorded on the selected day.
  // null = not loaded, or it failed: the tab then works without the
  // progress line, and Save stays on the same section.
  readonly daySummary = signal<AttendanceDaySections | null>(null);

  // Nothing is open yet: every section of the day, to open one.
  // Empty = the summary is not here (the card "Choose a class" shows then).
  readonly board = computed(() => {

    if (this.sectionId() !== null || this.sheetError()) {
      return [];
    }

    return toSectionGroups(this.daySummary()?.sections ?? [], this.isArabic(), [], s => {

      if (s.recordedCount === 0) {
        return { noteKey: 'DASHBOARD.TODAY.CELL.NOT_STARTED' };
      }

      if (!s.isComplete) {
        return {
          tone: 'warn',
          noteKey: 'DASHBOARD.TODAY.CELL.PARTIAL',
          noteParams: { recorded: s.recordedCount, total: s.studentCount }
        };
      }

      return s.absentCount === 0
        ? { tone: 'ok', noteKey: 'DASHBOARD.TODAY.CELL.NONE_ABSENT' }
        : { tone: 'ok', noteKey: 'DASHBOARD.TODAY.CELL.ABSENT', noteParams: { count: s.absentCount } };
    });
  });

  openFromBoard(sectionId: number): void {

    const section = this.daySummary()?.sections.find(s => s.sectionId === sectionId);

    if (section) {
      this.openSheet({ classId: section.classId, sectionId, date: this.date() });
    }
  }

  // The next section to record after the open one, in the order of the daily
  // summary. After the last one it starts again from the first.
  private readonly nextSection = computed<AttendanceSummarySection | null>(() => {

    const summary = this.daySummary();

    // Nothing to record next on a day off.
    if (!summary || summary.date !== this.date() || summary.isDayOff) {
      return null;
    }

    const current = summary.sections.findIndex(
      s => s.sectionId === this.sectionId()
    );

    return [
      ...summary.sections.slice(current + 1),
      ...summary.sections.slice(0, Math.max(current, 0))
    ].find(s => !s.isComplete) ?? null;
  });

  // Its names, for the text "Grade 1 · section B" (null = none left).
  readonly nextSectionName = computed<SectionName | null>(() => {

    const section = this.nextSection();

    if (!section) {
      return null;
    }

    return {
      className: this.isArabic() ? section.classNameAr : section.classNameEn,
      sectionName: this.isArabic() ? section.sectionAr : section.sectionEn
    };
  });

  // Save opens the next section when this sheet is being recorded for the
  // first time. Correcting a recorded sheet stays on it.
  readonly saveAndNext = computed(() =>
    this.nextSection() !== null
    && (this.sheet()?.students ?? []).some(s => s.attendanceId === null)
  );


  // Running requests. A new request cancels the previous one,
  // so an old response never replaces a newer selection.
  private sectionsRequest?: Subscription;
  private sheetRequest?: Subscription;
  private summaryRequest?: Subscription;

  // The sheet that is loading was opened by a button ("Next", "Save and
  // next", another tab), not by the fields: show it once it is loaded.
  private showSheetWhenLoaded = false;


  constructor() {

    // The selection follows the URL: on the first load (a refresh or a
    // link), and when another tab asks to open a sheet (see openSheet).
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => this.applyUrlSelection(params));

    // The session ends: what is on the screen comes back after the login.
    this.expiredSession.watchDraft(
      () => this.stats().changes > 0
        ? { key: this.draftKey(), data: this.draft() }
        : null,
      this.destroyRef
    );
  }

  ngOnInit(): void {
    this.loadClasses();
    this.loadDaySummary();
  }


  // =========================
  // Leaving with unsaved changes
  // =========================

  // Called by the attendance page (unsavedChangesGuard).
  canLeave(): boolean | Observable<boolean> {

    const changes = this.stats().changes;

    if (changes === 0) {
      return true;
    }

    return this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        data: {
          icon: 'edit_note',
          titleKey: 'ATTENDANCE.LEAVE.TITLE',
          messageKey: 'ATTENDANCE.LEAVE.MESSAGE',
          messageParams: { count: changes },
          confirmKey: 'ATTENDANCE.LEAVE.CONFIRM',
          tone: 'danger'
        }
      })
      .afterClosed()
      .pipe(map(confirmed => confirmed === true));
  }

  // Closing or refreshing the tab: the browser asks its own question.
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {

    if (this.stats().changes > 0) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  // The sheet a kept draft belongs to (ExpiredSession).
  private draftKey(): string {
    return `attendance:${this.classId()}-${this.sectionId()}-${this.date()}`;
  }


  // =========================
  // Selection in the URL
  // =========================

  // Reads ?classId= &sectionId= &date= and opens that sheet.
  // Nothing happens when the URL already says what is on the screen
  // (every change of the selection writes the URL, see syncUrl).
  private applyUrlSelection(params: ParamMap): void {

    const classId = this.toId(params.get('classId'));

    // A section means nothing without its class.
    const sectionId = classId === null
      ? null
      : this.toId(params.get('sectionId'));

    const date = this.toDate(params.get('date'));

    if (
      classId === this.classId()
      && sectionId === this.sectionId()
      && date === this.date()
    ) {
      return;
    }

    // Never replace a sheet that has unsaved changes:
    // the URL goes back to the sheet on the screen.
    if (this.selectionLocked()) {
      this.syncUrl();
      return;
    }

    if (date !== this.date()) {
      this.date.set(date);
      this.loadDaySummary();
    }

    // Same class and its sections are already loaded: only the section
    // or the date changed.
    if (
      classId === this.classId()
      && (
        sectionId === null
        || this.sections().some(s => s.sectionId === sectionId)
      )
    ) {
      this.sectionId.set(sectionId);
      this.loadSheet();
      return;
    }

    this.classId.set(classId);
    this.sectionId.set(null);
    this.sections.set([]);

    // Clears the old sheet until the section list is loaded
    this.loadSheet();

    if (classId !== null) {
      this.loadSections(classId, sectionId);
    }
  }

  // Writes the selection to the URL (the other parameters, like ?tab=, stay).
  // addStep: the user chose a class, section or date: a new step for the
  // browser's "Back". Otherwise (a fix of the URL) the current step changes.
  private syncUrl(addStep = false): void {

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: this.toQueryParams(
        this.classId(),
        this.sectionId(),
        this.date()
      ),
      queryParamsHandling: 'merge',
      replaceUrl: !addStep
    });
  }

  // null removes the parameter from the URL. Today is not written.
  private toQueryParams(
    classId: number | null,
    sectionId: number | null,
    date: string
  ): Record<string, number | string | null> {
    return {
      classId,
      sectionId: classId === null ? null : sectionId,
      date: date === this.today ? null : date
    };
  }

  // "12" -> 12. Anything that is not a positive whole number -> null.
  private toId(value: string | null): number | null {

    const id = Number(value);

    return value !== null && Number.isInteger(id) && id > 0
      ? id
      : null;
  }

  // The date of the URL, or today when it is missing, not a real date,
  // in the future, or the user records today only.
  private toDate(value: string | null): string {

    if (
      this.todayOnly()
      || value === null
      || !/^\d{4}-\d{2}-\d{2}$/.test(value)
      || toApiDate(fromApiDate(value)) !== value
      || value > this.today
    ) {
      return this.today;
    }

    return value;
  }


  // =========================
  // Selection
  // =========================

  // Active classes only
  private loadClasses(): void {

    this.classesService
      .getActiveSchoolClasses()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          const classes = response.success ? response.data : [];

          this.classes.set(classes);

          // A class from the URL that is not active (or does not exist):
          // back to "Choose a class".
          if (
            response.success
            && this.classId() !== null
            && !classes.some(c => c.schoolClassId === this.classId())
          ) {
            this.onClassChange(null);
          }
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load classes:', error);

          this.classes.set([]);
          this.sheetError.set(this.apiMessageService.getErrorMessage(error));
        }
      });
  }

  // Active sections of the selected class only.
  // selectSectionId: a section to select once the list is loaded
  // (used when a section is opened from the summary or absentees tab).
  private loadSections(
    classId: number,
    selectSectionId: number | null = null
  ): void {

    this.sectionsRequest?.unsubscribe();
    this.sectionsLoading.set(true);

    this.sectionsRequest = this.sectionsService
      .getActiveSectionsByClass(classId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          const sections = response.success ? response.data : [];

          this.sections.set(sections);
          this.sectionsLoading.set(false);

          if (
            selectSectionId !== null
            && sections.some(s => s.sectionId === selectSectionId)
          ) {
            this.sectionId.set(selectSectionId);
            this.loadSheet();
          } else if (selectSectionId !== null) {

            // The section of the URL is not in this class: remove it.
            this.syncUrl();
          }
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load sections:', error);

          this.sections.set([]);
          this.sectionsLoading.set(false);
          this.sheetError.set(this.apiMessageService.getErrorMessage(error));
        }
      });
  }

  onClassChange(classId: number | null): void {

    this.classId.set(classId);

    // Always reset the section when the class changes
    this.sectionId.set(null);
    this.sections.set([]);

    // No section is selected now, so this clears the sheet
    this.loadSheet();
    this.syncUrl(true);

    if (classId !== null) {
      this.loadSections(classId);
    }
  }

  onSectionChange(sectionId: number | null): void {
    this.sectionId.set(sectionId);
    this.loadSheet();
    this.syncUrl(true);
  }

  onDateChange(date: string): void {

    // The attendance officer cannot leave today
    if (this.todayOnly()) {
      return;
    }

    this.date.set(date);
    this.loadDaySummary();
    this.loadSheet();
    this.syncUrl(true);
  }

  // "Retry" on the error card: load again whatever is missing.
  retry(): void {

    this.sheetError.set(null);

    if (this.classes().length === 0) {
      this.loadClasses();
    }

    const classId = this.classId();

    if (classId !== null && this.sections().length === 0) {
      this.loadSections(classId, this.sectionId());
      return;
    }

    this.loadSheet();
  }


  // =========================
  // The sections of the day
  // =========================

  // Admin / AssistantPrincipal: GET /api/attendance/daily-summary.
  // The attendance officer (today only) may not read it, so the same numbers
  // come from their home page: GET /api/dashboard/teacher/me.
  // In the background: the old numbers
  // stay until the new ones arrive, and a failure shows no error (the sheet
  // does not need it).
  private loadDaySummary(): void {

    const date = this.date();

    this.summaryRequest?.unsubscribe();

    const request: Observable<AttendanceDaySections | null> = this.todayOnly()
      ? this.dashboardService
        .getTeacherMe()
        .pipe(map(response => toDaySections(response.data?.today ?? null, date)))
      : this.attendanceService
        .getDailySummary(date)
        .pipe(map(response => response.success ? response.data : null));

    this.summaryRequest = request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (day) => this.daySummary.set(day),

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the sections of the day:', error);
          this.daySummary.set(null);
        }
      });
  }

  // "Start" / "Next" on the progress line, and after "Save and next".
  openNextSection(): void {

    const next = this.nextSection();

    if (next) {
      this.openSheet({
        classId: next.classId,
        sectionId: next.sectionId,
        date: this.date()
      });
    }
  }


  // =========================
  // Open a sheet from another tab
  // =========================

  // Called by the page when the daily summary or the absentees tab asks
  // to open the sheet of a section on a date.
  // One navigation moves to this tab and puts the section in the URL;
  // applyUrlSelection() then opens the sheet.
  // Returns false (with a warning) while this tab has unsaved changes.
  openSheet(target: AttendanceSheetTarget): boolean {

    // Do not replace a sheet that has unsaved changes
    if (this.selectionLocked()) {
      this.actionResult.show(
        'warning',
        this.translate.instant('ATTENDANCE.RECORD_SHEET.UNSAVED_BLOCK')
      );
      return false;
    }

    const date = this.todayOnly() ? this.today : target.date;

    this.showSheetWhenLoaded = true;

    // It failed to load before: try again.
    if (this.daySummary() === null) {
      this.loadDaySummary();
    }

    // The same sheet is already open: the URL will not change it,
    // so load it again here (fresh from the backend).
    if (
      target.classId === this.classId()
      && target.sectionId === this.sectionId()
      && date === this.date()
    ) {
      this.loadSheet();
    }

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        tab: null,
        ...this.toQueryParams(target.classId, target.sectionId, date)
      },
      // A new step for "Back": back to the tab it came from.
      queryParamsHandling: 'merge'
    });

    return true;
  }


  // =========================
  // Sheet
  // =========================

  // GET /api/attendance/sheet
  // keepDraft: keep what the user chose on the screen (used after saving,
  // so anything that failed to save stays visible as an unsaved change).
  // onKeepFailed: with keepDraft, called when the sheet could not be loaded
  // again. The sheet and the choices stay on the screen as they are.
  private loadSheet(keepDraft = false, onKeepFailed?: (message: string) => void): void {

    const classId = this.classId();
    const sectionId = this.sectionId();
    const date = this.date();

    this.sheetRequest?.unsubscribe();
    this.sheetError.set(null);

    // The sheet needs a class and a section
    if (classId === null || sectionId === null) {
      this.sheet.set(null);
      this.draft.set({});
      this.sheetLoading.set(false);
      return;
    }

    if (!keepDraft) {
      this.sheet.set(null);
      this.draft.set({});
      this.sheetLoading.set(true);
    }

    this.sheetRequest = this.attendanceService
      .getSheet(date, classId, sectionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.sheetLoading.set(false);

          if (!response.success || !response.data) {

            if (keepDraft) {
              onKeepFailed?.(this.apiMessageService.getMessage(response));
              return;
            }

            this.sheet.set(null);
            this.draft.set({});
            this.sheetError.set(
              this.apiMessageService.getMessage(response)
            );
            return;
          }

          // Kept when the session ended while this sheet was open.
          const restored = keepDraft
            ? null
            : this.expiredSession.takeDraft<AttendanceDraft>(this.draftKey());

          const previousDraft = keepDraft ? this.draft() : restored ?? {};
          const draft: AttendanceDraft = {};

          // Students that are not recorded yet start with no status (null).
          // On a day off they cannot be recorded: a choice made before the
          // day became a day off is dropped.
          for (const student of response.data.students) {
            draft[student.studentId] =
              response.data.isDayOff && student.attendanceId === null
                ? null
                : previousDraft[student.studentId] ?? student.status;
          }

          this.sheet.set(response.data);
          this.draft.set(draft);

          if (this.showSheetWhenLoaded) {
            this.showSheetWhenLoaded = false;
            this.showSheet();
          }

          if (restored && this.stats().changes > 0) {
            this.actionResult.show(
              'info',
              this.translate.instant('SHARED.RESTORED', { count: this.stats().changes })
            );
          }
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load attendance sheet:', error);

          this.sheetLoading.set(false);

          if (keepDraft) {
            onKeepFailed?.(this.apiMessageService.getErrorMessage(error));
            return;
          }

          this.sheet.set(null);
          this.draft.set({});
          this.sheetError.set(this.apiMessageService.getErrorMessage(error));
        }
      });
  }

  // Moves to the sheet's title: the focus, and on the phone the scroll too
  // (the fields above the sheet fill the whole screen there).
  private showSheet(): void {

    afterNextRender(() => {

      const title = this.host.nativeElement
        .querySelector<HTMLElement>('#attendance-sheet-title');

      title?.focus({ preventScroll: true });

      title?.closest('section')?.scrollIntoView({
        block: matchMedia('(max-width: 719.98px)').matches ? 'start' : 'nearest'
      });

    }, { injector: this.injector });
  }

  onStatusChange(change: AttendanceStatusChange): void {
    this.draft.update(draft => ({
      ...draft,
      [change.studentId]: change.status
    }));
  }

  // Marks only the students that have no status yet as present.
  // A status the user already chose is never replaced.
  markRemainingPresent(): void {

    const draft = { ...this.draft() };

    for (const student of this.sheet()?.students ?? []) {
      if ((draft[student.studentId] ?? null) === null) {
        draft[student.studentId] = ATTENDANCE_PRESENT;
      }
    }

    this.draft.set(draft);
  }

  // Back to what is saved in the backend.
  resetChanges(): void {

    const draft: AttendanceDraft = {};

    for (const student of this.sheet()?.students ?? []) {
      draft[student.studentId] = student.status;
    }

    this.draft.set(draft);
  }

  // Save:
  // - students that are not recorded yet go in ONE POST (batch),
  // - recorded students whose status changed get one PUT each,
  // - then the sheet is loaded again.
  saveAttendance(): void {

    const sheet = this.sheet();
    const stats = this.stats();

    if (
      !sheet
      || this.saving()
      || stats.unmarked > 0
      || stats.changes === 0
    ) {
      return;
    }

    const draft = this.draft();

    // Decided now: after saving, this section is recorded.
    const saveAndNext = this.saveAndNext();

    const newEntries: AttendanceEntry[] = [];
    const requests: Observable<AttendanceSaveResult>[] = [];

    for (const student of sheet.students) {

      const status = draft[student.studentId] ?? null;

      if (status === null) {
        continue;
      }

      if (student.attendanceId === null) {
        newEntries.push({
          studentId: student.studentId,
          status
        });
      } else if (status !== student.status) {
        requests.push(
          this.toSaveResult(
            this.attendanceService.updateAttendance(
              student.attendanceId,
              status
            )
          )
        );
      }
    }

    if (newEntries.length > 0) {
      requests.push(
        this.toSaveResult(
          this.attendanceService.recordAttendance(
            sheet.date,
            newEntries
          )
        )
      );
    }

    if (requests.length === 0) {
      return;
    }

    this.saving.set(true);

    forkJoin(requests)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((results) => {

        this.saving.set(false);

        const firstError = results.find(result => !result.success);

        // The session ended: the login page is opening and says why.
        // The choices come back after the login.
        if (results.some(result => result.errorStatus === 401)) {
          return;
        }

        if (firstError) {

          // The message of the first request that failed.
          // No answer from the server: say that nothing on the screen is lost.
          this.actionResult.show(
            'error',
            firstError.errorStatus === 0
              ? this.translate.instant('SHARED.SAVE_OFFLINE')
              : firstError.message
          );

        } else if (saveAndNext) {

          // Saved: name the section, because the next one opens now.
          this.actionResult.show(
            'success',
            this.translate.instant('ATTENDANCE.RECORD_SHEET.SAVED_SECTION', {
              name: this.translate.instant('ATTENDANCE.RECORD_SHEET.TITLE', {
                className: this.selectedClassName(),
                sectionName: this.selectedSectionName()
              }),
              absent: stats.absent
            })
          );

          // Nothing is unsaved any more: leave this sheet.
          this.sheet.set(null);
          this.draft.set({});

          this.openNextSection();
          this.loadDaySummary();
          return;

        } else if (results.length === 1) {

          // One request only: show the message the backend sent for it.
          // (The translated message is used only if the backend sent none.)
          this.actionResult.show(
            'success',
            results[0].message
            || this.translate.instant('ATTENDANCE.RECORD_SHEET.SAVE_SUCCESS')
          );

        } else {

          // Several requests: there is no single backend message for all
          // of them, so one general message is shown.
          this.actionResult.show(
            'success',
            this.translate.instant('ATTENDANCE.RECORD_SHEET.SAVE_SUCCESS')
          );
        }

        this.loadDaySummary();

        // Refresh the screen from the backend. Anything that was not
        // saved stays on the screen as an unsaved change.
        this.loadSheet(true, message => {

          // Could not refresh. After a failed save the sheet stays as it is,
          // to save it again. After a good save nothing can be lost: show
          // the error card, its "Retry" loads the saved sheet.
          if (!firstError) {
            this.sheet.set(null);
            this.draft.set({});
            this.sheetError.set(message);
          }
        });
      });
  }

  // Turns a save request into a result: saved or not, with its message.
  // Errors are caught here so one failed request does not cancel the others.
  private toSaveResult(
    request: Observable<ApiResponse<unknown>>
  ): Observable<AttendanceSaveResult> {

    return request.pipe(
      map(response => ({
        success: response.success,
        message: this.apiMessageService.getMessage(response)
      })),
      catchError((error: HttpErrorResponse) => {
        console.error('Failed to save attendance:', error);

        return of({
          success: false,
          message: this.apiMessageService.getErrorMessage(error),
          errorStatus: error.status
        });
      })
    );
  }

}
