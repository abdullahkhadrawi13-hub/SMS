import { Component, computed, inject, input, output } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { TimetableProblem } from '../../../../core/models/timetable';
import { Language } from '../../../../core/services/language';
import { pluralKey } from '../../../../shared/utils/plural';

import { ProblemGuide } from '../problem-guide';
import { getProblemPlace, ProblemPlace, TimetableTab } from '../timetable-shared';


type InputTab = Exclude<TimetableTab, 'published' | 'generate'>;

const INPUT_TABS: InputTab[] = ['periods', 'days', 'subjects'];

const TAB_NAMES: Record<InputTab, string> = {
  periods: 'TIMETABLE.TABS.PERIODS',
  days: 'TIMETABLE.TABS.DAYS',
  subjects: 'TIMETABLE.TABS.SUBJECTS',
};


// The line above an input tab while the problems are being fixed:
//   - the open problem and its place in the list ("Problem 1 of 3")
//   - after a save that fixed it: how many are left here
//   - no problems left here: the next tab that has some, or generating
@Component({
  selector: 'app-problem-strip',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './problem-strip.html',
  styleUrl: './problem-strip.css',
  host: { '[class.is-done]': 'problems().length === 0' },
})
export class ProblemStrip {

  private readonly guide = inject(ProblemGuide);
  private readonly language = inject(Language);

  readonly tab = input.required<InputTab>();

  readonly openProblem = output<TimetableProblem>();
  readonly openGenerate = output<void>();

  readonly problems = computed(() => this.guide.at(this.tab()));

  // The place of the open problem in this tab (-1: fixed, or in another tab).
  readonly index = computed(() => {
    const current = this.guide.current();

    return current ? this.problems().indexOf(current) : -1;
  });

  // The open one, or the next one to open.
  readonly problem = computed(() => this.problems()[Math.max(0, this.index())] ?? null);

  // What the button opens (null: this is the only one, and it is open).
  readonly nextProblem = computed(() => {

    const problems = this.problems();

    if (this.index() === -1) {
      return problems[0] ?? null;
    }

    return problems.length > 1 ? problems[(this.index() + 1) % problems.length] : null;
  });

  // Nothing left here: the first tab that still has problems.
  readonly nextTab = computed(() => {

    const tab = INPUT_TABS.find(t => t !== this.tab() && this.guide.at(t).length > 0);

    return tab
      ? { name: TAB_NAMES[tab], problems: this.guide.at(tab) }
      : null;
  });

  // The rest: fixed in other sections (assignments, teachers).
  readonly outsideCount = computed(() =>
    this.guide.errors().filter(problem => {
      const place: ProblemPlace | null = getProblemPlace(problem);

      return !INPUT_TABS.includes(place as InputTab);
    }).length
  );

  readonly pluralKey = pluralKey;

  getMessage(problem: TimetableProblem): string {
    return this.language.currentDirection() === 'rtl' ? problem.messageAr : problem.messageEn;
  }
}
