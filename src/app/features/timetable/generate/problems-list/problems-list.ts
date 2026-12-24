import { Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { TimetableProblem } from '../../../../core/models/timetable';
import { Language } from '../../../../core/services/language';

import { getProblemPlace, TimetableTab } from '../../shared/timetable-shared';


// The tab (and class) where a problem is fixed.
export interface ProblemTab {
  tab: TimetableTab;
  classId: number | null;
}

// A new school year can have dozens of problems: the rest open with a button.
const FIRST_COUNT = 8;


// What the check of the inputs found, errors first. The messages are the
// backend's; the button goes to the place where the problem is fixed.
@Component({
  selector: 'app-problems-list',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './problems-list.html',
  styleUrl: './problems-list.css',
})
export class ProblemsList {

  private readonly language = inject(Language);

  readonly problems = input.required<TimetableProblem[]>();
  readonly termId = input.required<number>();

  // "View" instead of "Fix".
  readonly readOnly = input(false);

  readonly openTab = output<ProblemTab>();

  readonly showAll = signal(false);

  private readonly rows = computed(() => {

    const isArabic = this.language.currentDirection() === 'rtl';

    return this.problems()
      .map(problem => ({
        message: isArabic ? problem.messageAr : problem.messageEn,
        isWarning: problem.isWarning,
        classId: problem.classId,
        place: getProblemPlace(problem),
      }))
      .sort((a, b) => Number(a.isWarning) - Number(b.isWarning));
  });

  readonly visibleRows = computed(
    () => this.showAll() ? this.rows() : this.rows().slice(0, FIRST_COUNT)
  );

  readonly hiddenCount = computed(() => this.rows().length - this.visibleRows().length);
}
