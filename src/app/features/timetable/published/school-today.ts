import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { catchError, forkJoin, of, timer } from 'rxjs';

import { AcademicTerm } from '../../../core/models/academic-term';
import { SchoolCalendar, SPECIAL_DAYS_MAX_RANGE } from '../../../core/models/special-day';
import { AcademicTermsService } from '../../../core/services/academic-terms';
import { SpecialDaysService } from '../../../core/services/special-days';
import { addDays } from '../../../shared/utils/school-days';

import { toApiDate } from '../../attendance/shared/attendance-shared';


// How often the clock is read, so "now" and "next" move by themselves.
const TICK_MS = 20_000;


// The clock of the pages «جدولي» and «جدول أبنائي», with what decides if
// there is school today: the current term and the days off.
//   GET /api/academicterms/current
//   GET /api/specialdays?from=&to=   (today and the 59 days after it)
//
// If one of the two fails, the week still shows, with nothing about today:
// better than "now: Mathematics" on a holiday.
//
// Not providedIn 'root': each page provides it.
@Injectable()
export class SchoolToday {

  private readonly termsService = inject(AcademicTermsService);
  private readonly specialDaysService = inject(SpecialDaysService);

  private readonly now = signal(new Date());

  readonly date = computed(() => toApiDate(this.now()));

  // Minutes since midnight.
  readonly minute = computed(() => this.now().getHours() * 60 + this.now().getMinutes());

  readonly term = signal<AcademicTerm | null>(null);
  readonly calendar = signal<SchoolCalendar | null>(null);

  // The two answers are here (or failed).
  readonly isReady = signal(false);

  // Before the first day of the term, or after the last one.
  readonly isOutsideTerm = computed(() => {

    const term = this.term();
    const date = this.date();

    return term === null
      || date < term.startDate.slice(0, 10)
      || date > term.endDate.slice(0, 10);
  });


  constructor() {

    const destroyRef = inject(DestroyRef);

    timer(TICK_MS, TICK_MS)
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(() => this.now.set(new Date()));

    const from = this.date();

    forkJoin({
      term: this.termsService.getCurrentTerm().pipe(catchError(() => of(null))),
      calendar: this.specialDaysService
        .getCalendar(from, addDays(from, SPECIAL_DAYS_MAX_RANGE - 1))
        .pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(({ term, calendar }) => {
        this.term.set(term?.success ? term.data : null);
        this.calendar.set(calendar?.success ? calendar.data : null);
        this.isReady.set(true);
      });
  }
}
