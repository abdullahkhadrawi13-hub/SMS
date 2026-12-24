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
