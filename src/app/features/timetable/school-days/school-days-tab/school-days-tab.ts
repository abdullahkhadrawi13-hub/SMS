import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import { TranslatePipe } from '@ngx-translate/core';

import { TimetableClassDay, TimetableInputs } from '../../../../core/models/timetable';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { TimetableService } from '../../../../core/services/timetable';
import { SaveBar } from '../../../../shared/components/save-bar/save-bar';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { ActionResult } from '../../../../shared/services/action-result';
import { pluralKey } from '../../../../shared/utils/plural';

import { PeriodsCell } from '../../shared/periods-cell/periods-cell';
import { TimetableInputsStore } from '../../shared/timetable-inputs-store';
import {
  ClassDaysDraft,
  isSame,
  toClassDaysDraft,
  WEEK_DAYS,
} from '../../shared/timetable-shared';


// What is wrong with a day (TIMETABLE.SCHOOL_DAYS.ERRORS.<error>).
// - TOO_MANY: more periods than the school day has
// - DAY_OFF:  lessons on a weekly day off (it became one after they were saved)
type DayError = 'TOO_MANY' | 'DAY_OFF';

interface DayCell {
  day: number;
  value: number;
  saved: number;
  error: DayError | null;

  // A weekly day off with nothing saved: it says "Off" and cannot be filled.
  isOff: boolean;

  // The number the copy arrow would write here (null = nothing changes).
  copyValue: number | null;
}

interface ClassRow {
  classId: number;
  name: string;
  sectionCount: number;
  cells: DayCell[];
  total: number;

  // The copy arrow: hidden, quiet (only on hover: the week is filled and a
  // day is different on purpose) or shown (some days are still empty).
  copy: 'none' | 'quiet' | 'shown';
}


// The "School days" tab: how many periods each class has on each day.
// The number is the last period of the class on that day (it starts from 1).
//
// The arrow beside the first day copies its number to the rest of the week.
//
// PUT /api/timetable/inputs/class-days sends every class together.
@Component({
  selector: 'app-school-days-tab',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    TranslatePipe,
    PeriodsCell,
    SaveBar,
    StateCard,
  ],
  templateUrl: './school-days-tab.html',
  styleUrl: './school-days-tab.css',
})
export class SchoolDaysTab {

  private readonly store = inject(TimetableInputsStore);
  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly language = inject(Language);
  private readonly destroyRef = inject(DestroyRef);

  readonly inputs = input.required<TimetableInputs>();
  readonly readOnly = input(false);

  // "Go to period times": the days need the number of periods.
  readonly openPeriods = output<void>();

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // ===== Saved and on the screen =====

  // Compared by content: saving another tab does not reset this one.
  private readonly saved = computed(
    () => toClassDaysDraft(this.inputs().classes),
    { equal: isSame }
  );

  private readonly draft = linkedSignal<ClassDaysDraft>(() => this.saved());

  readonly isSaving = signal(false);

  readonly periodCount = computed(() => this.inputs().periods.length);


  // ===== Days =====

  readonly days = computed(() =>
    WEEK_DAYS.map(day => ({
      day,
      isOff: this.inputs().weeklyDaysOff.includes(day),
    }))
  );

  // The day the arrow copies from: the first one that is not a day off.
  readonly firstDay = computed(() => this.days().find(d => !d.isOff)?.day ?? null);


  // ===== Rows =====

  // Once one number is entered, an empty day reads as "no lessons" (—).
  readonly hasNumbers = computed(() =>
    Object.values(this.draft()).some(days => days.some(value => value > 0))
  );

  readonly rows = computed<ClassRow[]>(() => {

    const firstDay = this.firstDay();

    return this.inputs().classes.map(schoolClass => {

      const values = this.draft()[schoolClass.classId];
      const saved = this.saved()[schoolClass.classId];

      const first = firstDay === null ? 0 : values[firstDay];
      const canCopy = !this.readOnly() && first > 0 && first <= this.periodCount();

      const cells = this.days().map<DayCell>(({ day, isOff }) => ({
        day,
        value: values[day],
        saved: saved[day],
        error: this.getError(values[day], isOff),
        isOff: isOff && saved[day] === 0,
        copyValue: canCopy && !isOff && day !== firstDay && values[day] !== first
          ? first
          : null,
      }));

      const targets = cells.filter(cell => cell.copyValue !== null);

      return {
        classId: schoolClass.classId,
        name: this.isArabic() ? schoolClass.classNameAr : schoolClass.classNameEn,
        sectionCount: schoolClass.sections.length,
        cells,
        total: values.reduce((sum, value) => sum + value, 0),
        copy: targets.length === 0
          ? 'none'
          : targets.some(cell => cell.value === 0) ? 'shown' : 'quiet',
      };
    });
  });

  private getError(value: number, isOff: boolean): DayError | null {

    if (value === 0) {
      return null;
    }

    if (isOff) {
      return 'DAY_OFF';
    }

    return value > this.periodCount() ? 'TOO_MANY' : null;
  }

  readonly hasErrors = computed(() =>
    this.rows().some(row => row.cells.some(cell => cell.error !== null))
  );

  readonly changesCount = computed(() =>
    this.rows().reduce(
      (count, row) => count + row.cells.filter(cell => cell.value !== cell.saved).length,
      0
    )
  );

  readonly hasChanges = computed(() => this.changesCount() > 0);

  readonly pluralKey = pluralKey;


  // =========================
  // Editing
  // =========================

  onDayChange(classId: number, day: number, value: number): void {
    this.updateWeek(classId, week => week.map((old, i) => i === day ? value : old));
  }

  // The number of the first day, for every day the class can have lessons.
  copyFirstDay(row: ClassRow): void {
    this.updateWeek(row.classId, week =>
      week.map((old, day) => row.cells[day].copyValue ?? old)
    );
  }

  private updateWeek(classId: number, change: (week: number[]) => number[]): void {
    this.draft.update(draft => ({ ...draft, [classId]: change(draft[classId]) }));
  }

  // Enter goes down to the same day of the next class, as in the grade sheet.
  onEnter(event: Event): void {

    const cell = (event.target as HTMLElement).closest('td');

    if (!cell || !(event.target instanceof HTMLInputElement)) {
      return;
    }

    event.preventDefault();

    const nextRow = cell.parentElement?.nextElementSibling as HTMLTableRowElement | null;
    const field = nextRow?.cells[cell.cellIndex]?.querySelector('input');

    field?.focus();
    field?.select();
  }


  // =========================
  // Save / Undo
  // =========================

  undo(): void {
    this.draft.set(this.saved());
  }

  // PUT /api/timetable/inputs/class-days
  save(): void {

    if (this.isSaving() || this.readOnly() || !this.hasChanges() || this.hasErrors()) {
      return;
    }

    // A day without lessons is not sent.
    const days: TimetableClassDay[] = this.rows().flatMap(row =>
      row.cells
        .filter(cell => cell.value > 0)
        .map(cell => ({
          classId: row.classId,
          dayOfWeek: cell.day,
          lastPeriod: cell.value,
        }))
    );

    this.isSaving.set(true);

    this.timetableService
      .saveClassDays({ academicTermId: this.inputs().academicTermId, days })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.isSaving.set(false);

          if (!response.success) {
            this.actionResult.show('error', this.apiMessageService.getMessage(response));
            return;
          }

          this.store.setClassDays(days);
          this.actionResult.show('success', this.apiMessageService.getMessage(response));
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to save the school days:', error);

          this.isSaving.set(false);
          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        },
      });
  }
}
