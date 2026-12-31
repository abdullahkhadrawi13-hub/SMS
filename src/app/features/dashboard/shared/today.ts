import { TodayAttendance } from '../../../core/models/dashboard';

import { formatAttendanceDate, todayApiDate } from '../../attendance/shared/attendance-shared';


// The line under the title of the staff home pages.
export function todayText(isArabic: boolean): string {
  return formatAttendanceDate(todayApiDate(), isArabic);
}


// For the attendance task: "0 من 36 شعبة". null: nothing to record today.
export function attendanceProgress(today: TodayAttendance | null): { done: number; total: number } | null {
  return today && !today.isDayOff && today.sectionsTotal > 0
    ? { done: today.sectionsComplete, total: today.sectionsTotal }
    : null;
}
