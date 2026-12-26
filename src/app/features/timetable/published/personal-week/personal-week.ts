import { Component, computed, inject, input, signal } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { SPECIAL_DAYS_MAX_RANGE } from '../../../../core/models/special-day';
import { PublishedTimetable, PublishedTimetableState } from '../../../../core/models/timetable';
import { Language } from '../../../../core/services/language';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { pluralKey } from '../../../../shared/utils/plural';
import { getWeekday } from '../../../../shared/utils/school-days';

import { DraftDayList } from '../../draft-view/draft-day-list/draft-day-list';
import {
  DraftViewMode,
  toPeriodColumns,
  toScreenLessons,
  toSortedIds,
} from '../../draft-view/draft-shared';
import { DraftWeek } from '../../draft-view/draft-week/draft-week';
import { WEEK_DAYS } from '../../shared/timetable-shared';
import { SchoolToday } from '../school-today';
import { getFirstSchoolDate, getHolidayName, getTodayLessons } from '../today-lessons';
import { TodayStrip } from '../today-strip/today-strip';


// One published week, for the one who follows it (the teacher, the student,
// or a parent for one child): today above, then the week. Nothing in it opens
// anything.
//
// Not published, or under review: a card with the message of the backend.
//
// The page provides SchoolToday, and shows this once SchoolToday is ready.
@Component({
  selector: 'app-personal-week',
  imports: [
    TranslatePipe,
    DraftDayList,
    DraftWeek,
    StateCard,
    TodayStrip,
  ],
  templateUrl: './personal-week.html',
  styleUrl: './personal-week.css',
})
export class PersonalWeek {

  private readonly language = inject(Language);
  private readonly school = inject(SchoolToday);

  readonly timetable = input.required<PublishedTimetable>();

  // The message of the response.
  readonly message = input('');

  // The name above the week. '' = the section of the lessons.
  readonly name = input('');

  readonly mode = input.required<DraftViewMode>();

  readonly State = PublishedTimetableState;

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // ===== The week =====

  readonly lessons = computed(() =>
    toScreenLessons(this.timetable().lessons, this.isArabic())
  );

  readonly title = computed(() => this.name() || (this.lessons()[0]?.sectionName ?? ''));

  readonly columns = computed(() => toPeriodColumns(this.timetable().periods, this.lessons()));

  // The school days, also those with no lessons (a teacher's free day).
  readonly days = computed(() => {

    const weeklyDaysOff = this.school.calendar()?.weeklyDaysOff;

    return toSortedIds([
      ...weeklyDaysOff ? WEEK_DAYS.filter(day => !weeklyDaysOff.includes(day)) : [],
      ...this.lessons().map(l => l.day),
    ]);
  });

  readonly sectionCount = computed(() => new Set(this.lessons().map(l => l.sectionId)).size);


  // ===== Today =====

  readonly date = this.school.date;

  // null: the days off are not known, or the term did not start or ended.
  readonly today = computed(() => {

    const calendar = this.school.calendar();

    return calendar === null || this.school.isOutsideTerm()
      ? null
      : getTodayLessons(
          this.lessons(),
          this.timetable().periods,
          calendar,
          this.school.date(),
          this.school.minute()
        );
  });

  readonly holidayName = computed(() => {
    const calendar = this.school.calendar();

    return calendar ? getHolidayName(calendar, this.date(), this.isArabic()) : '';
  });

  // Today, or the first school day after it.
  private readonly firstSchoolDate = computed(() => {
    const calendar = this.school.calendar();

    return calendar
      ? getFirstSchoolDate(calendar, this.days(), this.date(), SPECIAL_DAYS_MAX_RANGE)
      : null;
  });

  // After a day off. Not after the last day of the term.
  readonly schoolReturns = computed(() => {

    const date = this.firstSchoolDate();
    const end = this.school.term()?.endDate.slice(0, 10);

    return date !== null && date > this.date() && end !== undefined && date <= end ? date : null;
  });

  // The marked row (null on a day off).
  readonly todayWeekday = computed(() => {
    const today = this.today();

    return today && today.state !== 'DAY_OFF' ? getWeekday(this.date()) : null;
  });


  // ===== The open day (phone) =====

  private readonly pickedDay = signal<number | null>(null);

  readonly day = computed(() => {

    const picked = this.pickedDay();
    const first = this.firstSchoolDate();

    if (picked !== null && this.days().includes(picked)) {
      return picked;
    }

    return first !== null ? getWeekday(first) : this.days()[0] ?? 0;
  });

  selectDay(day: number): void {
    this.pickedDay.set(day);
  }

  readonly pluralKey = pluralKey;
}
