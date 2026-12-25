import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import {
  AttendanceRecord,
  AttendanceTermSummary,
} from '../../../../core/models/attendance';
import { DEFAULT_WEEKLY_DAYS_OFF } from '../../../../core/models/school-settings';
import { SchoolCalendar } from '../../../../core/models/special-day';
import { Language } from '../../../../core/services/language';
import { SpecialDaysService } from '../../../../core/services/special-days';
import { NumbersStrip } from '../../../../shared/components/numbers-strip/numbers-strip';
import { toApiDate, todayApiDate } from '../../shared/attendance-shared';
import { AbsenceList } from '../absence-list/absence-list';
import { AttendanceCalendar } from '../attendance-calendar/attendance-calendar';
import {
  AttendanceTermOption,
  CalendarMonth,
  getCalendarRange,
  getMonthOf,
  getTermCounts,
  getTermLabelParams,
  getTermNumbers,
} from '../student-attendance';


// One term of one student's attendance:
//   the numbers (app-numbers-strip), then the month calendar and «أيام الغياب» side by side
//   (one under the other on the phone).
// Used by «حضوري», «حضور أبنائي» and the "Attendance" tab of the student page.
// The page loads the attendance; this shows the chosen term, and loads the
// days off of its months (GET /api/specialdays: weekly days off, holidays and
// extra school days). If that fails, the calendar greys the backend's default
// weekly days off (Friday and Saturday): it still works, so no error shows.
@Component({
  selector: 'app-term-attendance',
  imports: [
    MatIconModule,
    TranslatePipe,
    NumbersStrip,
    AttendanceCalendar,
    AbsenceList,
  ],
  templateUrl: './term-attendance.html',
  styleUrl: './term-attendance.css',
})
export class TermAttendance {

  private readonly language = inject(Language);

  private readonly specialDaysService = inject(SpecialDaysService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly calendar = viewChild(AttendanceCalendar);


  // Every record of the student (every term), oldest first.
  readonly records = input.required<AttendanceRecord[]>();

  // The per-term counts (GET …/summary/…).
  readonly summaries = input.required<AttendanceTermSummary[]>();

  // The term shown.
  readonly term = input.required<AttendanceTermOption>();



  readonly today = todayApiDate();

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  readonly termRecords = computed(() =>
    this.records().filter(r => r.academicTermId === this.term().academicTermId)
  );

  readonly counts = computed(() =>
    getTermCounts(
      this.summaries().find(s => s.academicTermId === this.term().academicTermId) ?? null,
      this.termRecords()
    )
  );

  // The numbers strip: days absent, present, recorded, and the rate.
  readonly numbers = computed(() =>
    getTermNumbers(this.counts(), this.isArabic())
  );

  readonly range = computed(() =>
    getCalendarRange(this.termRecords(), this.term().isCurrent, this.today)
  );

  // The weekly days off and the special days of the months shown.
  readonly schoolCalendar = signal<SchoolCalendar>({
    weeklyDaysOff: DEFAULT_WEEKLY_DAYS_OFF,
    days: [],
  });

  // Whole months, as text: another child with the same months asks nothing.
  private readonly months = computed(() => {

    const [firstYear, firstMonth] = getMonthOf(this.range().from);
    const [lastYear, lastMonth] = getMonthOf(this.range().to);

    return [
      toApiDate(new Date(firstYear, firstMonth, 1)),
      toApiDate(new Date(lastYear, lastMonth + 1, 0)),
    ].join('/');
  });

  private calendarRequest?: Subscription;

  // The month shown: the last month of the term (today's month for the
  // current term). It starts again when another term is chosen.
  readonly month = linkedSignal<CalendarMonth>(() => getMonthOf(this.range().to));

  // The day picked in «أيام الغياب». Cleared when another term is chosen.
  readonly selectedDate = linkedSignal<string | null>(() => {
    this.term();
    return null;
  });

  readonly termName = computed(() =>
    getTermLabelParams(this.term(), this.isArabic()).term
  );

  readonly termLabel = computed(() =>
    getTermLabelParams(this.term(), this.isArabic())
  );


  constructor() {
    effect(() => {
      const [from, to] = this.months().split('/');
      untracked(() => this.loadCalendar(from, to));
    });
  }

  private loadCalendar(from: string, to: string): void {

    this.calendarRequest?.unsubscribe();

    this.calendarRequest = this.specialDaysService
      .getCalendar(from, to)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.schoolCalendar.set(response.data);
          }
        },
        error: (error) => console.error('Failed to load the days off:', error),
      });
  }


  // A day in «أيام الغياب»: its month, outlined, with the focus on it.
  showDay(date: string): void {
    this.month.set(getMonthOf(date));
    this.selectedDate.set(date);
    this.calendar()?.focusDay(date);
  }
}
