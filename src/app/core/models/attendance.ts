import { ParentRelationship } from './parent';

// =====================================================
// Attendance models (SMS API Reference - section 11)
// =====================================================

// AttendanceStatus is sent and received as a number, not text:
// 0 = Present, 1 = Absent.
export type AttendanceStatus = 0 | 1;

export const ATTENDANCE_PRESENT: AttendanceStatus = 0;
export const ATTENDANCE_ABSENT: AttendanceStatus = 1;


// GET /api/attendance/my-access
// Tells whether the current user can record attendance, and for which dates:
//   Admin / AssistantPrincipal  -> canRecord: true,  todayOnly: false
//   The attendance officer      -> canRecord: true,  todayOnly: true
//   Any other teacher           -> canRecord: false, todayOnly: false
export interface AttendanceAccess {
  canRecord: boolean;
  todayOnly: boolean;
}


// One student row inside the attendance sheet.
// attendanceId = null means the student is not recorded yet.
export interface AttendanceSheetStudent {
  studentId: number;
  studentNumber: string;
  studentNameAr: string;
  studentNameEn: string;
  attendanceId: number | null;
  status: AttendanceStatus | null;
}


// The day of the sheet, the daily summary and the absentees list (PR #58):
//   a holiday             isDayOff true, with its names
//   a weekly day off      isDayOff true, both names null
//   a school day          isDayOff false, both names null
// Nothing new can be recorded on a day off (400 for everyone). What is
// already recorded can still be corrected.
export interface AttendanceDay {
  date: string;
  isDayOff: boolean;
  dayOffNameAr: string | null;
  dayOffNameEn: string | null;
}


// GET /api/attendance/sheet
export interface AttendanceSheet extends AttendanceDay {
  academicTermId: number;
  classId: number;
  sectionId: number;
  students: AttendanceSheetStudent[];
}


// POST /api/attendance
export interface AttendanceEntry {
  studentId: number;
  status: AttendanceStatus;
}

export interface RecordAttendanceRequest {
  date: string;
  entries: AttendanceEntry[];
}


// PUT /api/attendance/{attendanceId}
export interface UpdateAttendanceRequest {
  status: AttendanceStatus;
}


// One saved attendance record (AttendanceDto in the backend).
// Returned by:
//   POST /api/attendance                        (the records just created)
//   GET  /api/attendance/by-student/{studentId} (one student's history)
//   GET  /api/attendance/by-date/{date}         (every student on one day)
export interface AttendanceRecord {
  attendanceId: number;
  studentId: number;
  studentNumber: string;
  studentFirstNameAr: string;
  studentFirstNameEn: string;
  academicTermId: number;

  // Date only: "YYYY-MM-DD".
  date: string;

  status: AttendanceStatus;

  // Audit info. The two time fields are UTC without a trailing "Z":
  // always read them with fromApiDateTime().
  recordedByUserId: number;
  recordedAt: string;
  editedByUserId: number | null;
  editedAt: string | null;
}


// GET /api/attendance/daily-summary
export interface AttendanceSummarySection {
  classId: number;
  classNameAr: string;
  classNameEn: string;
  sectionId: number;
  sectionAr: string;
  sectionEn: string;
  studentCount: number;
  recordedCount: number;
  absentCount: number;
  isComplete: boolean;
}

export interface AttendanceDailySummary extends AttendanceDay {
  academicTermId: number;
  totalSections: number;
  completedSections: number;
  totalAbsent: number;
  sections: AttendanceSummarySection[];
}

// What the record tab needs from the day: which sections are recorded.
// Admin / AssistantPrincipal: the daily summary itself.
// The attendance officer: made from GET /api/dashboard/teacher/me
// (toDaySections in features/attendance/shared/attendance-shared.ts).
export type AttendanceDaySections = Omit<AttendanceDailySummary, 'academicTermId'>;


// GET /api/attendance/absentees?date=YYYY-MM-DD
// (Admin, AssistantPrincipal: any day up to today;
//  the attendance officer: today only)
// The students marked absent on one day, with their parents' phone numbers,
// so the school can call home.
// Students are sorted by class, then section, then name.
export interface AttendanceAbsentees extends AttendanceDay {
  academicTermId: number;
  totalAbsent: number;
  students: AbsentStudent[];
}

// One absent student.
export interface AbsentStudent {
  attendanceId: number;
  studentId: number;
  studentNumber: string;

  firstNameAr: string;
  fatherNameAr: string;
  grandFatherNameAr: string;
  familyNameAr: string;

  firstNameEn: string;
  fatherNameEn: string;
  grandFatherNameEn: string;
  familyNameEn: string;

  classId: number;
  classNameAr: string;
  classNameEn: string;

  sectionId: number;
  sectionAr: string;
  sectionEn: string;

  // The student's own phone number.
  studentPhoneNumber: string;

  // [] when no parent is linked to the student yet.
  // Sorted by father, mother, guardian.
  parents: AbsentStudentParent[];
}

// One parent of an absent student.
// isActive: false means the parent cannot log in,
// but the phone number still works.
export interface AbsentStudentParent {
  parentId: number;
  studentId: number;

  firstNameAr: string;
  familyNameAr: string;
  firstNameEn: string;
  familyNameEn: string;

  relationship: ParentRelationship;
  phoneNumber: string;
  isActive: boolean;
}


// =====================================================
// One student's attendance per term (PR #48)
// =====================================================

// GET /api/attendance/summary/by-student/{studentId}   (Admin, AssistantPrincipal, Parent)
// GET /api/attendance/summary/me                       (Student)
//
// Only recorded days count: totalRecorded = presentCount + absentCount.
// A term with no records is NOT in "terms" (so the current term can be
// missing at the start of a term). terms: [] is not an error.
export interface AttendanceTermSummary {
  academicTermId: number;
  termNameAr: string;
  termNameEn: string;
  yearName: string;
  isCurrent: boolean;
  presentCount: number;
  absentCount: number;
  totalRecorded: number;
}

export interface StudentAttendanceSummary {
  studentId: number;

  // Newest term first.
  terms: AttendanceTermSummary[];
}


// GET /api/attendance/report?from=&to=&classId=&sectionId=
// (Admin, AssistantPrincipal)
// The attendance of a class, or one section, in a range of dates inside one
// term. Only recorded days count: a day nobody recorded is neither present
// nor absent.
export interface AttendanceReportQuery {
  from: string;          // "YYYY-MM-DD"
  to: string;            // today at the latest
  classId: number;
  sectionId?: number;    // not sent: every section of the class
}

// attendanceRate: a percentage (66.67), null when nothing is recorded.
export interface AttendanceReportCounts {
  presentCount: number;
  absentCount: number;
  attendanceRate: number | null;
}

export interface AttendanceReportSection extends AttendanceReportCounts {
  sectionId: number;
  sectionAr: string;
  sectionEn: string;
  studentCount: number;
}

export interface AttendanceReportStudent extends AttendanceReportCounts {
  studentId: number;
  studentNumber: string;
  nameAr: string;
  nameEn: string;
  sectionId: number;
  sectionAr: string;
  sectionEn: string;
  lastAbsentDate: string | null;
}

export interface AttendanceReport {
  from: string;
  to: string;
  academicTermId: number;
  classId: number;
  classNameAr: string;
  classNameEn: string;

  // null when the report is for every section.
  sectionId: number | null;
  sectionAr: string | null;
  sectionEn: string | null;

  // The days of the range that are not a day off.
  schoolDays: number;

  summary: AttendanceReportCounts & { studentCount: number };
  sections: AttendanceReportSection[];
  students: AttendanceReportStudent[];   // the most absences first
}
