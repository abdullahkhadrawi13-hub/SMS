import { computed, inject, Injectable, signal } from '@angular/core';

import { TimetableProblem } from '../../../core/models/timetable';

import { TimetableInputsStore } from './timetable-inputs-store';
import { getProblemPlace, ProblemPlace } from './timetable-shared';


// Walks the admin through the problems of the saved inputs, one after the
// other, after "Fix" was pressed on one of them:
//   - problem-strip (above an input tab) says which one is open and what is left
//   - the tabs mark the place of the open one
//
// It starts with "Fix" and not by itself: while a new term is being filled,
// everything is still missing and a list of problems would only be noise.
//
// The Timetable page provides it, like the store.
@Injectable()
export class ProblemGuide {

  private readonly store = inject(TimetableInputsStore);

  // The open one, as it was when "Fix" or "Next problem" was pressed.
  private readonly picked = signal<TimetableProblem | null>(null);

  readonly isOn = computed(() => this.picked() !== null);

  // What stops the generation (warnings do not).
  readonly errors = computed(() =>
    (this.store.readiness()?.problems ?? []).filter(problem => !problem.isWarning)
  );

  // The open one while it is still there: a save that fixes it removes it
  // from the check. (A warning can be opened too.)
  readonly current = computed(() => {

    const picked = this.picked();

    return picked && (
      this.store.readiness()?.problems.find(problem => isSameProblem(problem, picked)) ?? null
    );
  });

  at(place: ProblemPlace): TimetableProblem[] {
    return this.errors().filter(problem => getProblemPlace(problem) === place);
  }

  open(problem: TimetableProblem): void {
    this.picked.set(problem);
  }

  stop(): void {
    this.picked.set(null);
  }
}


// By the code and the ids: the message can change (2 missing → 1 missing).
function isSameProblem(a: TimetableProblem, b: TimetableProblem): boolean {
  return a.code === b.code
    && a.classId === b.classId
    && a.sectionId === b.sectionId
    && a.subjectId === b.subjectId
    && a.teacherId === b.teacherId
    && a.dayOfWeek === b.dayOfWeek;
}
