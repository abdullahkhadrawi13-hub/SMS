import { Component, input } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { PLAN_STATUS_BADGE, PlanStatus } from '../../subjects/shared/subjects-shared';

import { GradesSheetCounts } from '../grades';


// The head of the grade sheet (the top of its card):
// subject · class · section, one line under it (term · teacher · passing
// mark, then the plan's state), and the counters on the other side.
//
// Everything is worked out by the sheet (app-grades-sheet):
// this component only shows it.
@Component({
  selector: 'app-grades-sheet-head',
  imports: [
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './grades-sheet-head.html',
  styleUrl: './grades-sheet-head.css',
})
export class GradesSheetHead {

  // "Mathematics · Grade 7 · A"
  readonly heading = input.required<string>();

  // "First Term · 2026/2027"
  readonly termName = input('');

  // Staff: the teacher of the subject.
  readonly teacherName = input('');

  // "50" (empty when the sheet has no plan).
  readonly passingMark = input('');

  // The plan's state badge (null when the sheet has no plan).
  readonly planBadge = input<(typeof PLAN_STATUS_BADGE)[PlanStatus] | null>(null);

  // From the saved results (they change after "Save sheet").
  readonly counts = input.required<GradesSheetCounts>();
}
