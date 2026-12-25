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

import { TranslatePipe } from '@ngx-translate/core';

import { TimetableInputs } from '../../../../core/models/timetable';
import { ApiMessageService } from '../../../../core/services/api-message';
import { TimetableService } from '../../../../core/services/timetable';
import { SaveBar } from '../../../../shared/components/save-bar/save-bar';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { ActionResult } from '../../../../shared/services/action-result';
import { pluralKey } from '../../../../shared/utils/plural';

import { TimetableInputsStore } from '../../shared/timetable-inputs-store';
import {
  DEFAULT_DAY_START,
  DEFAULT_PERIOD_MINUTES,
  formatTime,
  fromMinutes,
  getBreakAfter,
  getPeriodError,
  getShiftMinutes,
  isSame,
  MAX_PERIODS,
  PeriodDraft,
  PeriodError,
  toMinutes,
  toPeriodDrafts,
  toPeriods,
} from '../../shared/timetable-shared';
import { SchoolDayPreview } from '../school-day-preview/school-day-preview';
import { TimetableIntro } from '../timetable-intro/timetable-intro';


// One row of the table, with everything its line shows.
interface PeriodRow extends PeriodDraft {
  number: number;
  error: PeriodError | null;
  minutes: number;
  breakAfter: number;
  startChanged: boolean;
  endChanged: boolean;

  // It starts before the one above it ends: the minutes that move it (and
  // the ones after it) to the end of that one. null: not possible.
  shiftMinutes: number | null;
}


// The "Period times" tab: when each period starts and ends.
// The same times for every class and every day of the term.
// Breaks are not entered: a gap between two periods shows as a break.
//
// PUT /api/timetable/inputs/periods sends the full list each time.
@Component({
  selector: 'app-period-times-tab',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    SaveBar,
    StateCard,
    SchoolDayPreview,
    TimetableIntro,
  ],
  templateUrl: './period-times-tab.html',
  styleUrl: './period-times-tab.css',
})
export class PeriodTimesTab {

  private readonly store = inject(TimetableInputsStore);
  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly destroyRef = inject(DestroyRef);

  readonly inputs = input.required<TimetableInputs>();
  readonly readOnly = input(false);

  // "Next": open the school days tab.
  readonly next = output<void>();


  // ===== Saved and on the screen =====

  // Compared by content: saving another tab does not reset this one.
  private readonly saved = computed(
    () => toPeriodDrafts(this.inputs().periods),
    { equal: isSame }
  );

  // What is on the screen. Starts again from the saved times
  // when they change (another term, or after saving).
  readonly periods = linkedSignal<PeriodDraft[]>(() => this.saved());

  readonly isSaving = signal(false);

  readonly hasChanges = computed(() => !isSame(this.periods(), this.saved()));

  readonly rows = computed<PeriodRow[]>(() => {

    const periods = this.periods();
    const saved = this.saved();

    return periods.map((period, index) => ({
      ...period,
      number: index + 1,
      error: getPeriodError(periods, index),
      minutes: toMinutes(period.end) - toMinutes(period.start),
      breakAfter: getBreakAfter(periods, index),
      startChanged: period.start !== saved[index]?.start,
      endChanged: period.end !== saved[index]?.end,
      shiftMinutes: getShiftMinutes(periods, index),
    }));
  });

  readonly hasErrors = computed(() => this.rows().some(row => row.error !== null));

  // Added, removed and edited periods.
  readonly changesCount = computed(() => {

    const rows = this.rows();
    const removed = Math.max(this.saved().length - rows.length, 0);

    return removed + rows.filter(row => row.startChanged || row.endChanged).length;
  });

  readonly canAdd = computed(() => this.periods().length < MAX_PERIODS);

  readonly maxPeriods = MAX_PERIODS;
  readonly pluralKey = pluralKey;
  readonly formatTime = formatTime;


  // =========================
  // Editing
  // =========================

  onTimeChange(index: number, field: keyof PeriodDraft, event: Event): void {

    const value = (event.target as HTMLInputElement).value;

    this.periods.update(periods =>
      periods.map((period, i) => i === index ? { ...period, [field]: value } : period)
    );
  }

  // The new period starts when the last one ends.
  addPeriod(): void {

    if (!this.canAdd()) {
      return;
    }

    this.periods.update(periods => {

      const start = periods.at(-1)?.end || DEFAULT_DAY_START;
      const end = fromMinutes(toMinutes(start) + DEFAULT_PERIOD_MINUTES);

      return [...periods, { start, end }];
    });
  }

  // The period that starts too early, and the ones after it, start later.
  // The breaks and the length of the periods stay the same.
  shiftFrom(index: number, minutes: number): void {

    const shift = (time: string) => time === '' ? '' : fromMinutes(toMinutes(time) + minutes);

    this.periods.update(periods =>
      periods.map((period, i) => i < index
        ? period
        : { start: shift(period.start), end: shift(period.end) }
      )
    );
  }

  // Only the last one: the numbers go from 1 with no gap.
  removeLastPeriod(): void {
    this.periods.update(periods => periods.slice(0, -1));
  }


  // =========================
  // Save / Undo
  // =========================

  undo(): void {
    this.periods.set(this.saved());
  }

  // PUT /api/timetable/inputs/periods
  save(): void {

    if (this.isSaving() || this.readOnly() || !this.hasChanges() || this.hasErrors()) {
      return;
    }

    const body = {
      academicTermId: this.inputs().academicTermId,
      periods: toPeriods(this.periods()),
    };

    this.isSaving.set(true);

    this.timetableService
      .savePeriods(body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.isSaving.set(false);

          if (!response.success) {
            this.actionResult.show('error', this.apiMessageService.getMessage(response));
            return;
          }

          this.store.setPeriods(body.periods);
          this.actionResult.show('success', this.apiMessageService.getMessage(response));
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to save the period times:', error);

          this.isSaving.set(false);
          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        },
      });
  }
}
