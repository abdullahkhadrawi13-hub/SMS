import { StudentStatus } from './student';

// The student and parent home page (SMS API Reference, section 15):
//   GET /api/dashboard/student/me  (Student) → StudentDashboardCard
//   GET /api/dashboard/parent/me   (Parent)  → ParentDashboardResponse

// The current term ("الفصل الأول · 2026/2027").
export interface DashboardCurrentTerm {
  academicTermId: number;
  termNameAr: string;
  termNameEn: string;
  yearName: string;
}

// The current term's attendance, recorded days only
// (totalRecorded = presentCount + absentCount).
export interface DashboardAttendance {
  presentCount: number;
  absentCount: number;
  totalRecorded: number;
  lastAbsenceDate: string | null;   // date only: "2026-11-12"
}

// One of the newest 5 saved marks of the current term (newest first).
export interface DashboardLatestMark {
  subjectAr: string;
  subjectEn: string;
  assessmentNameAr: string;
  assessmentNameEn: string;
  mark: number;
  maxMark: number;
  savedAt: string;    // UTC without "Z": read with fromApiDateTime
  isEdited: boolean;
}

// One student's card (the student's own, or one child of a parent).
export interface StudentDashboardCard {
  studentId: number;
  studentNumber: string;
  studentNameAr: string;    // first + father + family name
  studentNameEn: string;
  classNameAr: string;
  classNameEn: string;
  sectionAr: string;
  sectionEn: string;
  studentStatus: StudentStatus;

  // null (with attendance null and latestMarks []) = no current term.
  currentTerm: DashboardCurrentTerm | null;
  attendance: DashboardAttendance | null;
  latestMarks: DashboardLatestMark[];
}

export interface ParentDashboardResponse {
  children: StudentDashboardCard[];   // active children first
}


// ===================================================================
// The staff home pages (SMS API Reference, section 15):
//   GET /api/dashboard/school      (Admin, AssistantPrincipal) → SchoolDashboardResponse
//   GET /api/dashboard/teacher/me  (Teacher)                   → TeacherDashboardResponse
// ===================================================================

// A name in both languages (class, section, term, person).
export interface LocalizedName {
  nameAr: string;
  nameEn: string;
}


// ===== Today's attendance (card "حضور اليوم") =====

// How far a section got with today's attendance sheet.
//   complete    every student has a status
//   partial     some students have a status
//   notStarted  nobody has a status yet
export type SectionAttendanceState = 'complete' | 'partial' | 'notStarted';

// One square in the sections map.
export interface DashboardMapSection extends LocalizedName {
  sectionId: number;
  state: SectionAttendanceState;
  studentCount: number;   // students in the section
  recordedCount: number;  // students with a status today
  absentCount: number;    // students marked absent today
}

// One line in the sections map: a class and its sections.
export interface DashboardMapClass extends LocalizedName {
  classId: number;
  sections: DashboardMapSection[];
}

// The same numbers as GET /api/attendance/daily-summary for today:
// a section with no students is left out.
export interface TodayAttendance {
  // The time the numbers were read (UTC, read with fromApiDateTime
  // from shared/utils/date-time.ts).
  updatedAt: string;

  // A weekly day off (no names) or a holiday (with its names).
  isDayOff: boolean;
  dayOffNameAr: string | null;
  dayOffNameEn: string | null;

  sectionsTotal: number;
  sectionsComplete: number;
  sectionsPartial: number;
  sectionsNotStarted: number;

  recordedCount: number;  // students with a status today
  presentCount: number;
  absentCount: number;

  classes: DashboardMapClass[];
}


// ===== The numbers strip (spec: الأرقام المجمّعة) =====

export interface DashboardStats {
  activeStudents: number;
  activeSections: number;
  activeTeachers: number;
  linkedParents: number;    // parents linked to at least one student
  activeClasses: number;

  // The first and last class by level ("الأول إلى العاشر").
  firstClass: LocalizedName | null;
  lastClass: LocalizedName | null;
}


// ===== Needs your attention (card "يحتاج انتباهك") =====

// A section named by its class: "الثامن ج" / "Grade 8 C".
export interface DashboardSectionRef {
  classNameAr: string;
  classNameEn: string;
  sectionNameAr: string;
  sectionNameEn: string;
}

export interface DashboardPartialSection extends DashboardSectionRef {
  recordedCount: number;
  studentCount: number;
}

// On a day off the two lists of sections are empty.
export interface DashboardAttention {
  notStartedSections: DashboardSectionRef[];
  partialSections: DashboardPartialSection[];

  // Subject plans of the current term whose weights are under 100%
  // (isComplete = false), so teachers cannot enter marks yet.
  incompletePlansCount: number;

  // null: nobody is set.
  attendanceOfficer: LocalizedName | null;
}


// ===== The current term (card "الفصل الحالي") =====

export interface DashboardTerm extends LocalizedName {
  yearName: string;          // "2026/2027"
  startDate: string;         // date only: "2026-09-01"
  endDate: string;           // date only: "2027-01-14"
  areGradesClosed: boolean;
}


// ===== GET /api/dashboard/school (Admin, AssistantPrincipal) =====

export interface SchoolDashboardResponse {
  today: TodayAttendance | null;   // null: no term covers today
  stats: DashboardStats;
  attention: DashboardAttention;
  term: DashboardTerm | null;      // null: no current term
}


// ===== GET /api/dashboard/teacher/me (Teacher) =====

// One section and subject the teacher teaches this term
// (an active assignment, card "علاماتي هذا الفصل").
export interface TeacherGradesRow {
  teacherAssignmentId: number;

  classNameAr: string;
  classNameEn: string;
  sectionNameAr: string;
  sectionNameEn: string;
  subjectNameAr: string;
  subjectNameEn: string;

  // false: the subject plan is under 100%, so no marks can be entered yet.
  isPlanComplete: boolean;

  studentCount: number;
  completeCount: number;  // students with every mark of the plan entered
  assessmentCount: number;
}

export interface TeacherDashboardResponse {
  rows: TeacherGradesRow[];        // [] when there is no current term
  classCount: number;              // the different classes in rows
  term: DashboardTerm | null;      // null: no current term

  // Only the attendance officer gets it.
  // null: not the officer, or no term covers today.
  today: TodayAttendance | null;
}
