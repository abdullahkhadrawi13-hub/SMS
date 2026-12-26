import { DraftLesson, isSameDouble, PeriodColumn } from './draft-shared';


// =========================
// Editing a draft: two lessons of a section change places
// =========================

// What the user asked for, in the places before the change.
export interface LessonSwap {
  sectionId: number;
  first: DraftLesson;
  second: DraftLesson;

  // The last swap, sent once more: both go back.
  isUndo: boolean;
}

export interface LessonLock {
  isLocked: boolean;
  lessons: DraftLesson[];
}


// Why two lessons cannot change places (TIMETABLE.DRAFT_VIEW.SWAP.REFUSED.<code>).
//   - LOCKED:       "lesson" is locked
//   - SAME:         the same subject and teacher, so nothing changes
//   - NO_PAIR:      a double needs a double, or two single lessons in a row
//   - TEACHER_BUSY: the teacher of "lesson" is in the section of "busy" then
export type SwapRefusal =
  | { code: 'LOCKED'; lesson: DraftLesson }
  | { code: 'SAME' | 'NO_PAIR' }
  | { code: 'TEACHER_BUSY'; lesson: DraftLesson; busy: DraftLesson };


// "0-3": Sunday, period 3.
export function toPlaceKey({ day, period }: { day: number; period: number }): string {
  return `${day}-${period}`;
}

// A lesson as it is moved: alone, or with the other half of its double.
export function getWholeLesson(lesson: DraftLesson, week: readonly DraftLesson[]): DraftLesson[] {

  if (lesson.doubleGroup === null) {
    return [lesson];
  }

  return week
    .filter(l => isSameDouble(l, lesson))
    .sort((a, b) => a.period - b.period);
}

// By periods, like the count of the week: a double lesson is two.
export function countLocked(lessons: readonly DraftLesson[]): number {
  return lessons.filter(l => l.isLocked).length;
}


// The check before the request, so the lessons that cannot be chosen are pale
// and say why. The backend checks again.
//
// week:    the lessons of the section
// lessons: the lessons of the whole school (a teacher may be in another section)
export function getSwapRefusal(
  first: DraftLesson,
  second: DraftLesson,
  week: readonly DraftLesson[],
  lessons: readonly DraftLesson[],
  columns: readonly PeriodColumn[]
): SwapRefusal | null {

  let a = getWholeLesson(first, week);
  let b = getWholeLesson(second, week);

  const locked = [...b, ...a].find(l => l.isLocked);

  if (locked) {
    return { code: 'LOCKED', lesson: locked };
  }

  if (a.length === b.length) {

    if (first.assignmentId === second.assignmentId) {
      return { code: 'SAME' };
    }

  } else {

    const single = a.length === 1 ? a[0] : b[0];
    const next = week.find(l => l.day === single.day && l.period === single.period + 1);
    const hasBreak = columns.find(c => c.number === single.period)?.breakAfter !== 0;

    if (!next || next.doubleGroup !== null || hasBreak) {
      return { code: 'NO_PAIR' };
    }

    if (next.isLocked) {
      return { code: 'LOCKED', lesson: next };
    }

    if (a.length === 1) {
      a = [single, next];
    } else {
      b = [single, next];
    }
  }

  // Each one goes to the place of the one opposite to it.
  const moving = new Set([...a, ...b]);
  const moves = a.flatMap((lesson, i) => [
    { lesson, to: b[i] },
    { lesson: b[i], to: lesson },
  ]);

  for (const { lesson, to } of moves) {

    const busy = lessons.find(l =>
      l.teacherId === lesson.teacherId
      && l.day === to.day
      && l.period === to.period
      && !moving.has(l)
    );

    if (busy) {
      return { code: 'TEACHER_BUSY', lesson, busy };
    }
  }

  return null;
}
