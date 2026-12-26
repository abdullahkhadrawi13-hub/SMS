import { StudentStatus } from '../../../core/models/student';
import {
  StudentGradesSubject,
  StudentGradesTerm,
} from '../../../core/models/student-grades-report';
import {
  getStatusMessageIcon,
  StatusMessage,
} from '../../../shared/utils/student-status-icons';

// Shared helpers of one student's grades (read only).
// Used by three screens:
//   - the "Grades" tab of the student details (staff: Admin, AssistantPrincipal)
//   - the student's Grades page («علاماتي»)
//   - the parent's Grades page («علامات أبنائي»)
// The models sent by the API are in core/models/student-grades-report.ts.


// Who is looking at the grades:
//   staff:  every term, the history button on each saved mark,
//           the "grades are closed" chip, and the messages for the staff.
//   portal: the student or the parent. Current term only, no history.
export type StudentGradesViewer = 'staff' | 'portal';


// The state of a subject's total in the term. Never "passed" or "failed":
// passing a subject is decided for the whole year (the rollover).
//   ok          a total at or above the passing mark: no badge
//   below       a total under the passing mark: red
//   incomplete  a mark is still missing
export type SubjectResult = 'ok' | 'below' | 'incomplete';

export function getSubjectResult(subject: StudentGradesSubject): SubjectResult {

  if (subject.isPassed === true) {
    return 'ok';
  }

  if (subject.isPassed === false) {
    return 'below';
  }

  return 'incomplete';
}

// The badge text (the same keys as the grade sheet). 'ok' has no badge.
export const RESULT_KEYS: Record<Exclude<SubjectResult, 'ok'>, string> = {
  below: 'GRADES.SHEET.RESULT.BELOW',
  incomplete: 'GRADES.SHEET.RESULT.INCOMPLETE',
};


// The counters above the cards. Counted from the backend's isPassed:
// the frontend never compares with the passing mark itself.
export interface StudentGradesCounts {
  subjects: number;
  complete: number;   // with a total
  below: number;
}

export function countSubjects(subjects: StudentGradesSubject[]): StudentGradesCounts {

  const counts: StudentGradesCounts = {
    subjects: subjects.length,
    complete: 0,
    below: 0,
  };

  for (const subject of subjects) {
    const result = getSubjectResult(subject);

    if (result !== 'incomplete') {
      counts.complete++;
    }

    if (result === 'below') {
      counts.below++;
    }
  }

  return counts;
}


// true = the student's record in that term is active: the subjects are shown.
// Otherwise the backend sends no subjects, and a message is shown instead.
export function isActiveRecord(term: StudentGradesTerm): boolean {
  return term.studentStatus === StudentStatus.Active;
}


// "First term, 2026/2027" (STUDENT_GRADES.TERM_LABEL).
// The year is added because every year has a term with the same name.
export function getTermLabelParams(
  term: StudentGradesTerm,
  isArabic: boolean
): { term: string; year: string } {

  return {
    term: isArabic ? term.termNameAr : term.termNameEn,
    year: term.yearName,
  };
}


// "Grade 1, section B" (STUDENT_GRADES.CLASS_SECTION).
export function getClassSectionParams(
  item: Pick<StudentGradesTerm, 'classNameAr' | 'classNameEn' | 'sectionAr' | 'sectionEn'>,
  isArabic: boolean
): { class: string; section: string } {

  return {
    class: isArabic
      ? item.classNameAr || item.classNameEn
      : item.classNameEn || item.classNameAr,
    section: isArabic
      ? item.sectionAr || item.sectionEn
      : item.sectionEn || item.sectionAr,
  };
}


// A record that is not active: the icon and the message.
// The staff gets one message per status (with "the marks are kept").
// The student and the parent get one general message.
// The icons are shared with the attendance pages (student-status-icons.ts).

const STAFF_STATUS_KEYS: Record<StudentStatus, string> = {
  [StudentStatus.Active]: '',
  [StudentStatus.Inactive]: 'STUDENT_GRADES.STATUS.STAFF_INACTIVE',
  [StudentStatus.Graduated]: 'STUDENT_GRADES.STATUS.STAFF_GRADUATED',
  [StudentStatus.Transferred]: 'STUDENT_GRADES.STATUS.STAFF_TRANSFERRED',
};

export function getRecordStatusMessage(
  status: StudentStatus,
  viewer: StudentGradesViewer
): StatusMessage {

  return {
    icon: viewer === 'staff' ? getStatusMessageIcon(status) : 'person_off',
    key: viewer === 'staff'
      ? STAFF_STATUS_KEYS[status]
      : 'STUDENT_GRADES.STATUS.PORTAL',
  };
}


// The parent's page: a child whose status (in the Students table, from
// GET /api/parents/me) is not Active. No grades request is sent for them:
// they have no record in the current term.
const CHILD_STATUS_KEYS: Record<StudentStatus, string> = {
  [StudentStatus.Active]: '',
  [StudentStatus.Inactive]: 'STUDENT_GRADES.CHILDREN.INACTIVE',
  [StudentStatus.Graduated]: 'STUDENT_GRADES.CHILDREN.GRADUATED',
  [StudentStatus.Transferred]: 'STUDENT_GRADES.CHILDREN.TRANSFERRED',
};

export function getChildStatusMessage(status: StudentStatus): StatusMessage {
  return {
    icon: getStatusMessageIcon(status),
    key: CHILD_STATUS_KEYS[status],
  };
}
