import {
  DashboardPartialSection,
  SectionAttendanceState,
  TodayAttendance,
} from '../../../core/models/dashboard';


// The sections of today's map in one state, named with their class.
// The Teacher dashboard needs it for the attendance officer's notices:
// its API answer has no ready lists like "attention" on the school one.
export function sectionsInState(
  today: TodayAttendance,
  state: SectionAttendanceState
): DashboardPartialSection[] {

  return today.classes.flatMap(cls =>
    cls.sections
      .filter(section => section.state === state)
      .map(section => ({
        classNameAr: cls.nameAr,
        classNameEn: cls.nameEn,
        sectionNameAr: section.nameAr,
        sectionNameEn: section.nameEn,
        recordedCount: section.recordedCount,
        studentCount: section.studentCount,
      }))
  );
}
