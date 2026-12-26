// The timetable inputs of one academic term (API Reference, section 16).
// Read by the Admin and the AssistantPrincipal, saved by the Admin.
//
// Days are 0 (Sunday) to 6 (Saturday), like JavaScript Date.getDay().
// Times are "HH:mm:ss" ("08:00:00"); a browser time field gives "08:00".


// One period of the school day: the same for every class and every day.
// Breaks are not stored: a break is the gap between two periods.
export interface TimetablePeriod {
  periodNumber: number;
  startTime: string;
  endTime: string;
}


// One day of a class: it has lessons from period 1 to lastPeriod.
// A day without lessons is not in the list.
export interface TimetableDay {
  dayOfWeek: number;
  lastPeriod: number;
}


export interface TimetableSection {
  sectionId: number;
  sectionAr: string;
  sectionEn: string;
}


// The weekly periods of one subject in one section.
// Nothing saved yet: weeklyPeriods and doubleLessons are 0.
// The teacher fields are null when the section has no active assignment.
export interface TimetableSubjectSection {
  sectionId: number;
  weeklyPeriods: number;

  // How many times a week two periods come back to back.
  // Each one counts as 2 of weeklyPeriods.
  doubleLessons: number;

  teacherAssignmentId: number | null;
  teacherId: number | null;
  teacherNameAr: string | null;
  teacherNameEn: string | null;
  isTeacherActive: boolean | null;
}


export interface TimetableSubject {
  subjectPlanId: number;
  subjectId: number;
  subjectAr: string;
  subjectEn: string;
  sections: TimetableSubjectSection[];
}


// An active class with its days, its active sections and its subject plans.
export interface TimetableClass {
  classId: number;
  classNameAr: string;
  classNameEn: string;
  days: TimetableDay[];
  sections: TimetableSection[];
  subjects: TimetableSubject[];
}


// GET /api/timetable/inputs?academicTermId=
export interface TimetableInputs {
  academicTermId: number;

  // The school's weekly days off (Settings → School information).
  weeklyDaysOff: number[];

  periods: TimetablePeriod[];
  classes: TimetableClass[];
}


// PUT /api/timetable/inputs/periods
// The full list every time: a period that is not sent is removed.
export interface SaveTimetablePeriodsRequest {
  academicTermId: number;
  periods: TimetablePeriod[];
}


// PUT /api/timetable/inputs/class-days
// All the classes of the term together: a day (or a class) that is
// not sent is removed from the timetable.
export interface TimetableClassDay extends TimetableDay {
  classId: number;
}

export interface SaveTimetableClassDaysRequest {
  academicTermId: number;
  days: TimetableClassDay[];
}


// PUT /api/timetable/inputs/requirements
// One class, all its sections together. A subject with no periods is not
// sent (the API refuses 0): what is not sent is removed.
export interface TimetableRequirement {
  subjectPlanId: number;
  sectionId: number;
  weeklyPeriods: number;
  doubleLessons: number;
}

export interface SaveTimetableRequirementsRequest {
  academicTermId: number;
  classId: number;
  requirements: TimetableRequirement[];
}


// =========================
// Readiness
// =========================

export type TimetableProblemCode =
  | 'NoPeriods'
  | 'NoClasses'
  | 'ClassDayOnDayOff'
  | 'LastPeriodTooHigh'
  | 'SectionBelowPeriods'
  | 'SectionAbovePeriods'
  | 'MissingAssignment'
  | 'DoubleLessonsDoNotFit'
  | 'TeacherInactive'
  | 'TeacherAbovePeriods'
  | 'SubjectWithoutPeriods'
  | 'ClassNotInTimetable';

// One thing to fix (or a warning, which does not stop the generation).
// The ids are null when they do not matter for the code.
export interface TimetableProblem {
  code: TimetableProblemCode;
  isWarning: boolean;
  messageAr: string;
  messageEn: string;
  classId: number | null;
  sectionId: number | null;
  subjectId: number | null;
  teacherId: number | null;
  dayOfWeek: number | null;
  difference: number | null;
}


// GET /api/timetable/inputs/readiness?academicTermId=
// isReady: no errors (warnings do not count).
export interface TimetableReadiness {
  isReady: boolean;

  // Changes when the saved inputs change.
  inputsFingerprint: string;

  errorCount: number;
  warningCount: number;
  problems: TimetableProblem[];
}


// =========================
// Generating drafts (Admin only)
// =========================

export enum TimetableJobStatus {
  Waiting = 1,
  Running = 2,
  Completed = 3,
  Failed = 4,
}

export enum TimetableJobResult {
  AllDrafts = 1,

  // Fewer drafts than asked for: no other different timetable, or no time.
  FewerDrafts = 2,

  NoTimetable = 3,
  TimeRanOut = 4,
  GeneratorError = 5,
  InputsChanged = 6,
  Interrupted = 7,
}


// A draft in the list of its job. Lower is better for the first two.
export interface TimetableDraft {
  timetableVersionId: number;
  createdAt: string;

  // Free periods between a teacher's lessons, over the week.
  teacherGaps: number;

  // How often a subject comes back on the same day.
  repeatedSubjects: number;

  // Cells that differ from the closest earlier draft (null for the first).
  differentCells: number | null;
}


// The time fields are UTC (read them with shared/utils/date-time.ts).
export interface TimetableJob {
  timetableJobId: number;
  academicTermId: number;
  status: TimetableJobStatus;

  // null until the job ends.
  resultCode: TimetableJobResult | null;

  messageAr: string;
  messageEn: string;
  optionsRequested: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;

  // Results 5, 6 and 7 can still have drafts that were saved before.
  versions: TimetableDraft[];
}


// POST /api/timetable/jobs
export interface CreateTimetableJobRequest {
  academicTermId: number;

  // 1 to 3 drafts.
  options: number;

  // The locked lessons of this draft stay where they are in the new ones.
  fromVersionId?: number;
}

export interface CreateTimetableJobResponse {
  // true: a generation of this term was running already, and job is that one.
  alreadyRunning: boolean;
  job: TimetableJob;
}


export enum TimetableVersionStatus {
  Draft = 1,
  Published = 2,

  // Published before: another one took its place.
  Archived = 3,
}


// GET /api/timetable/versions/{id}
export interface TimetableLesson {
  dayOfWeek: number;
  periodNumber: number;
  teacherAssignmentId: number;
  subjectId: number;
  subjectAr: string;
  subjectEn: string;
  teacherId: number;
  teacherNameAr: string;
  teacherNameEn: string;

  // The two halves of a double lesson have the same number.
  doubleGroup: number | null;

  isLocked: boolean;
}

export interface TimetableVersionSection {
  sectionId: number;
  classId: number;
  classNameAr: string;
  classNameEn: string;
  sectionAr: string;
  sectionEn: string;
  lessons: TimetableLesson[];
}

export interface TimetableVersion {
  timetableVersionId: number;
  academicTermId: number;
  timetableJobId: number | null;
  sourceVersionId: number | null;
  status: TimetableVersionStatus;

  // The inputs (or the published timetable) changed after the draft was made.
  isStale: boolean;

  createdAt: string;
  teacherGaps: number;
  repeatedSubjects: number;
  differentCells: number | null;
  periods: TimetablePeriod[];
  sections: TimetableVersionSection[];
}


// =========================
// Publishing (Admin only)
// =========================

// GET /api/timetable/versions?academicTermId= (newest first), and the answer
// of a publish. The time fields are UTC.
export interface TimetableVersionItem {
  timetableVersionId: number;
  academicTermId: number;

  // null: not generated, but copied from sourceVersionId.
  timetableJobId: number | null;
  sourceVersionId: number | null;

  status: TimetableVersionStatus;

  // Only a draft can be stale, and a stale draft cannot be published.
  isStale: boolean;

  // Only the published one: a teacher with lessons in it was deactivated,
  // so nobody sees it until a new one is published.
  isUnderReview: boolean;

  teacherGaps: number;
  repeatedSubjects: number;
  differentCells: number | null;
  createdAt: string;
  publishedAt: string | null;

  // Sent back as it came, to publish or edit the draft the admin is looking
  // at. Every change gives a new one.
  rowVersion: string;
}


// =========================
// Editing a draft (Admin only)
// =========================

// Why a copy cannot be published yet: the inputs changed after the timetable
// was published. The ids are null when they do not matter for the code.
export interface TimetableCopyProblem {
  code: string;
  messageAr: string;
  messageEn: string;
  sectionId: number | null;
  teacherId: number | null;
  dayOfWeek: number | null;
  periodNumber: number | null;
}

// POST /api/timetable/versions/{id}/clone
export interface CopyTimetableResponse {
  version: TimetableVersionItem;

  // []: the copy can be published.
  problems: TimetableCopyProblem[];
}

export interface TimetablePlace {
  dayOfWeek: number;
  periodNumber: number;
}

// PUT /api/timetable/versions/{id}/swap
// Either half of a double lesson means the whole double.
export interface SwapLessonsRequest {
  rowVersion: string;
  sectionId: number;
  first: TimetablePlace;
  second: TimetablePlace;
}

// PUT /api/timetable/versions/{id}/locks
export interface LockLessonsRequest {
  rowVersion: string;
  isLocked: boolean;
  lessons: (TimetablePlace & { sectionId: number })[];
}


// =========================
// Comparing drafts (Admin only)
// =========================

export interface TimetableTeacherGaps {
  teacherId: number;
  teacherNameAr: string;
  teacherNameEn: string;
  gaps: number;
}

// GET /api/timetable/versions/compare?ids=31,32
export interface TimetableComparison {
  timetableVersionId: number;
  teacherGaps: number;
  repeatedSubjects: number;

  // Lessons that are not where they are now (null: nothing is published).
  differentFromPublished: number | null;

  // Every teacher with a lesson in the draft, also with no gaps.
  teachers: TimetableTeacherGaps[];
}


// =========================
// The published timetable (every role)
// =========================

export enum PublishedTimetableState {
  Published = 1,
  NotAvailable = 2,
  UnderReview = 3,
}

export interface PublishedLesson extends Omit<TimetableLesson, 'isLocked'> {
  classId: number;
  classNameAr: string;
  classNameEn: string;
  sectionId: number;
  sectionAr: string;
  sectionEn: string;
}

// GET /api/timetable/published/...: the week of one section or one teacher
// in the current term. Not published: 200 too, with empty lists, and the
// message of the response says why.
export interface PublishedTimetable {
  academicTermId: number;
  state: PublishedTimetableState;
  publishedAt: string | null;
  periods: TimetablePeriod[];

  // [] with state 1: a teacher with no lessons.
  lessons: PublishedLesson[];
}
