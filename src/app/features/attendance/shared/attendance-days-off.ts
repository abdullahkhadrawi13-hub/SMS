import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap } from 'rxjs';

import { MatCalendarCellClassFunction } from '@angular/material/datepicker';

import { DEFAULT_WEEKLY_DAYS_OFF } from '../../../core/models/school-settings';
import { SchoolCalendar } from '../../../core/models/special-day';
import { AcademicTermsService } from '../../../core/services/academic-terms';
import { SpecialDaysService } from '../../../core/services/special-days';
import { addDays, isDayOff } from '../../../shared/utils/school-days';

import { toApiDate, todayApiDate } from './attendance-shared';

// Without a current term: the calendar knows the holidays of the last
// 60 days (today included).
const DAYS_BACK = 59;


// The days off that the date pickers of the attendance page show in grey:
// the weekly days off and the holidays of the current term, without the
// extra school days.
//   GET /api/academicterms/current   the start of the term
//   GET /api/specialdays             from there to today
//
// Provided by AttendancePage, so the page asks once and the record tab's
// selector and the day bar (summary, absentees) share the answer.
//
// It is only a look: a day off can still be picked, to read or correct what
// was recorded. If a day is really a day off is said by the answer of the
// sheet, the summary and the absentees list (see getDayOff). So a failed
// request is not an error: the calendar greys the backend's default days
// (Friday and Saturday).
@Injectable()
export class AttendanceDaysOff {

  private readonly termsService = inject(AcademicTermsService);
  private readonly specialDaysService = inject(SpecialDaysService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly calendar = signal<SchoolCalendar>({
    weeklyDaysOff: DEFAULT_WEEKLY_DAYS_OFF,
    days: [],
  });

  // [dateClass] of mat-datepicker: 'is-day-off' on the days off of the
  // month view. A new function when the days change, so an open calendar
  // draws its cells again.
  readonly dateClass = computed<MatCalendarCellClassFunction<Date>>(() => {
    const calendar = this.calendar();

    return (date, view) =>
      view === 'month' && isDayOff(calendar, toApiDate(date)) ? 'is-day-off' : '';
  });


  constructor() {

    const today = todayApiDate();

    this.termsService
      .getCurrentTerm()
      .pipe(
        catchError(() => of(null)),
        switchMap(response => {
          const start = response?.data?.startDate.slice(0, 10);

          return this.specialDaysService.getCalendar(
            start && start <= today ? start : addDays(today, -DAYS_BACK),
            today
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.calendar.set(response.data);
          }
        },
        error: (error) => console.error('Failed to load the days off:', error),
      });
  }

}
