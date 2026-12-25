import {
  SchoolCalendar,
  SPECIAL_DAY_HOLIDAY,
  SPECIAL_DAY_SCHOOL,
  SpecialDay,
  SpecialDayKind,
} from '../../core/models/special-day';

// School days and days off (weekly days off + special days).
// Used by Settings → Holidays and special days, by the date picker of the
// attendance page and by the student's month calendar.
// Dates are text in the API format "YYYY-MM-DD", so they compare as text.


// "YYYY-MM-DD" moved by a number of days (local dates, never UTC).
export function addDays(date: string, days: number): string {

  const [year, month, day] = date.split('-').map(Number);
  const moved = new Date(year, month - 1, day + days);

  return [
    moved.getFullYear(),
    String(moved.getMonth() + 1).padStart(2, '0'),
    String(moved.getDate()).padStart(2, '0'),
  ].join('-');
}

// 0 Sunday … 6 Saturday.
export function getWeekday(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).getDay();
}

// Splits a period into pieces of at most maxDays days, in order.
export function splitPeriod(
  from: string,
  to: string,
  maxDays: number
): { from: string; to: string }[] {

  const pieces: { from: string; to: string }[] = [];

  for (let start = from; start <= to; start = addDays(start, maxDays)) {
    const end = addDays(start, maxDays - 1);
    pieces.push({ from: start, to: end < to ? end : to });
  }

  return pieces;
}

export function findSpecialDay(calendar: SchoolCalendar, date: string): SpecialDay | null {
  return calendar.days.find(day => day.date === date) ?? null;
}

// The backend's rule: a holiday is a day off, and so is a weekly day off
// that is not an extra school day.
export function isDayOff(calendar: SchoolCalendar, date: string): boolean {

  const special = findSpecialDay(calendar, date);

  return special?.kind === SPECIAL_DAY_HOLIDAY
    || (
      calendar.weeklyDaysOff.includes(getWeekday(date))
      && special?.kind !== SPECIAL_DAY_SCHOOL
    );
}


// Days in a row with the same kind and names, shown as one line
// ("Mid-term break, 8 to 12 November · 5 days").
export interface SpecialDayRange {
  from: string;
  to: string;
  kind: SpecialDayKind;
  nameAr: string;
  nameEn: string;
  count: number;
}

export function groupSpecialDays(days: readonly SpecialDay[]): SpecialDayRange[] {

  const ranges: SpecialDayRange[] = [];

  for (const day of [...days].sort((a, b) => a.date.localeCompare(b.date))) {

    const last = ranges.at(-1);

    if (
      last
      && addDays(last.to, 1) === day.date
      && last.kind === day.kind
      && last.nameAr === day.nameAr
      && last.nameEn === day.nameEn
    ) {
      last.to = day.date;
      last.count++;
    } else {
      ranges.push({
        from: day.date,
        to: day.date,
        kind: day.kind,
        nameAr: day.nameAr,
        nameEn: day.nameEn,
        count: 1,
      });
    }
  }

  return ranges;
}
