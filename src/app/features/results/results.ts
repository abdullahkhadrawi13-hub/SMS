import {
  SectionResults,
  SectionResultsStudent,
  SectionResultsSubject,
} from '../../core/models/results';
import { NumbersStripItem } from '../../shared/components/numbers-strip/numbers-strip';
import { formatNumber } from '../subjects/shared/subjects-shared';

// The models of the API are in core/models/results.ts.
// This file keeps only what the results screens use.


// How the page chooses the section:
// - teacher: one field, the sections they teach in the current term
// - staff:   Admin and AssistantPrincipal, term → class → section
export type ResultsMode = 'teacher' | 'staff';

// One choice in the teacher's field: "Grade 8 · A".
// key: "classId-sectionId".
export interface TeacherSectionOption {
  key: string;
  classId: number;
  sectionId: number;
  label: string;
}

// The students shown: all, with a subject under its passing mark,
// or with missing marks.
export type ResultsFilter = 'all' | 'below' | 'missing';

export type ResultsSort = 'name' | 'average';


// ===== The table and the phone list, ready to show =====

export interface ResultsColumn {
  subjectId: number;
  name: string;
  passingMark: string;   // '' = none
  hasTeacher: boolean;
  average: string;       // '' = nobody has a total
}

export interface ResultsCell {
  subjectId: number;
  text: string;          // '' = missing marks
  isBelow: boolean;
}

export interface ResultsRow {
  studentId: number;
  studentNumber: string;
  name: string;
  cells: ResultsCell[];  // in the order of the columns
  average: string;       // '' = not complete yet
  averageValue: number | null;

  // The names of the subjects, for the line under a name on the phone.
  below: string[];
  missing: string[];     // not the subjects without a teacher
}


const nameOf = (item: SectionResultsSubject | SectionResultsStudent, isArabic: boolean): string =>
  isArabic ? item.nameAr || item.nameEn : item.nameEn || item.nameAr;


export function buildColumns(results: SectionResults, isArabic: boolean): ResultsColumn[] {

  return results.subjects.map(subject => ({
    subjectId: subject.subjectId,
    name: nameOf(subject, isArabic),
    passingMark: formatNumber(subject.passingMark),
    hasTeacher: subject.hasTeacher,
    average: formatNumber(subject.average),
  }));
}


export function buildRows(
  results: SectionResults,
  columns: ResultsColumn[],
  isArabic: boolean
): ResultsRow[] {

  return results.students.map(student => {

    const totals = new Map(student.totals.map(item => [item.subjectId, item]));

    const cells = columns.map(column => {
      const item = totals.get(column.subjectId);

      return {
        subjectId: column.subjectId,
        text: formatNumber(item?.total),
        isBelow: item?.isBelowPassing === true,
      };
    });

    return {
      studentId: student.studentId,
      studentNumber: student.studentNumber,
      name: nameOf(student, isArabic),
      cells,
      average: formatNumber(student.termAverage),
      averageValue: student.termAverage,
      below: columns.filter((_, i) => cells[i].isBelow).map(column => column.name),
      missing: columns
        .filter((column, i) => column.hasTeacher && cells[i].text === '')
        .map(column => column.name),
    };
  });
}


export function filterRows(rows: ResultsRow[], filter: ResultsFilter): ResultsRow[] {

  switch (filter) {
    case 'below': return rows.filter(row => row.below.length > 0);
    case 'missing': return rows.filter(row => row.missing.length > 0);
    default: return rows;
  }
}


// name:    the order of the API (Arabic name).
// average: the highest first; the students without an average stay last.
export function sortRows(rows: ResultsRow[], sort: ResultsSort): ResultsRow[] {

  return sort === 'name'
    ? rows
    : [...rows].sort((a, b) => (b.averageValue ?? -1) - (a.averageValue ?? -1));
}


// The numbers above the table (Admin and AssistantPrincipal; the API sends
// a teacher no averages).
export function summaryNumbers(results: SectionResults): NumbersStripItem[] {

  const { studentCount, completeCount, sectionAverage, belowPassingCount } = results.summary;

  return [
    {
      labelKey: 'RESULTS.SUMMARY.AVERAGE',
      value: sectionAverage ?? 0,
      valueText: formatNumber(sectionAverage) || '—',
      isEmpty: sectionAverage === null,
      lead: true,
      hintKey: 'RESULTS.OUT_OF_100',
      captionKey: sectionAverage === null
        ? 'RESULTS.SUMMARY.AVERAGE_NONE'
        : 'RESULTS.SUMMARY.AVERAGE_CAPTION',
    },
    {
      labelKey: 'RESULTS.SUMMARY.STUDENTS',
      value: studentCount,
      captionKey: 'RESULTS.SUMMARY.STUDENTS_CAPTION',
    },
    {
      labelKey: 'RESULTS.SUMMARY.COMPLETE',
      value: completeCount ?? 0,
      captionKey: 'RESULTS.SUMMARY.COMPLETE_CAPTION',
      captionParams: { count: studentCount },
    },
    {
      labelKey: 'RESULTS.SUMMARY.BELOW',
      value: belowPassingCount ?? 0,
      isBad: (belowPassingCount ?? 0) > 0,
      captionKey: 'RESULTS.SUMMARY.BELOW_CAPTION',
    },
  ];
}
