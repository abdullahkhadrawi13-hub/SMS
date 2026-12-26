import {
  AttendanceDay,
  AttendanceDaySections,
  AttendanceStatus
} from '../../../core/models/attendance';
import { TodayAttendance } from '../../../core/models/dashboard';
import { fromApiDateTime } from '../../../shared/utils/date-time';

// The models sent to / received from the API are in core/models/attendance.ts.
// This file keeps only what the attendance screens use.

// =====================================================
// View models (used only inside the attendance screens)
// =====================================================

// The status chosen on the screen for each student (by studentId).
// null = no status chosen yet.
export type AttendanceDraft = Record<number, AttendanceStatus | null>;

// Emitted by the sheet when the user picks a status for a student.
export interface AttendanceStatusChange {
  studentId: number;
  status: AttendanceStatus;
}

// Counters shown above the sheet and used to enable the Save button.
export interface AttendanceSheetStats {
  total: number;
  present: number;
  absent: number;

  // Still to be marked before saving.
  unmarked: number;

  // Day off only: not recorded, and cannot be recorded any more.
  unrecorded: number;

  changes: number;
}

// The tabs of the attendance page. The active tab is kept in the URL:
// /attendance (record), /attendance?tab=summary, /attendance?tab=absentees.
export type AttendanceTab = 'record' | 'summary' | 'absentees';

// The names of a section in the current language, as the parameters of
// ATTENDANCE.RECORD_SHEET.TITLE ("Grade 1 · section B").
export interface SectionName {
  className: string;
  sectionName: string;
}

// One section in the absentees tab (its class and section names).
// Kept by the absentees tab when the user picks a section, so the section stays
// selected (with 0 absent) when another date has no absent students in it.
export interface AbsenteeSection {
  classId: number;
  classNameAr: string;
  classNameEn: string;
  sectionId: number;
  sectionAr: string;
  sectionEn: string;
}

// "Open the sheet of this section on this date", sent by the daily summary
// and the absentees tabs to the page, which opens it in the record tab.
export interface AttendanceSheetTarget {
  classId: number;
  sectionId: number;
  date: string;
}

// =====================================================
// Date helpers
// =====================================================

// Locale used to show dates: Arabic month/day names with Latin digits,
// so the numbers match the rest of the system.
export const ATTENDANCE_LOCALE_AR = 'ar-JO-u-nu-latn';
export const ATTENDANCE_LOCALE_EN = 'en-GB';

// Date -> "YYYY-MM-DD" using the LOCAL date parts.
// Do not use toISOString() here: it converts to UTC, so in Amman (UTC+3)
// a date picked at midnight would become the previous day.
export function toApiDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

// "YYYY-MM-DD" -> local Date (midnight, local time).
export function fromApiDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);

  return new Date(year, month - 1, day);
}

export function todayApiDate(): string {
  return toApiDate(new Date());
}


// =====================================================
// Day off (a weekly day off or a holiday)
// =====================================================

// A day with no school. The names are null on an ordinary weekly day off.
export interface DayOff {
  date: string;
  nameAr: string | null;
  nameEn: string | null;
}

// The day off of this date, read from the sheet, the daily summary or the
// absentees list. null = a school day, or the answer is not here yet (the
// old answer of another date stays on the screen while the new one loads).
export function getDayOff(answer: AttendanceDay | null, date: string): DayOff | null {
  return answer?.isDayOff && answer.date === date
    ? { date, nameAr: answer.dayOffNameAr, nameEn: answer.dayOffNameEn }
    : null;
}

// The attendance officer's "today" (GET /api/dashboard/teacher/me) in the
// shape of the daily summary. null = no term covers today.
export function toDaySections(
  today: TodayAttendance | null,
  date: string
): AttendanceDaySections | null {

  return today && {
    date,
    isDayOff: today.isDayOff,
    dayOffNameAr: today.dayOffNameAr,
    dayOffNameEn: today.dayOffNameEn,
    totalSections: today.sectionsTotal,
    completedSections: today.sectionsComplete,
    totalAbsent: today.absentCount,
    sections: today.classes.flatMap(cls =>
      cls.sections.map(section => ({
        classId: cls.classId,
        classNameAr: cls.nameAr,
        classNameEn: cls.nameEn,
        sectionId: section.sectionId,
        sectionAr: section.nameAr,
        sectionEn: section.nameEn,
        studentCount: section.studentCount,
        recordedCount: section.recordedCount,
        absentCount: section.absentCount,
        isComplete: section.state === 'complete'
      }))
    )
  };
}

// The name of the holiday, or null for an ordinary weekly day off.
export function getDayOffName(dayOff: DayOff, isArabic: boolean): string | null {
  return (isArabic
    ? dayOff.nameAr || dayOff.nameEn
    : dayOff.nameEn || dayOff.nameAr) || null;
}

// "YYYY-MM-DD" -> "الخميس، 08/10/2026" or "Thursday, 08/10/2026".
export function formatAttendanceDate(
  value: string,
  isArabic: boolean
): string {
  return new Intl.DateTimeFormat(
    isArabic ? ATTENDANCE_LOCALE_AR : ATTENDANCE_LOCALE_EN,
    {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }
  ).format(fromApiDate(value));
}


// =====================================================
// Date + time helpers (recordedAt / editedAt)
// =====================================================

// Time fields arrive in UTC but WITHOUT a trailing "Z", so they are read
// with fromApiDateTime() from shared/utils/date-time.ts (also used by the
// grades and academic years pages).

// UTC time from the API -> the local time only: "08:05 ص" or "08:05"
// (when a day was recorded or edited, in the student's attendance).
export function formatAttendanceTime(
  value: string,
  isArabic: boolean
): string {
  return new Intl.DateTimeFormat(
    isArabic ? ATTENDANCE_LOCALE_AR : ATTENDANCE_LOCALE_EN,
    {
      hour: '2-digit',
      minute: '2-digit'
    }
  ).format(fromApiDateTime(value));
}
