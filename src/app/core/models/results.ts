// The results of one section in one term (SMS API Reference, section 10):
//   GET /api/results/section  (Admin, AssistantPrincipal, Teacher)
//
// The totals and the averages are calculated by the backend, with the same
// formula as the grade sheet. The frontend never adds marks up.
//
// There is no "passed" or "failed" in a term: passing is decided for the
// whole year (the rollover). A total under the passing mark is only shown
// in red (isBelowPassing).
//
// For a teacher: their own subjects only, every termAverage is null, and
// the summary has only studentCount.

export interface SectionResultsQuery {
  // Not sent: the current term.
  academicTermId?: number;
  classId: number;
  sectionId: number;
}

export interface SectionResultsSubject {
  subjectId: number;
  nameAr: string;
  nameEn: string;
  passingMark: number | null;

  // false = in the class's plan, but nobody teaches it in this section.
  // Then no student of the section has a termAverage.
  hasTeacher: boolean;

  // Of the students who have a total. null: nobody has one.
  average: number | null;
}

export interface SectionResultsTotal {
  subjectId: number;

  // null = a mark is missing (never counted as zero).
  total: number | null;

  // null when there is no total or no passing mark.
  isBelowPassing: boolean | null;
}

export interface SectionResultsStudent {
  studentId: number;
  studentNumber: string;
  nameAr: string;
  nameEn: string;

  // One for each subject, in the order of "subjects".
  totals: SectionResultsTotal[];

  // null while a subject has no total.
  termAverage: number | null;
}

export interface SectionResultsSummary {
  studentCount: number;
  completeCount: number | null;       // students with a termAverage
  sectionAverage: number | null;
  belowPassingCount: number | null;   // at least one subject under its mark
}

export interface SectionResults {
  academicTermId: number;
  termNameAr: string;
  termNameEn: string;
  yearName: string;

  classId: number;
  classNameAr: string;
  classNameEn: string;

  sectionId: number;
  sectionAr: string;
  sectionEn: string;

  areGradesClosed: boolean;

  subjects: SectionResultsSubject[];
  students: SectionResultsStudent[];   // sorted by Arabic name
  summary: SectionResultsSummary;
}
