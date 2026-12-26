import { SchoolCalendar } from '../../../core/models/special-day';
import { TimetablePeriod } from '../../../core/models/timetable';
import {
  addDays,
  findSpecialDay,
  getWeekday,
  isDayOff,
} from '../../../shared/utils/school-days';

import { DraftLesson, isSameDouble } from '../draft-view/draft-shared';
import { formatTime, toMinutes } from '../shared/timetable-shared';


// =========================
// The lessons of today (the strip above the week)
// =========================

// A lesson with its times. The two halves of a double lesson are one.
export interface TimedLesson {
  lesson: DraftLesson;

  // "9:30", as in the table.
  startsAt: string;
  endsAt: string;

  startMinute: number;
  endMinute: number;
}

// What is happening now:
//   DAY_OFF   a holiday or a weekly day off
//   FREE      a school day with no lessons in this timetable
//   BEFORE    before the first lesson
//   LESSON    in a lesson
//   BETWEEN   a break, or a free period between two lessons
//   ENDED     after the last lesson
export type TodayState = 'DAY_OFF' | 'FREE' | 'BEFORE' | 'LESSON' | 'BETWEEN' | 'ENDED';

export interface TodayLessons {
  state: TodayState;

  // Periods, as they are counted under the week (a double lesson is 2).
  count: number;

  // LESSON only.
  now: TimedLesson | null;

  // BEFORE, LESSON and BETWEEN (null in the last lesson).
  next: TimedLesson | null;

  // The period of now in the week. null: not in a lesson.
  nowPeriod: number | null;
}


export function getTodayLessons(
  lessons: readonly DraftLesson[],
  periods: readonly TimetablePeriod[],
  calendar: SchoolCalendar,
  date: string,
  minute: number
): TodayLessons {

  const today = lessons.filter(l => l.day === getWeekday(date));

  const result: TodayLessons = {
    state: 'FREE',
    count: today.length,
    now: null,
    next: null,
    nowPeriod: null,
  };

  if (isDayOff(calendar, date)) {
    return { ...result, state: 'DAY_OFF', count: 0 };
  }

  const timed = toTimedLessons(today, periods);

  if (timed.length === 0) {
    return result;
  }

  const now = timed.find(l => minute >= l.startMinute && minute < l.endMinute) ?? null;
  const next = timed.find(l => l.startMinute > minute) ?? null;

  if (now) {
    return { ...result, state: 'LESSON', now, next, nowPeriod: findPeriod(periods, minute) };
  }

  return {
    ...result,
    state: next === null ? 'ENDED' : next === timed[0] ? 'BEFORE' : 'BETWEEN',
    next,
  };
}


function toTimedLessons(
  dayLessons: readonly DraftLesson[],
  periods: readonly TimetablePeriod[]
): TimedLesson[] {

  const timed: TimedLesson[] = [];

  for (const lesson of [...dayLessons].sort((a, b) => a.period - b.period)) {

    const period = periods.find(p => p.periodNumber === lesson.period);

    if (!period) {
      continue;
    }

    const start = period.startTime.slice(0, 5);
    const end = period.endTime.slice(0, 5);
    const last = timed.at(-1);

    if (last && isSameDouble(last.lesson, lesson)) {
      last.endsAt = formatTime(end);
      last.endMinute = toMinutes(end);
      continue;
    }

    timed.push({
      lesson,
      startsAt: formatTime(start),
      endsAt: formatTime(end),
      startMinute: toMinutes(start),
      endMinute: toMinutes(end),
    });
  }

  return timed;
}

function findPeriod(periods: readonly TimetablePeriod[], minute: number): number | null {
  return periods.find(p =>
    minute >= toMinutes(p.startTime.slice(0, 5)) && minute < toMinutes(p.endTime.slice(0, 5))
  )?.periodNumber ?? null;
}


// The day the phone opens on: today, or the first school day after it.
// null: no school day in the days of the calendar.
export function getFirstSchoolDate(
  calendar: SchoolCalendar,
  days: readonly number[],
  from: string,
  maxDays: number
): string | null {

  for (let i = 0; i < maxDays; i++) {

    const date = addDays(from, i);

    if (!isDayOff(calendar, date) && days.includes(getWeekday(date))) {
      return date;
    }
  }

  return null;
}


// The name of the holiday, or '' for an ordinary weekly day off.
export function getHolidayName(calendar: SchoolCalendar, date: string, isArabic: boolean): string {

  const day = findSpecialDay(calendar, date);

  return day ? (isArabic ? day.nameAr || day.nameEn : day.nameEn || day.nameAr) : '';
}
