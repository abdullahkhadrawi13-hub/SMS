import {
  TimetableClass,
  TimetablePeriod,
  TimetableProblem,
  TimetableProblemCode,
} from '../../../core/models/timetable';


// =========================
// Shared types and helpers of the Timetable section
// =========================

// The tabs of the Timetable page: the published timetable, then the steps in
// the order the admin fills them.
// - published: the timetable everybody sees now
// - periods: when each period starts and ends
// - days:    how many periods each class has on each day
// - subjects: how the week of a class is shared between its subjects
// - generate: the check of the inputs, then the drafts
export type TimetableTab = 'published' | 'periods' | 'days' | 'subjects' | 'generate';

export const TIMETABLE_TABS: TimetableTab[] = ['published', 'periods', 'days', 'subjects', 'generate'];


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

// How late a period that overlaps the one before it must start, for itself
// and every period after it. null: no overlap, or the day would end after
// midnight.
export function getShiftMinutes(periods: readonly PeriodDraft[], index: number): number | null {

  if (getPeriodError(periods, index) !== 'OVERLAP') {
    return null;
  }

  const minutes = toMinutes(periods[index - 1].end) - toMinutes(periods[index].start);

  const lastEnd = Math.max(
    ...periods.slice(index).map(p => toMinutes(p.end)).filter(end => !Number.isNaN(end))
  );

  return lastEnd + minutes <= LAST_MINUTE_OF_DAY ? minutes : null;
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


// The periods a class has in a week, as saved. Every section of the class
// must fill exactly this number. A weekly day off does not count.
export function getWeekPeriods(schoolClass: TimetableClass, weeklyDaysOff: number[]): number {
  return schoolClass.days
    .filter(day => !weeklyDaysOff.includes(day.dayOfWeek))
    .reduce((sum, day) => sum + day.lastPeriod, 0);
}


// =========================
// Subject periods
// =========================

// The weekly periods of one subject in one section.
export interface SubjectPeriods {
  weekly: number;

  // Times a week with two periods back to back (each one is 2 of weekly).
  doubles: number;
}

// Every subject and section of every class → its periods.
export type SubjectPeriodsDraft = Record<string, SubjectPeriods>;

export function subjectPeriodsKey(subjectPlanId: number, sectionId: number): string {
  return `${subjectPlanId}-${sectionId}`;
}

export function toSubjectPeriodsDraft(classes: readonly TimetableClass[]): SubjectPeriodsDraft {
  const draft: SubjectPeriodsDraft = {};

  for (const subject of classes.flatMap(c => c.subjects)) {
    for (const section of subject.sections) {
      draft[subjectPeriodsKey(subject.subjectPlanId, section.sectionId)] = {
        weekly: section.weeklyPeriods,
        doubles: section.doubleLessons,
      };
    }
  }

  return draft;
}


// "أحمد محمد علي حسن" → "أحمد حسن": the first and family names, for a small
// cell. A name of two words stays whole ("عبد الله … أبو زيد").
const TWO_WORD_NAME = /^(عبد|أبو|ابو|بني|آل|abd|abdul|abdel|abu|bani|al)$/i;

export function getShortName(fullName: string): string {

  const words = fullName.trim().split(/\s+/);

  const firstLength = TWO_WORD_NAME.test(words[0]) ? 2 : 1;
  const lastLength = TWO_WORD_NAME.test(words.at(-2) ?? '') ? 2 : 1;

  if (words.length <= firstLength + lastLength) {
    return words.join(' ');
  }

  return [...words.slice(0, firstLength), ...words.slice(-lastLength)].join(' ');
}


// =========================
// Problems of the inputs (readiness)
// =========================

// Where a problem is fixed: a tab of this page, or another section.
export type ProblemPlace =
  | Exclude<TimetableTab, 'published' | 'generate'>
  | 'assignments'
  | 'teachers';

const PROBLEM_PLACES: Record<TimetableProblemCode, ProblemPlace> = {
  NoPeriods: 'periods',
  NoClasses: 'days',
  ClassDayOnDayOff: 'days',
  LastPeriodTooHigh: 'days',
  ClassNotInTimetable: 'days',
  SectionBelowPeriods: 'subjects',
  SectionAbovePeriods: 'subjects',
  DoubleLessonsDoNotFit: 'subjects',
  SubjectWithoutPeriods: 'subjects',
  MissingAssignment: 'assignments',
  TeacherAbovePeriods: 'assignments',
  TeacherInactive: 'teachers',
};

// null: a code this version does not know (its message still shows).
export function getProblemPlace(problem: TimetableProblem): ProblemPlace | null {
  return PROBLEM_PLACES[problem.code] ?? null;
}


// =========================
// Input tables
// =========================

// Enter in a cell goes down to the same field of the next row, as in the
// grade sheet. A cell can hold more than one field.
export function focusFieldBelow(event: Event): void {

  const field = event.target;

  if (!(field instanceof HTMLInputElement)) {
    return;
  }

  const cell = field.closest('td');
  const nextRow = cell?.parentElement?.nextElementSibling as HTMLTableRowElement | null;

  if (!cell) {
    return;
  }

  event.preventDefault();

  const position = [...cell.querySelectorAll('input')].indexOf(field);
  const next = nextRow?.cells[cell.cellIndex]?.querySelectorAll('input')[position];

  next?.focus();
  next?.select();
}


// Two drafts (or saved lists) with the same content.
export function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
