import { Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { TimetableProblem } from '../../../../core/models/timetable';
import { Language } from '../../../../core/services/language';

import { getProblemPlace, ProblemPlace } from '../../shared/timetable-shared';


// A new school year can have dozens of problems: the rest of a group opens
// with a button.
const FIRST_COUNT = 5;

// The groups, in the order they are fixed. null: a code this version does
// not know. Warnings do not stop the generation, so they are the last group.
const PLACES: { place: ProblemPlace | null; title: string }[] = [
  { place: 'periods', title: 'TIMETABLE.TABS.PERIODS' },
  { place: 'days', title: 'TIMETABLE.TABS.DAYS' },
  { place: 'subjects', title: 'TIMETABLE.TABS.SUBJECTS' },
  { place: 'assignments', title: 'TIMETABLE.GENERATE.ASSIGNMENTS' },
  { place: 'teachers', title: 'TIMETABLE.GENERATE.TEACHERS_TITLE' },
  { place: null, title: 'TIMETABLE.GENERATE.OTHER_PROBLEMS' },
];

interface ProblemGroup {
  title: string;
  isWarning: boolean;
  count: number;
  rows: { problem: TimetableProblem; place: ProblemPlace | null; message: string }[];
}


// What the check of the inputs found, grouped by the place where it is
// fixed. The messages are the backend's; the button of each one goes to
// its place (the tab of this page is opened by the page, on the class and
// section of the problem).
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

  // One that is fixed in a tab of this page.
  readonly openProblem = output<TimetableProblem>();

  // The titles of the groups that show all their problems.
  private readonly openGroups = signal<string[]>([]);

  readonly groups = computed<ProblemGroup[]>(() => {

    const isArabic = this.language.currentDirection() === 'rtl';

    const rows = this.problems().map(problem => ({
      problem,
      place: getProblemPlace(problem),
      message: isArabic ? problem.messageAr : problem.messageEn,
    }));

    const groups = PLACES.map(({ place, title }) => ({
      title,
      isWarning: false,
      rows: rows.filter(row => !row.problem.isWarning && row.place === place),
    }));

    groups.push({
      title: 'TIMETABLE.GENERATE.WARNINGS',
      isWarning: true,
      rows: rows.filter(row => row.problem.isWarning),
    });

    return groups
      .filter(group => group.rows.length > 0)
      .map(group => ({
        ...group,
        count: group.rows.length,
        rows: this.openGroups().includes(group.title)
          ? group.rows
          : group.rows.slice(0, FIRST_COUNT),
      }));
  });

  showAll(title: string): void {
    this.openGroups.update(titles => [...titles, title]);
  }
}
