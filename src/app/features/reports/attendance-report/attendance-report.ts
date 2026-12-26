import { AttendanceReport, AttendanceReportStudent } from '../../../core/models/attendance';
import { NumbersStripItem } from '../../../shared/components/numbers-strip/numbers-strip';
import { addDays, getWeekday } from '../../../shared/utils/school-days';
import { formatNumber } from '../../subjects/shared/subjects-shared';

// The models of the API are in core/models/attendance.ts (AttendanceReport).
// This file keeps only what the report's screens use.
// Dates are text in the API format "YYYY-MM-DD", so they compare as text.


// ===== The range =====

export interface ReportRange {
  from: string;
  to: string;
}

export type QuickRangeName = 'week' | 'month' | 'term';

export interface QuickRange extends ReportRange {
  name: QuickRangeName;
}


// This week (from Sunday), this month and the whole term, up to today.
// The API takes a range inside one term, so the days outside the current
// term are cut off. No current term: no "whole term".
export function getQuickRanges(today: string, term: ReportRange | null): QuickRange[] {

  const inTerm = (range: ReportRange): ReportRange => {

    if (!term) {
      return range;
    }

    const from = range.from < term.from ? term.from : range.from;
    const to = range.to > term.to ? term.to : range.to;

    // The week or the month is wholly outside the term: left as it is
    // (the API then says that it is not inside a term).
    return from <= to ? { from, to } : range;
  };

  const ranges: QuickRange[] = [
    { name: 'week', ...inTerm({ from: addDays(today, -getWeekday(today)), to: today }) },
    { name: 'month', ...inTerm({ from: `${today.slice(0, 8)}01`, to: today }) },
  ];

  if (term && term.from <= today) {
    ranges.push({ name: 'term', ...inTerm({ from: term.from, to: today }) });
  }

  return ranges;
}


// ===== Texts =====

// "2026-12-26" → "26/12/2026"
export function formatReportDate(date: string | null): string {
  return date ? date.slice(0, 10).split('-').reverse().join('/') : '';
}

// 91.19 → "91.19%", null → "—"
export function formatRate(rate: number | null): string {
  return rate === null ? '—' : `${formatNumber(rate)}%`;
}

export function reportName(item: { nameAr: string; nameEn: string }, isArabic: boolean): string {
  return isArabic ? item.nameAr || item.nameEn : item.nameEn || item.nameAr;
}

export function reportSection(
  item: { sectionAr: string | null; sectionEn: string | null },
  isArabic: boolean
): string {
  return (isArabic ? item.sectionAr || item.sectionEn : item.sectionEn || item.sectionAr) ?? '';
}


// ===== Numbers =====

export function countAbsentStudents(students: AttendanceReportStudent[]): number {
  return students.filter(student => student.absentCount > 0).length;
}

// Nobody recorded the attendance of this class in the range.
export function hasNoRecords(report: AttendanceReport): boolean {
  return report.summary.presentCount + report.summary.absentCount === 0;
}

export function reportNumbers(report: AttendanceReport): NumbersStripItem[] {

  const { attendanceRate, absentCount, studentCount } = report.summary;

  return [
    {
      labelKey: 'ATTENDANCE_REPORT.NUMBERS.RATE',
      value: attendanceRate ?? 0,
      valueText: formatRate(attendanceRate),
      isEmpty: attendanceRate === null,
      lead: true,
      captionKey: 'ATTENDANCE_REPORT.NUMBERS.RATE_CAPTION',
    },
    {
      labelKey: 'ATTENDANCE_REPORT.NUMBERS.SCHOOL_DAYS',
      value: report.schoolDays,
      captionKey: 'ATTENDANCE_REPORT.NUMBERS.SCHOOL_DAYS_CAPTION',
    },
    {
      labelKey: 'ATTENDANCE_REPORT.NUMBERS.ABSENT_STUDENTS',
      value: countAbsentStudents(report.students),
      captionKey: 'ATTENDANCE_REPORT.NUMBERS.ABSENT_STUDENTS_CAPTION',
      captionParams: { count: studentCount },
    },
    {
      labelKey: 'ATTENDANCE_REPORT.NUMBERS.ABSENT_DAYS',
      value: absentCount,
      isBad: absentCount > 0,
      captionKey: 'ATTENDANCE_REPORT.NUMBERS.ABSENT_DAYS_CAPTION',
    },
  ];
}
