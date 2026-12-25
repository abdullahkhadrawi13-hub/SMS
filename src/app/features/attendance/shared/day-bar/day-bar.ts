import { Component, computed, inject, input, output } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { Language } from '../../../../core/services/language';
import {
  DayOff,
  formatAttendanceDate,
  fromApiDate,
  getDayOffName,
  toApiDate
} from '../attendance-shared';
import { AttendanceDaysOff } from '../attendance-days-off';

// The day of the daily summary and of the absentees tab, on the page
// background above their content: the date field, the "Today" button and
// the day written in words ("الخميس، 12/11/2026").
//
//   <app-day-bar
//     [date]="date()"
//     [maxDate]="maxDate"
//     [todayOnly]="todayOnly()"
//     [dayOff]="dayOff()"
//     (dateChange)="onDateChange($event)"
//   />
//
// - Dates use the API format: YYYY-MM-DD.
// - todayOnly (the attendance officer): no calendar, only "Today only"
//   and the day in words.
//
// The date field look is shared: styles.css (.field-box.is-date).
//
// The days off (AttendanceDaysOff, from the page) are grey in the calendar
// but can still be picked. A day off gets a small chip after the day in
// words: "عطلة أسبوعية", or "عطلة: " and the name of the holiday. The tab
// passes it from the answer it loaded (getDayOff).
@Component({
  selector: 'app-day-bar',
  imports: [
    MatButtonModule,
    MatDatepickerModule,
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './day-bar.html',
  styleUrl: './day-bar.css',
})
export class DayBar {

  private readonly language = inject(Language);
  private readonly daysOff = inject(AttendanceDaysOff);

  // The selected day, and the last day that can be chosen (today).
  readonly date = input.required<string>();
  readonly maxDate = input.required<string>();

  // True for the attendance officer (my-access -> todayOnly: true).
  readonly todayOnly = input(false);

  // The selected day is a day off (null = a school day, or not known yet).
  readonly dayOff = input<DayOff | null>(null);

  // The day the user picked (the tab loads its data).
  readonly dateChange = output<string>();

  // The date picker works with Date objects.
  readonly dateValue = computed(() => fromApiDate(this.date()));
  readonly maxDateValue = computed(() => fromApiDate(this.maxDate()));

  // [dateClass] of the calendar: the days off are grey.
  readonly dateClass = this.daysOff.dateClass;

  readonly isToday = computed(() => this.date() === this.maxDate());

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  // The holiday in the chip (null = an ordinary weekly day off).
  readonly dayOffName = computed(() => {
    const dayOff = this.dayOff();
    return dayOff ? getDayOffName(dayOff, this.isArabic()) : null;
  });

  // "السبت، 10/10/2026" or "Saturday, 10/10/2026".
  readonly displayDate = computed(() =>
    formatAttendanceDate(this.date(), this.isArabic())
  );


  onDateChange(value: Date | null): void {

    if (!value) {
      return;
    }

    this.dateChange.emit(toApiDate(value));
  }

  goToToday(): void {
    this.dateChange.emit(this.maxDate());
  }

}
