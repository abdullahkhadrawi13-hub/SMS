import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  ViewContainerRef,
} from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';

import { map } from 'rxjs';

import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Language } from '../../../core/services/language';
import { DialogHistory } from '../../../core/services/dialog-history';
import { GradeSheet, GradeSheetMark } from '../../../core/models/student-grade';
import {
  FULL_WEIGHT,
  formatNumber,
  PLAN_STATUS_BADGE,
  PlanStatus,
  sortComponents,
} from '../../subjects/shared/subjects-shared';

import {
  getMarkError,
  getMarkErrorReason,
  GradeHistoryTarget,
  GradesDraft,
  GradesSheetCounts,
  markKey,
  MarkCellState,
  MarkChange,
  parsePastedMarks,
  PhoneAssessmentGroup,
  PhoneSheetRow,
  SheetColumn,
  SheetColumnGroup,
  SheetNote,
  SheetRow,
} from '../grades';
import { GradeHistory } from '../grade-history/grade-history';
import { GradeHistorySheet } from '../grade-history-sheet/grade-history-sheet';
import { GradesSheetHead } from '../grades-sheet-head/grades-sheet-head';
import { GradesSheetPhone } from '../grades-sheet-phone/grades-sheet-phone';
import { GradesSheetNotes } from '../grades-sheet-notes/grades-sheet-notes';
import { GradesSheetLegend } from '../grades-sheet-legend/grades-sheet-legend';
import { StateCard } from '../../../shared/components/state-card/state-card';
import { ActionResult } from '../../../shared/services/action-result';
import { MenuBackClose } from '../../../shared/directives/menu-back-close';


// Who is looking at the sheet (changes the notes above the table).
export type GradesViewer = 'admin' | 'assistant' | 'teacher';

// What to show when there is no sheet yet.
// - select:         nothing chosen yet
// - no-assignments: the teacher has no subjects in the current term
export type GradesEmptyState = 'select' | 'no-assignments';

// The short reason written under a cell that cannot be saved.
interface CellError {
  key: string;
  params?: Record<string, string>;
}

// Phone (under 720px, like the rest of the app): one assessment at a time
// instead of the table, and the history opens as a bottom sheet.
const NARROW_SCREEN = '(max-width: 719.98px)';


// The grade sheet: title, counters, notes and the marks table.
// The head, the notes and the legend are child components
// (grades-sheet-head, grades-sheet-notes, grades-sheet-legend):
// this component works out what they show and passes it to them.
//
// Columns: one group per plan component (its name and weight on top, the
// groups take two neutral shades in turn), one column per assessment under
// it, then the total (out of 100) and the result.
// Rows: the students actively enrolled in the section.
// The student stays at the start and the total and result at the end
// while the assessments scroll sideways, and the header stays at the top
// while the students scroll.
// On the phone the table is replaced by grades-sheet-phone: one assessment
// at a time, chosen at its top, with the same cells.
//
// Paste: a column (or a block) copied from Excel fills the marks from the
// cell it is pasted in, downwards.
//
// The total and the result come from the backend (saved marks only):
// they change after "Save sheet", not while typing. A student with unsaved
// marks shows "After saving" in place of the total.
//
// editable = true: each mark is an input. The typed text goes to the parent
// (markChange), which keeps it in the draft until it is saved.
// The sheet only shows the draft: a cell is empty, saved, changed (yellow)
// or not allowed (red, with the reason written under it).
//
// Every saved mark has a small history button next to it, shown when the
// pointer is on the cell or the focus is inside it (always on a touch screen).
// It opens the mark's history: a menu on wide screens, a bottom sheet on
// the phone. The history can be read even when the term's grades are closed.
@Component({
  selector: 'app-grades-sheet',
  imports: [
    MatIconModule,
    MatMenuModule,
    MenuBackClose,
    MatTooltipModule,
    TranslatePipe,
    GradeHistory,
    StateCard,
    GradesSheetHead,
    GradesSheetNotes,
    GradesSheetLegend,
    GradesSheetPhone,
  ],
  templateUrl: './grades-sheet.html',
  styleUrl: './grades-sheet.css',
})
export class GradesSheet {

  private readonly language = inject(Language);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly bottomSheet = inject(MatBottomSheet);
  private readonly dialogHistory = inject(DialogHistory);

  // Passed to the bottom sheet, so it can use the page's GradeHistoryCache.
  private readonly viewContainerRef = inject(ViewContainerRef);

  private readonly breakpointObserver = inject(BreakpointObserver);

  private readonly translate = inject(TranslateService);
  private readonly actionResult = inject(ActionResult);

  // true on a narrow screen: grades-sheet-phone, history in a bottom sheet.
  readonly isNarrow = toSignal(
    this.breakpointObserver
      .observe(NARROW_SCREEN)
      .pipe(map(state => state.matches)),
    { initialValue: false }
  );


  // ===== Inputs (the data is owned by the parent page) =====

  readonly sheet = input<GradeSheet | null>(null);

  // The marks typed and not saved yet.
  readonly draft = input<GradesDraft>({});

  // true = the marks can be typed (Admin or the owning teacher,
  // the plan's weights add up to 100, and the term's grades are open).
  readonly editable = input(false);

  readonly viewer = input.required<GradesViewer>();

  // "First Term · 2026/2027" (shown under the title).
  readonly termName = input('');

  // Staff: the teacher of the subject (shown under the title).
  readonly teacherName = input('');

  readonly loading = input(false);
  readonly saving = input(false);
  readonly errorMessage = input('');

  // false after a 403: the error card shows no "Try again".
  readonly canRetry = input(true);

  readonly emptyState = input<GradesEmptyState>('select');


  // ===== Outputs =====

  readonly markChange = output<MarkChange>();

  // "Try again" after a loading error.
  readonly retry = output<void>();


  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // =========================
  // Title
  // =========================

  readonly title = computed(() => {

    const sheet = this.sheet();

    if (!sheet) {
      return '';
    }

    const isArabic = this.isArabic();

    const subject = isArabic ? sheet.subjectAr : sheet.subjectEn;
    const className = isArabic ? sheet.classNameAr : sheet.classNameEn;
    const section = isArabic ? sheet.sectionAr : sheet.sectionEn;

    return `${subject} · ${className} · ${section}`;
  });

  readonly passingMark = computed(() => {
    const mark = this.sheet()?.passingMark;
    return mark === null || mark === undefined ? '' : formatNumber(mark);
  });

  // The plan's state badge (same badges as the Subjects page).
  // "ready" is about the weights only: canEnterGrades is also false when
  // the term's grades are closed, so it cannot tell a complete plan here.
  // The teacher sees it only when the weights are not complete: the lock is
  // the Admin's (the plan cannot change), and the marks can still be entered.
  readonly planBadge = computed(() => {

    const sheet = this.sheet();

    if (!sheet || sheet.subjectPlanId === null) {
      return null;
    }

    const status: PlanStatus = sheet.isPlanLocked
      ? 'locked'
      : sheet.totalWeight === FULL_WEIGHT ? 'ready' : 'incomplete';

    if (this.viewer() === 'teacher' && status !== 'incomplete') {
      return null;
    }

    return PLAN_STATUS_BADGE[status];
  });


  // =========================
  // Columns and rows
  // =========================

  readonly groups = computed<SheetColumnGroup[]>(() => {

    const sheet = this.sheet();

    if (!sheet) {
      return [];
    }

    const isArabic = this.isArabic();

    return sortComponents(sheet.components).map(component => ({
      component,
      name: isArabic ? component.nameAr : component.nameEn,

      // The sheet already returns the assessments grouped and sorted.
      assessments: sheet.assessments
        .filter(a => a.subjectPlanComponentId === component.subjectPlanComponentId)
        .map<SheetColumn>(assessment => ({
          assessment,
          name: isArabic ? assessment.nameAr : assessment.nameEn,
        })),
    }));
  });

  readonly rows = computed<SheetRow[]>(() => {

    const sheet = this.sheet();

    if (!sheet) {
      return [];
    }

    const isArabic = this.isArabic();

    return sheet.students.map(student => ({
      student,
      name: isArabic ? student.studentNameAr : student.studentNameEn,
      savedMarks: new Map(
        student.marks.map(m => [m.assessmentId, m.mark])
      ),
      savedCells: new Map(
        student.marks.map(m => [m.assessmentId, m])
      ),
    }));
  });

  // The students that have unsaved marks ("After saving" in place of the total).
  private readonly changedStudents = computed(() => {

    const ids = new Set<number>();

    for (const key of Object.keys(this.draft())) {
      ids.add(Number(key.split('-')[0]));
    }

    return ids;
  });

  // From the saved results of the backend.
  readonly counts = computed<GradesSheetCounts>(() => {

    const students = this.sheet()?.students ?? [];

    const passed = students.filter(s => s.isPassed === true).length;
    const failed = students.filter(s => s.isPassed === false).length;

    return {
      total: students.length,
      passed,
      failed,
      incomplete: students.length - passed - failed,
    };
  });


  // =========================
  // Notes above the table
  // =========================

  readonly notes = computed<SheetNote[]>(() => {

    const sheet = this.sheet();

    if (!sheet) {
      return [];
    }

    const viewer = this.viewer();
    const notes: SheetNote[] = [];

    // The term's grades are closed: this comes first and replaces the plan
    // and read-only notes (nobody can change anything in this term).
    if (sheet.areGradesClosed) {

      notes.push({
        tone: 'closed',
        icon: 'event_busy',
        titleKey: 'GRADES.SHEET.NOTES.GRADES_CLOSED_TITLE',
        key: viewer === 'admin'
          ? 'GRADES.SHEET.NOTES.GRADES_CLOSED_ADMIN'
          : 'GRADES.SHEET.NOTES.GRADES_CLOSED',
      });

      return notes;
    }

    // No plan, or the weights are not 100: no marks can be entered.
    if (sheet.subjectPlanId === null) {

      notes.push({
        tone: 'warn',
        icon: 'rule',
        key: viewer === 'admin'
          ? 'GRADES.SHEET.NOTES.NO_PLAN_ADMIN'
          : 'GRADES.SHEET.NOTES.NO_PLAN',
      });

    } else if (!sheet.canEnterGrades) {

      notes.push({
        tone: 'warn',
        icon: 'warning_amber',
        key: viewer === 'admin'
          ? 'GRADES.SHEET.NOTES.INCOMPLETE_PLAN_ADMIN'
          : 'GRADES.SHEET.NOTES.INCOMPLETE_PLAN',
        params: { weight: formatNumber(sheet.totalWeight) },
      });
    }

    // Assistant Principal: read-only.
    if (viewer === 'assistant') {
      notes.push({
        tone: 'info',
        icon: 'visibility',
        key: 'GRADES.SHEET.NOTES.READ_ONLY',
      });
    }

    // Open components with no assessment yet: no total for any student.
    const emptyOpen = this.groups()
      .filter(g => g.component.teacherAddsAssessments && g.assessments.length === 0)
      .map(g => g.name);

    if (sheet.canEnterGrades && emptyOpen.length > 0) {
      notes.push({
        tone: 'info',
        icon: 'info',
        key: viewer === 'teacher'
          ? 'GRADES.SHEET.NOTES.OPEN_EMPTY_TEACHER'
          : 'GRADES.SHEET.NOTES.OPEN_EMPTY_STAFF',
        params: { names: emptyOpen.join(this.isArabic() ? '، ' : ', ') },
      });
    }

    return notes;
  });


  // =========================
  // Cells
  // =========================

  // The text in a cell: the typed text, otherwise the saved mark.
  cellText(row: SheetRow, column: SheetColumn): string {

    const typed = this.draft()[markKey(row.student.studentId, column.assessment.assessmentId)];

    if (typed !== undefined) {
      return typed;
    }

    return formatNumber(row.savedMarks.get(column.assessment.assessmentId));
  }

  cellState(row: SheetRow, column: SheetColumn): MarkCellState {

    const typed = this.draft()[markKey(row.student.studentId, column.assessment.assessmentId)];

    if (typed === undefined) {
      return 'saved';
    }

    const saved = row.savedMarks.get(column.assessment.assessmentId) ?? null;

    return getMarkError(typed, saved, column.assessment.maxMark) === null
      ? 'changed'
      : 'invalid';
  }

  // The reason written under a cell that cannot be saved (null when it can).
  cellError(row: SheetRow, column: SheetColumn): CellError | null {

    const typed = this.draft()[markKey(row.student.studentId, column.assessment.assessmentId)];

    if (typed === undefined) {
      return null;
    }

    const saved = row.savedMarks.get(column.assessment.assessmentId) ?? null;

    switch (getMarkErrorReason(typed, saved, column.assessment.maxMark)) {

      case 'above-max':
        return {
          key: 'GRADES.SHEET.CELL.ABOVE_MAX',
          params: { max: formatNumber(column.assessment.maxMark) },
        };

      case 'decimals':
        return { key: 'GRADES.SHEET.CELL.DECIMALS' };

      case 'not-number':
        return { key: 'GRADES.SHEET.CELL.NOT_NUMBER' };

      case 'clear':
        return { key: 'GRADES.SHEET.CELL.CLEAR' };

      default:
        return null;
    }
  }

  // The id of a cell's error line (the input points to it: aria-describedby).
  errorId(row: SheetRow, column: SheetColumn): string {
    return `mark-error-${markKey(row.student.studentId, column.assessment.assessmentId)}`;
  }

  savedMark(row: SheetRow, column: SheetColumn): string {
    return formatNumber(row.savedMarks.get(column.assessment.assessmentId));
  }

  hasChanges(row: SheetRow): boolean {
    return this.changedStudents().has(row.student.studentId);
  }

  formatTotal(total: number | null): string {
    return formatNumber(total);
  }

  formatMax(value: number): string {
    return formatNumber(value);
  }


  // =========================
  // Phone: one assessment at a time
  // =========================

  private readonly columns = computed(
    () => this.groups().flatMap(group => group.assessments)
  );

  // The chosen assessment. A new sheet starts at the first assessment that
  // still has missing marks; a save of the same sheet keeps the choice.
  readonly phoneAssessmentId = linkedSignal<
    { assignmentId: number | null; columns: SheetColumn[] },
    number | null
  >({
    source: () => ({
      assignmentId: this.sheet()?.teacherAssignmentId ?? null,
      columns: this.columns(),
    }),

    computation: ({ assignmentId, columns }, previous) => {

      const kept = previous?.source.assignmentId === assignmentId
        && columns.some(c => c.assessment.assessmentId === previous.value);

      if (kept) {
        return previous.value;
      }

      const unfinished = columns.find(column =>
        this.rows().some(row => (row.savedMarks.get(column.assessment.assessmentId) ?? null) === null)
      );

      return (unfinished ?? columns[0])?.assessment.assessmentId ?? null;
    },
  });

  private readonly phoneColumn = computed(
    () => this.columns().find(
      c => c.assessment.assessmentId === this.phoneAssessmentId()
    ) ?? null
  );

  readonly phoneGroups = computed<PhoneAssessmentGroup[]>(() =>
    this.groups()
      .filter(group => group.assessments.length > 0)
      .map(group => ({
        componentId: group.component.subjectPlanComponentId,
        label: `${group.name} ${formatNumber(group.component.weight)}%`,
        assessments: group.assessments.map(column => ({
          assessmentId: column.assessment.assessmentId,
          name: column.name,
          max: formatNumber(column.assessment.maxMark),
          invalid: this.rows()
            .filter(row => this.cellState(row, column) === 'invalid')
            .length,
        })),
      }))
  );

  readonly phoneRows = computed<PhoneSheetRow[]>(() => {

    const column = this.phoneColumn();

    if (!column) {
      return [];
    }

    return this.rows().map(row => {

      const result = row.student.isPassed === true
        ? 'passed'
        : row.student.isPassed === false ? 'failed' : 'incomplete';

      return {
        studentId: row.student.studentId,
        name: row.name,

        text: this.cellText(row, column),
        state: this.cellState(row, column),
        error: this.cellError(row, column),

        hasHistory: this.historyCell(row, column) !== null,
        edited: this.historyCell(row, column)?.isEdited ?? false,

        total: formatNumber(row.student.total),
        result,
        resultKey: `GRADES.SHEET.RESULT.${result.toUpperCase()}`,
        changed: this.hasChanges(row),
      };
    });
  });

  onPhoneInput(studentId: number, text: string): void {

    const column = this.phoneColumn();

    if (column) {
      this.markChange.emit({
        studentId,
        assessmentId: column.assessment.assessmentId,
        text,
      });
    }
  }

  onPhonePaste(studentId: number, event: ClipboardEvent): void {

    const row = this.findRow(studentId);
    const column = this.phoneColumn();

    if (row && column) {
      this.onPaste(row, column, event);
    }
  }

  openPhoneHistory(studentId: number): void {

    const row = this.findRow(studentId);
    const column = this.phoneColumn();

    if (row && column) {
      this.openHistory(row, column);
    }
  }

  private findRow(studentId: number): SheetRow | undefined {
    return this.rows().find(row => row.student.studentId === studentId);
  }


  // =========================
  // A mark's history
  // =========================

  // The saved cell when it has a mark (only a saved mark has a history).
  historyCell(row: SheetRow, column: SheetColumn): GradeSheetMark | null {

    const cell = row.savedCells.get(column.assessment.assessmentId);

    return cell && cell.studentGradeId !== null ? cell : null;
  }

  // What the history panel shows at its top.
  historyTarget(row: SheetRow, column: SheetColumn): GradeHistoryTarget | null {

    const cell = this.historyCell(row, column);

    if (!cell) {
      return null;
    }

    return {
      studentGradeId: cell.studentGradeId as number,
      studentName: row.name,
      assessmentName: column.name,
      maxMark: formatNumber(column.assessment.maxMark),
    };
  }

  // Narrow screen: the history slides up from the bottom.
  // (On a wide screen the button is a menu trigger and opens the menu itself.)
  openHistory(row: SheetRow, column: SheetColumn): void {

    if (!this.isNarrow()) {
      return;
    }

    const target = this.historyTarget(row, column);

    if (!target) {
      return;
    }

    const sheetRef = this.bottomSheet.open<GradeHistorySheet, GradeHistoryTarget>(GradeHistorySheet, {
      data: target,
      panelClass: 'grade-history-sheet',
      direction: this.language.currentDirection(),
      viewContainerRef: this.viewContainerRef,
      // The browser's Back button closes it, not the page (DialogHistory).
      closeOnNavigation: false,
    });

    this.dialogHistory.trackBottomSheet(sheetRef);
  }


  onInput(row: SheetRow, column: SheetColumn, event: Event): void {

    this.markChange.emit({
      studentId: row.student.studentId,
      assessmentId: column.assessment.assessmentId,
      text: (event.target as HTMLInputElement).value,
    });
  }


  // A column or a block copied from Excel: the first value goes to this cell,
  // the next lines to the students under it, the next columns to the next
  // assessments. An empty value leaves its cell as it is. The marks are only
  // typed (yellow or red), so they are checked before they are saved.
  onPaste(row: SheetRow, column: SheetColumn, event: ClipboardEvent): void {

    const lines = parsePastedMarks(event.clipboardData?.getData('text/plain') ?? '');

    if (!lines) {
      return;
    }

    event.preventDefault();

    const rows = this.rows().slice(this.rows().indexOf(row));
    const columns = this.columns().slice(this.columns().indexOf(column));

    let count = 0;

    lines.slice(0, rows.length).forEach((values, r) =>
      values.slice(0, columns.length).forEach((text, c) => {

        if (text === '') {
          return;
        }

        count++;

        this.markChange.emit({
          studentId: rows[r].student.studentId,
          assessmentId: columns[c].assessment.assessmentId,
          text,
        });
      })
    );

    // More lines than students: the two lists are probably not the same,
    // so this is said in a dialog, not in a message that goes away.
    if (lines.length > rows.length) {
      this.actionResult.show(
        'warning',
        this.translate.instant('GRADES.PASTE.TOO_MANY', { lines: lines.length, students: rows.length })
      );
    } else {
      this.actionResult.show(
        'success',
        this.translate.instant('GRADES.PASTE.DONE', { count })
      );
    }
  }


  // Enter or ↓: the same assessment of the next student. ↑: the previous one.
  // (Quick for typing a whole column, e.g. the final exam of the class.)
  onKeydown(event: KeyboardEvent, column: SheetColumn): void {

    if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      return;
    }

    event.preventDefault();

    const inputs = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLInputElement>(
        `input[data-assessment="${column.assessment.assessmentId}"]`
      )
    );

    const index = inputs.indexOf(event.target as HTMLInputElement);
    const next = inputs[index + (event.key === 'ArrowUp' ? -1 : 1)];

    if (next) {
      next.focus();
      next.select();
    }
  }
}
