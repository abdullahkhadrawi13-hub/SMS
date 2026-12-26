import { StudentGradesTerm } from '../../core/models/student-grades-report';

// The academic history of one student: the marks certificate of one term,
// with a school year field and the terms of that year above it.
//
// Everything comes from two answers (nothing is calculated here):
//   - the grades report without a query: every term, newest first
//   - the attendance summary: the days absent in every term
//
// There is no average and no "passed" / "failed" for a year: the API does
// not send them (passing is decided in the rollover).


export interface HistoryYear {
  name: string;               // "2025/2026"
  terms: StudentGradesTerm[]; // first term first
}


// Years newest first, and inside a year the first term first.
export function toHistoryYears(terms: StudentGradesTerm[]): HistoryYear[] {

  const byYear = new Map<string, StudentGradesTerm[]>();

  for (const term of terms) {
    byYear.set(term.yearName, [term, ...(byYear.get(term.yearName) ?? [])]);
  }

  return [...byYear].map(([name, yearTerms]) => ({ name, terms: yearTerms }));
}


// The term to open in another year: the same place in the year (the second
// term stays the second), or the year's last term when it has fewer.
export function getSamePlaceTerm(from: HistoryYear, termId: number, to: HistoryYear): StudentGradesTerm {

  const place = from.terms.findIndex(term => term.academicTermId === termId);

  return to.terms[Math.min(place, to.terms.length - 1)];
}
