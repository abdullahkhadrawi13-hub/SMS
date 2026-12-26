import { Component, computed, inject, input, model, output, signal } from '@angular/core';

import { A11yModule } from '@angular/cdk/a11y';
import { OverlayModule } from '@angular/cdk/overlay';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';

import { TranslatePipe } from '@ngx-translate/core';

import { DraftCount } from '../draft-count/draft-count';


// What a timetable in the bar is (TIMETABLE.GENERATE.DRAFTS.NAME.<kind>):
//   - PROPOSAL: a draft of the last generation ("Proposal 2")
//   - COPY:     a copy of the current timetable, to edit it
//   - CURRENT:  the published one, whatever it was before
export type DraftKind = 'PROPOSAL' | 'COPY' | 'CURRENT';

export interface DraftRow {
  timetableVersionId: number;
  kind: DraftKind;

  // Of a proposal: it stays the same when another one is deleted.
  number: number;

  teacherGaps: number;
  repeatedSubjects: number;

  // The current one, and nobody can see it now.
  isUnderReview: boolean;

  // Published before (another one took its place, or the current term
  // changed): it cannot be published again.
  isArchived: boolean;
}


// The timetables of the last generation (and the copy of the current one) in
// one line, compared by the numbers of the backend. At its end what can be
// done with the chosen one: delete, "Generate again", and "Publish" or (the
// current one) "Copy and edit". It opens under the bar (draft-view).
//
// The line under the drafts (ready, running, unsaved…) is the content:
//   <app-drafts-bar …><p>…</p></app-drafts-bar>
@Component({
  selector: 'app-drafts-bar',
  imports: [
    A11yModule,
    OverlayModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    TranslatePipe,
    DraftCount,
  ],
  templateUrl: './drafts-bar.html',
  styleUrl: './drafts-bar.css',
})
export class DraftsBar {

  readonly drafts = input.required<DraftRow[]>();
  readonly selectedId = input<number | null>(null);

  // The inputs changed after the chosen draft was made, or another timetable
  // was published.
  readonly isStale = input(false);
  readonly isStaleByPublish = input(false);

  // A new generation is running: these drafts stay until it ends.
  readonly isRunning = input(false);

  // "Generate again" shows, and can be pressed.
  readonly showGenerate = input(false);
  readonly canGenerate = input(false);

  // "Publish proposal 2" shows, and can be pressed.
  readonly showPublish = input(false);
  readonly canPublish = input(false);

  // The chosen one is a draft: it can be deleted.
  readonly showDelete = input(false);

  // The chosen one is the current timetable: "Copy and edit", or "Continue
  // editing" when there is a copy already.
  readonly showCopy = input(false);
  readonly hasCopy = input(false);

  // A change is being saved.
  readonly isSaving = input(false);

  // The locked lessons of the chosen draft.
  readonly lockedCount = input(0);

  // How many drafts to ask for.
  readonly count = model.required<number>();

  readonly draftSelect = output<number>();
  // true: the locked lessons of the chosen draft stay in their places.
  readonly generate = output<boolean>();

  readonly publish = output<void>();
  readonly delete = output<void>();
  readonly copy = output<void>();

  readonly keepLocks = signal(true);

  readonly isMenuOpen = signal(false);

  // "lowest" is marked only when the drafts are not all the same.
  readonly rows = computed(() => {

    const drafts = this.drafts();

    const lowest = (field: 'teacherGaps' | 'repeatedSubjects') => {
      const values = drafts.map(draft => draft[field]);
      const min = Math.min(...values);

      return values.some(value => value !== min) ? min : null;
    };

    const lowestGaps = lowest('teacherGaps');
    const lowestRepeats = lowest('repeatedSubjects');

    return drafts.map(draft => ({
      ...draft,
      hasLowestGaps: draft.teacherGaps === lowestGaps,
      hasLowestRepeats: draft.repeatedSubjects === lowestRepeats,
    }));
  });

  readonly selected = computed(
    () => this.rows().find(row => row.timetableVersionId === this.selectedId()) ?? null
  );

  // More than the 3 of a generation: the buttons get smaller.
  readonly isFull = computed(() => this.rows().length > 3);

  confirmGenerate(): void {
    this.isMenuOpen.set(false);
    this.generate.emit(this.lockedCount() > 0 && this.keepLocks());
  }
}
