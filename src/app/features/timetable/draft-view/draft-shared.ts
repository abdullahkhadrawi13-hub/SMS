import {
  PublishedLesson,
  TimetablePeriod,
  TimetableVersion,
  TimetableVersionStatus,
} from '../../../core/models/timetable';

import {
  formatTime,
  getBreakAfter,
  getShortName,
  PeriodDraft,
  toPeriodDrafts,
} from '../shared/timetable-shared';


// =========================
// Shared types and helpers of a week of lessons (a draft, or the published
// timetable)
// =========================

// The three ways to read a draft:
// - section: the week of one section
// - teacher: the week of one teacher
// - day:     every section on one day
export type DraftViewMode = 'section' | 'teacher' | 'day';


// A lesson with its section, ready for the screen (names in the language of
// the page, and its colours).
export interface DraftLesson {
  day: number;
  period: number;
  assignmentId: number;
  doubleGroup: number | null;

  // It stays in its place (a draft only).
  isLocked: boolean;

  subject: string;

  sectionId: number;
  className: string;

  // "أ"
  sectionLetter: string;

  // "الصف الأول · أ"
  sectionName: string;

  teacherId: number;
  teacherName: string;
  teacherShortName: string;

  // 1 to 9: the --subj-* colours of src/tokens.css.
  subjectColor: number;
  classColor: number;
}


// A period with its times, and the break after it (minutes, 0 = none).
export interface PeriodColumn {
  number: number;
  time: string;
  breakAfter: number;
}


// ===== Colours =====

// The number of --subj-* colours in src/tokens.css. With more subjects than
// that the colours start again: the name is always written.
const COLOR_COUNT = 9;

// The week of a teacher is coloured by class (it is often one subject only).
// Neighbouring classes are far from each other: a teacher usually has them both.
const CLASS_COLORS = [2, 1, 4, 3, 6, 7, 5, 9, 8];


// Every lesson of a draft.
export function toDraftLessons(version: TimetableVersion, isArabic: boolean): DraftLesson[] {
  return toScreenLessons(
    version.sections.flatMap(({ lessons, ...section }) =>
      lessons.map(lesson => ({
        ...lesson,
        ...section,

        // The locks are only for editing.
        isLocked: lesson.isLocked && version.status === TimetableVersionStatus.Draft,
      }))
    ),
    isArabic
  );
}

// The subjects and classes of the whole school. With them, a subject keeps
// its colour when the lessons are of one section only.
export interface ColorOrder {
  subjectIds: number[];
  classIds: number[];
}

export function toScreenLessons(
  lessons: readonly (PublishedLesson & { isLocked?: boolean })[],
  isArabic: boolean,
  order: ColorOrder = { subjectIds: [], classIds: [] }
): DraftLesson[] {

  // By their order, so a subject keeps its colour in every draft and section.
  const subjectIds = toSortedIds([...order.subjectIds, ...lessons.map(l => l.subjectId)]);
  const classIds = toSortedIds([...order.classIds, ...lessons.map(l => l.classId)]);

  return lessons.map((lesson): DraftLesson => {

    const className = isArabic ? lesson.classNameAr : lesson.classNameEn;
    const sectionLetter = isArabic ? lesson.sectionAr : lesson.sectionEn;
    const teacherName = isArabic ? lesson.teacherNameAr : lesson.teacherNameEn;

    return {
      day: lesson.dayOfWeek,
      period: lesson.periodNumber,
      assignmentId: lesson.teacherAssignmentId,
      doubleGroup: lesson.doubleGroup,
      isLocked: lesson.isLocked ?? false,

      subject: isArabic ? lesson.subjectAr : lesson.subjectEn,

      sectionId: lesson.sectionId,
      className,
      sectionLetter,
      sectionName: getSectionName(className, sectionLetter),

      teacherId: lesson.teacherId,
      teacherName,
      teacherShortName: getShortName(teacherName),

      subjectColor: subjectIds.indexOf(lesson.subjectId) % COLOR_COUNT + 1,
      classColor: CLASS_COLORS[classIds.indexOf(lesson.classId) % COLOR_COUNT],
    };
  });
}

// Spaces that do not break: the letter is never alone on a line.
export function getSectionName(className: string, sectionLetter: string): string {
  return `${className}\u00a0·\u00a0${sectionLetter}`;
}

// Each one once, from the lowest.
export function toSortedIds(ids: number[]): number[] {
  return [...new Set(ids)].sort((a, b) => a - b);
}


// The periods up to the last one that these lessons use.
export function toPeriodColumns(
  schoolPeriods: readonly TimetablePeriod[],
  lessons: readonly DraftLesson[]
): PeriodColumn[] {

  const periods: PeriodDraft[] = toPeriodDrafts(schoolPeriods);
  const last = Math.max(0, ...lessons.map(l => l.period));

  return periods.slice(0, last).map((period, index) => ({
    number: index + 1,
    time: `${formatTime(period.start)} – ${formatTime(period.end)}`,
    breakAfter: index + 1 < last ? getBreakAfter(periods, index) : 0,
  }));
}


// The two halves of a double lesson.
export function isSameDouble(a: DraftLesson | null, b: DraftLesson | null): boolean {
  return a !== null
    && b !== null
    && a.doubleGroup !== null
    && a.doubleGroup === b.doubleGroup
    && a.assignmentId === b.assignmentId;
}


// ===== Empty cells =====

// Why a cell has no lesson (TIMETABLE.DRAFT_VIEW.EMPTY.<reason>).
// null: nothing to say. "Day ended" is written once, after the last lesson.
export type EmptyReason = 'DAY_ENDED' | 'DAY_OFF' | 'GAP';

export function getEmptyReason(
  dayLessons: readonly DraftLesson[],
  period: number,
  mode: DraftViewMode
): EmptyReason | null {

  const periods = dayLessons.map(l => l.period);
  const first = Math.min(...periods);
  const last = Math.max(0, ...periods);

  // A section has lessons from period 1 to the end of its day.
  if (mode === 'section') {
    return period !== last + 1 ? null : last === 0 ? 'DAY_OFF' : 'DAY_ENDED';
  }

  // A teacher can be free before, between or after the lessons:
  // only between is a gap.
  return period > first && period < last ? 'GAP' : null;
}

// The free periods between a teacher's lessons, over the week
// (all the teachers together are the backend's teacherGaps).
export function countGaps(lessons: readonly DraftLesson[]): number {

  const days = new Map<number, number[]>();

  for (const { day, period } of lessons) {
    days.set(day, [...days.get(day) ?? [], period]);
  }

  return [...days.values()].reduce(
    (sum, periods) => sum + Math.max(...periods) - Math.min(...periods) + 1 - new Set(periods).size,
    0
  );
}
