import { Component, computed, inject, input, output } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import { TranslatePipe } from '@ngx-translate/core';

import { TimetableDraft } from '../../../../core/models/timetable';
import { Language } from '../../../../core/services/language';
import { formatApiDateTime } from '../../../../shared/utils/date-time';


// The drafts of the last generation, compared by the numbers of the backend.
// The chosen one opens under the table (draft-view).
@Component({
  selector: 'app-drafts-table',
  imports: [
    MatIconModule,
    MatTooltipModule,
    TranslatePipe,
  ],
  templateUrl: './drafts-table.html',
  styleUrl: './drafts-table.css',
})
export class DraftsTable {

  private readonly language = inject(Language);

  readonly drafts = input.required<TimetableDraft[]>();

  // UTC, from the job.
  readonly generatedAt = input<string | null>(null);

  // The lessons of the whole timetable (null: not known yet).
  readonly cellCount = input<number | null>(null);

  // The inputs changed after the drafts were made.
  readonly isStale = input(false);

  readonly selectedId = input<number | null>(null);

  readonly draftSelect = output<number>();

  readonly generatedTime = computed(() => {
    const time = this.generatedAt();

    return time
      ? formatApiDateTime(time, this.language.currentDirection() === 'rtl')
      : '';
  });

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
}
