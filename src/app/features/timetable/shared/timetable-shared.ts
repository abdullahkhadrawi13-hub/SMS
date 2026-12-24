import { TimetableClass, TimetablePeriod } from '../../../core/models/timetable';


// =========================
// Shared types and helpers of the Timetable section
// =========================

// The tabs of the Timetable page, in the order the admin fills them.
// - periods: when each period starts and ends
// - days:    how many periods each class has on each day
export type TimetableTab = 'periods' | 'days';

export const TIMETABLE_TABS: TimetableTab[] = ['periods', 'days'];


// The API takes period numbers from 1 to 12.
export const MAX_PERIODS = 12;

// A new period starts when the last one ends, and is this long (minutes).
export const DEFAULT_PERIOD_MINUTES = 45;

// The first period of an empty day.
export const DEFAULT_DAY_START = '08:00';

const LAST_MINUTE_OF_DAY = 23 * 60 + 59;


// =========================
// Periods
// =========================

// One period on the screen: times as the browser's time field gives
// them ("08:00", or "" when the field is not complete).
// Its number is its place in the list (from 1).
export interface PeriodDraft {
  start: string;
  end: string;
}

export function toPeriodDrafts(periods: readonly TimetablePeriod[]): PeriodDraft[] {
  return [...periods]
    .sort((a, b) => a.periodNumber - b.periodNumber)
    .map(p => ({ start: p.startTime.slice(0, 5), end: p.endTime.slice(0, 5) }));
}

// The API wants seconds: "08:00" → "08:00:00".
export function toPeriods(drafts: readonly PeriodDraft[]): TimetablePeriod[] {
  return drafts.map((p, index) => ({
    periodNumber: index + 1,
    startTime: `${p.start}:00`,
    endTime: `${p.end}:00`,
  }));
}


// "08:45" → 525. "" (an incomplete field) → NaN.
export function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);

  return time === '' ? NaN : hours * 60 + minutes;
}

// 525 → "08:45". Never after 23:59.
export function fromMinutes(total: number): string {
  const value = Math.min(total, LAST_MINUTE_OF_DAY);

  const hours = String(Math.floor(value / 60)).padStart(2, '0');
  const minutes = String(value % 60).padStart(2, '0');

  return `${hours}:${minutes}`;
}

// "13:35" → "1:35": the way a school day is read, in both languages.
export function formatTime(time: string): string {
  const total = toMinutes(time);

  if (Number.isNaN(total)) {
    return '';
  }

  const hours = Math.floor(total / 60);

  return `${(hours + 11) % 12 + 1}:${String(total % 60).padStart(2, '0')}`;
}


// What is wrong with a period (a translation key under
// TIMETABLE.PERIOD_TIMES.ERRORS), or null. The same rules as the API.
export type PeriodError = 'INCOMPLETE' | 'START_AFTER_END' | 'OVERLAP';

export function getPeriodError(
  periods: readonly PeriodDraft[],
  index: number
): PeriodError | null {

  const period = periods[index];

  if (period.start === '' || period.end === '') {
    return 'INCOMPLETE';
  }

  if (toMinutes(period.start) >= toMinutes(period.end)) {
    return 'START_AFTER_END';
  }

  const previous = periods[index - 1];

  if (previous && previous.end !== '' && toMinutes(period.start) < toMinutes(previous.end)) {
    return 'OVERLAP';
  }

  return null;
}

// Minutes between a period and the next one (0 = no break).
export function getBreakAfter(periods: readonly PeriodDraft[], index: number): number {
  const next = periods[index + 1];

  if (!next) {
    return 0;
  }

  const gap = toMinutes(next.start) - toMinutes(periods[index].end);

  return gap > 0 ? gap : 0;
}


// =========================
// School days
// =========================

export const WEEK_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

// Every class → its number of periods on each day (index 0 = Sunday).
// 0 = no lessons on that day.
export type ClassDaysDraft = Record<number, number[]>;

export function toClassDaysDraft(classes: readonly TimetableClass[]): ClassDaysDraft {
  const draft: ClassDaysDraft = {};

  for (const schoolClass of classes) {
    const days = WEEK_DAYS.map(() => 0);

    for (const day of schoolClass.days) {
      days[day.dayOfWeek] = day.lastPeriod;
    }

    draft[schoolClass.classId] = days;
  }

  return draft;
}


// Two drafts (or saved lists) with the same content.
export function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
