// Special days (API Reference, section 12, PR #57): the exceptions to the
// school's weekly days off. Every signed-in user reads them; only the Admin
// adds and deletes them. There is no edit: delete the days and add them again.

// kind is sent and received as a number:
//   1 = a holiday (no school on a school day, or a named weekly day off)
//   2 = an extra school day (the school works on a weekly day off)
export type SpecialDayKind = 1 | 2;

export const SPECIAL_DAY_HOLIDAY: SpecialDayKind = 1;
export const SPECIAL_DAY_SCHOOL: SpecialDayKind = 2;

// The backend accepts at most 60 days in one request (GET, POST and DELETE).
export const SPECIAL_DAYS_MAX_RANGE = 60;


// One day. A holiday of 5 days comes as 5 items.
export interface SpecialDay {
  date: string;          // "YYYY-MM-DD"
  kind: SpecialDayKind;
  nameAr: string;
  nameEn: string;
}

// GET /api/specialdays?from=&to=
// weeklyDaysOff: 0 Sunday … 6 Saturday, like Date.getDay().
export interface SchoolCalendar {
  weeklyDaysOff: readonly number[];
  days: readonly SpecialDay[];
}

// POST /api/specialdays: the same kind and names for every day of the range.
export interface AddSpecialDaysRequest {
  fromDate: string;
  toDate: string;
  kind: SpecialDayKind;
  nameAr: string;
  nameEn: string;
}

// daysWithAttendance: days of the range that already have attendance records.
// Counted only for a new holiday (null for an extra school day). Above 0,
// the message of the response has a warning to show.
export interface AddSpecialDaysResult {
  addedDays: number;
  daysWithAttendance: number | null;
}

// DELETE /api/specialdays?from=&to=&kind=
// daysWithAttendance: counted only for extra school days (null for holidays).
export interface DeleteSpecialDaysResult {
  deletedCount: number;
  daysWithAttendance: number | null;
}
