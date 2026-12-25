import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import { TranslatePipe } from '@ngx-translate/core';

import {
  TimetableClass,
  TimetableInputs,
  TimetableRequirement,
  TimetableSubjectSection,
} from '../../../../core/models/timetable';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { TimetableService } from '../../../../core/services/timetable';
import { SaveBar } from '../../../../shared/components/save-bar/save-bar';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { ActionResult } from '../../../../shared/services/action-result';
import { pluralKey } from '../../../../shared/utils/plural';

import { PeriodsCell } from '../../shared/periods-cell/periods-cell';
import { ProblemGuide } from '../../shared/problem-guide';
import { TimetableInputsStore } from '../../shared/timetable-inputs-store';
import {
  focusFieldBelow,
  getShortName,
  getWeekPeriods,
  isSame,
  SubjectPeriods,
  subjectPeriodsKey,
  SubjectPeriodsDraft,
  toSubjectPeriodsDraft,
} from '../../shared/timetable-shared';
import { ClassOption, ClassPicker, ClassStatus } from '../class-picker/class-picker';
import { DoublesHelp } from '../doubles-help/doubles-help';
import { DoublesSelect } from '../doubles-select/doubles-select';


// The API takes 1 to 84 weekly periods for a subject.
const MAX_WEEKLY_PERIODS = 84;

// What is wrong with a cell (TIMETABLE.SUBJECT_PERIODS.ERRORS.<error>).
// - TOO_MANY: more weekly periods than the API takes
// - DOUBLES:  two periods back to back count as 2, so they cannot be more
//             than half of the weekly periods
type CellError = 'TOO_MANY' | 'DOUBLES';

interface SectionColumn {
  sectionId: number;
  name: string;
  total: number;

  // Periods over the week (positive) or still missing (negative).
  difference: number;
}

interface SubjectCell {
  key: string;
  sectionId: number;
  sectionName: string;
  value: SubjectPeriods;
  saved: SubjectPeriods;
  error: CellError | null;

  // The section has numbers, so its empty cells read as "no periods" (—).
  dash: boolean;

  // null: no active teacher assignment.
  teacher: { shortName: string; fullName: string; isActive: boolean } | null;
}

interface SubjectRow {
  subjectPlanId: number;
  subjectId: number;
  name: string;
  cells: SubjectCell[];
}


// The "Subject periods" tab: how the week of a class is shared between its
// subjects, for each section. One class at a time, picked above the table.
//
// The teacher under each cell comes with the inputs (the active teacher
// assignment of the subject in that section); it is not chosen here.
//
// PUT /api/timetable/inputs/requirements sends one class, all its sections
// together. The unsaved changes of the other classes stay on the screen,
// with a dot on their buttons.
@Component({
  selector: 'app-subject-periods-tab',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    TranslatePipe,
    ClassPicker,
    DoublesHelp,
    DoublesSelect,
    PeriodsCell,
    SaveBar,
    StateCard,
  ],
  templateUrl: './subject-periods-tab.html',
  styleUrl: './subject-periods-tab.css',
})
export class SubjectPeriodsTab {

  private readonly store = inject(TimetableInputsStore);
  private readonly guide = inject(ProblemGuide);
  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly language = inject(Language);
  private readonly destroyRef = inject(DestroyRef);

  readonly inputs = input.required<TimetableInputs>();
  readonly readOnly = input(false);

  // The class the user picked (kept in the address by the page).
  readonly classId = model<number | null>(null);

  // "Go to school days": the class has no days yet.
  readonly openDays = output<void>();

  // "Next": open the last tab (its name depends on the role).
  readonly next = output<void>();
  readonly nextLabel = input.required<string>();

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // ===== Saved and on the screen =====

  // Compared by content: saving another tab does not touch this one.
  private readonly saved = computed(
    () => toSubjectPeriodsDraft(this.inputs().classes),
    { equal: isSame }
  );

  // The cells of every class. When the saved numbers change (one class was
  // saved), only the cells without unsaved changes follow them.
  private readonly draft = linkedSignal<SubjectPeriodsDraft, SubjectPeriodsDraft>({
    source: this.saved,
    computation: (saved, previous) => {

      if (!previous) {
        return saved;
      }

      return Object.fromEntries(
        Object.entries(saved).map(([key, value]) => {

          const old = previous.value[key];
          const isEdited = old && !isSame(old, previous.source[key]);

          return [key, isEdited ? old : value];
        })
      );
    },
  });

  readonly isSaving = signal(false);

  // In any class (the page asks before leaving).
  readonly hasChanges = computed(() =>
    this.inputs().classes.some(c => this.countChanges(c) > 0)
  );


  // ===== Classes =====

  readonly classOptions = computed<ClassOption[]>(() =>
    this.inputs().classes.map(c => {

      const incompleteCount = this.countIncomplete(c);

      return {
        classId: c.classId,
        name: this.getClassName(c),
        status: this.getStatus(c, incompleteCount),
        incompleteCount,
        hasChanges: this.countChanges(c) > 0,
      };
    })
  );

  // The picked class, otherwise the first one that has days and subjects.
  readonly schoolClass = computed<TimetableClass | null>(() => {

    const classes = this.inputs().classes;

    return classes.find(c => c.classId === this.classId())
      ?? classes.find(c => this.getWeek(c) > 0 && c.subjects.length > 0)
      ?? classes[0]
      ?? null;
  });

  readonly className = computed(() => {
    const schoolClass = this.schoolClass();

    return schoolClass ? this.getClassName(schoolClass) : '';
  });

  readonly classStatus = computed(() =>
    this.classOptions().find(c => c.classId === this.schoolClass()?.classId)?.status ?? null
  );

  // The periods of the class in a week, from the saved school days.
  readonly week = computed(() => {
    const schoolClass = this.schoolClass();

    return schoolClass ? this.getWeek(schoolClass) : 0;
  });


  // ===== Table of the class =====

  readonly sections = computed<SectionColumn[]>(() => {

    const schoolClass = this.schoolClass();
    const week = this.week();

    return (schoolClass?.sections ?? []).map(section => {

      const total = this.getTotal(schoolClass!, section.sectionId);

      return {
        sectionId: section.sectionId,
        name: this.isArabic() ? section.sectionAr : section.sectionEn,
        total,
        difference: total - week,
      };
    });
  });

  readonly rows = computed<SubjectRow[]>(() =>
    (this.schoolClass()?.subjects ?? []).map(subject => ({
      subjectPlanId: subject.subjectPlanId,
      subjectId: subject.subjectId,
      name: this.isArabic() ? subject.subjectAr : subject.subjectEn,

      // In the order of the section columns.
      cells: this.sections().flatMap(column => {

        const section = subject.sections.find(s => s.sectionId === column.sectionId);

        if (!section) {
          return [];
        }

        const key = subjectPeriodsKey(subject.subjectPlanId, section.sectionId);
        const value = this.draft()[key];

        return {
          key,
          sectionId: section.sectionId,
          sectionName: column.name,
          value,
          saved: this.saved()[key],
          error: this.getError(value),
          dash: column.total > 0,
          teacher: this.getTeacher(section),
        };
      }),
    }))
  );

  readonly hasErrors = computed(() =>
    this.rows().some(row => row.cells.some(cell => cell.error !== null))
  );

  // The save bar is for the class on the screen.
  readonly changesCount = computed(() => {
    const schoolClass = this.schoolClass();

    return schoolClass ? this.countChanges(schoolClass) : 0;
  });

  // "Copy section A to the others": only when it changes something.
  readonly canCopy = computed(() =>
    (this.sections()[0]?.total ?? 0) > 0
    && this.rows().some(row =>
      row.cells.some(cell => !isSame(cell.value, row.cells[0].value))
    )
  );

  // The section of the problem that is being fixed: its column is marked.
  readonly problemSectionId = computed(() => this.guide.current()?.sectionId ?? null);

  // The only section that shows on the phone: the one with the problem when
  // it opens, otherwise the first one of the class.
  readonly phoneSectionId = linkedSignal<number | null>(() => {

    const ids = this.schoolClass()?.sections.map(s => s.sectionId) ?? [];
    const problemId = this.problemSectionId();

    return problemId !== null && ids.includes(problemId) ? problemId : ids[0] ?? null;
  });

  // "What does it mean?" above the table.
  readonly showsHelp = signal(false);

  readonly maxWeekly = MAX_WEEKLY_PERIODS;
  readonly pluralKey = pluralKey;
  readonly onEnter = focusFieldBelow;


  // =========================
  // Editing
  // =========================

  onCellChange(key: string, field: keyof SubjectPeriods, value: number): void {
    this.draft.update(draft => ({
      ...draft,
      [key]: { ...draft[key], [field]: value },
    }));
  }

  copyFirstSection(): void {

    const copied = this.rows().flatMap(row =>
      row.cells.map(cell => [cell.key, row.cells[0].value] as const)
    );

    this.draft.update(draft => ({ ...draft, ...Object.fromEntries(copied) }));
  }


  // =========================
  // Save / Undo (the class on the screen)
  // =========================

  undo(): void {

    const schoolClass = this.schoolClass();

    if (!schoolClass) {
      return;
    }

    const saved = this.getKeys(schoolClass).map(key => [key, this.saved()[key]] as const);

    this.draft.update(draft => ({ ...draft, ...Object.fromEntries(saved) }));
  }

  // PUT /api/timetable/inputs/requirements
  save(): void {

    const classId = this.schoolClass()?.classId;

    if (
      classId === undefined || this.isSaving() || this.readOnly()
      || this.changesCount() === 0 || this.hasErrors()
    ) {
      return;
    }

    // A subject without periods is not sent.
    const requirements: TimetableRequirement[] = this.rows().flatMap(row =>
      row.cells
        .filter(cell => cell.value.weekly > 0)
        .map(cell => ({
          subjectPlanId: row.subjectPlanId,
          sectionId: cell.sectionId,
          weeklyPeriods: cell.value.weekly,
          doubleLessons: cell.value.doubles,
        }))
    );

    this.isSaving.set(true);

    this.timetableService
      .saveRequirements({
        academicTermId: this.inputs().academicTermId,
        classId,
        requirements,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.isSaving.set(false);

          if (!response.success) {
            this.actionResult.show('error', this.apiMessageService.getMessage(response));
            return;
          }

          this.store.setRequirements(classId, requirements);
          this.actionResult.show('success', this.apiMessageService.getMessage(response));
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to save the subject periods:', error);

          this.isSaving.set(false);
          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        },
      });
  }


  // =========================
  // Helpers
  // =========================

  private getClassName(schoolClass: TimetableClass): string {
    return this.isArabic() ? schoolClass.classNameAr : schoolClass.classNameEn;
  }

  private getWeek(schoolClass: TimetableClass): number {
    return getWeekPeriods(schoolClass, this.inputs().weeklyDaysOff);
  }

  // The weekly periods of a section, as they are on the screen.
  private getTotal(schoolClass: TimetableClass, sectionId: number): number {
    return schoolClass.subjects.reduce(
      (sum, subject) =>
        sum + (this.draft()[subjectPeriodsKey(subject.subjectPlanId, sectionId)]?.weekly ?? 0),
      0
    );
  }

  private countIncomplete(schoolClass: TimetableClass): number {
    const week = this.getWeek(schoolClass);

    return schoolClass.sections
      .filter(s => this.getTotal(schoolClass, s.sectionId) !== week)
      .length;
  }

  private getStatus(schoolClass: TimetableClass, incompleteCount: number): ClassStatus {

    if (schoolClass.sections.length === 0) {
      return 'NO_SECTIONS';
    }

    if (schoolClass.subjects.length === 0) {
      return 'NO_PLANS';
    }

    if (this.getWeek(schoolClass) === 0) {
      return 'NO_DAYS';
    }

    return incompleteCount > 0 ? 'INCOMPLETE' : 'COMPLETE';
  }

  private getKeys(schoolClass: TimetableClass): string[] {
    return schoolClass.subjects.flatMap(subject =>
      subject.sections.map(s => subjectPeriodsKey(subject.subjectPlanId, s.sectionId))
    );
  }

  // Each number counts (a cell has two).
  private countChanges(schoolClass: TimetableClass): number {
    return this.getKeys(schoolClass).reduce((count, key) => {

      const value = this.draft()[key];
      const saved = this.saved()[key];

      return count
        + (value.weekly !== saved.weekly ? 1 : 0)
        + (value.doubles !== saved.doubles ? 1 : 0);
    }, 0);
  }

  private getError(value: SubjectPeriods): CellError | null {

    if (value.weekly > MAX_WEEKLY_PERIODS) {
      return 'TOO_MANY';
    }

    return value.doubles * 2 > value.weekly ? 'DOUBLES' : null;
  }

  private getTeacher(section: TimetableSubjectSection): SubjectCell['teacher'] {

    const fullName = this.isArabic() ? section.teacherNameAr : section.teacherNameEn;

    if (section.teacherAssignmentId === null || !fullName) {
      return null;
    }

    return {
      fullName,
      shortName: getShortName(fullName),
      isActive: section.isTeacherActive !== false,
    };
  }
}
