import { Component, computed, inject, input, model, output, signal } from '@angular/core';

import { A11yModule } from '@angular/cdk/a11y';
import { OverlayModule } from '@angular/cdk/overlay';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';

import { TranslatePipe } from '@ngx-translate/core';

import { TimetableDraft } from '../../../../core/models/timetable';
import { DraftCount } from '../draft-count/draft-count';


// The drafts of the last generation in one line, compared by the numbers of
// the backend, with "Generate again" and "Publish" at its end. The chosen draft opens under
// it (draft-view).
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

  readonly drafts = input.required<TimetableDraft[]>();
  readonly selectedId = input<number | null>(null);

  // The published one, when it is one of these drafts.
  readonly publishedId = input<number | null>(null);
  readonly isUnderReview = input(false);

  // Published before (another one took its place, or the current term
  // changed): these cannot be published again.
  readonly archivedIds = input<number[]>([]);

  // The inputs changed after the chosen draft was made, or another timetable
  // was published.
  readonly isStale = input(false);
  readonly isStaleByPublish = input(false);

  // A new generation is running: these drafts stay until it ends.
  readonly isRunning = input(false);

  // "Generate again" shows, and can be pressed.
  readonly showGenerate = input(false);
  readonly canGenerate = input(false);

  // "Publish draft 2" shows, and can be pressed.
  readonly showPublish = input(false);
  readonly canPublish = input(false);

  // How many drafts to ask for.
  readonly count = model.required<number>();

  readonly draftSelect = output<number>();
  readonly generate = output<void>();
  readonly publish = output<void>();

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

    return drafts.map((draft, index) => ({
      ...draft,
      number: index + 1,
      hasLowestGaps: draft.teacherGaps === lowestGaps,
      hasLowestRepeats: draft.repeatedSubjects === lowestRepeats,
    }));
  });

  readonly selectedNumber = computed(
    () => this.rows().find(row => row.timetableVersionId === this.selectedId())?.number ?? 0
  );

  confirmGenerate(): void {
    this.isMenuOpen.set(false);
    this.generate.emit();
  }
}
