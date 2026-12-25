import { Component, computed, input, output } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { pluralKey } from '../../../../shared/utils/plural';

import { DraftLesson, PeriodColumn } from '../draft-shared';


// Every section on one day. No colours here (the whole school would be too
// many of them): pressing a lesson marks the lessons of its teacher.
//
// It stands alone: to remove this view, delete this folder, the "day" mode
// in draft-view and its button in draft-picker.
@Component({
  selector: 'app-draft-whole-day',
  imports: [TranslatePipe],
  templateUrl: './draft-whole-day.html',
  styleUrl: './draft-whole-day.css',
})
export class DraftWholeDay {

  // Of the whole school and week, in the order of the backend
  // (class, then section).
  readonly lessons = input.required<DraftLesson[]>();
  readonly columns = input.required<PeriodColumn[]>();
  readonly day = input.required<number>();

  // The teacher whose lessons are marked (null: none).
  readonly markedId = input<number | null>(null);

  readonly lessonSelect = output<DraftLesson>();

  readonly rows = computed(() => {

    const sections = [...new Map(this.lessons().map(l => [l.sectionId, l])).values()];

    return sections.map((section, index) => {

      const isNewClass = sections[index - 1]?.className !== section.className;

      return {
        sectionId: section.sectionId,
        letter: section.sectionLetter,
        name: section.sectionName,
        className: section.className,

        // The name of the class is one cell beside its sections.
        classRows: isNewClass
          ? sections.filter(s => s.className === section.className).length
          : 0,

        cells: this.columns().map(column => ({
          ...column,
          lesson: this.lessons().find(l =>
            l.sectionId === section.sectionId
            && l.day === this.day()
            && l.period === column.number
          ) ?? null,
        })),
      };
    });
  });

  readonly pluralKey = pluralKey;
}
