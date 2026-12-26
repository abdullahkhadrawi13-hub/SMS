import { Component, computed, input, output } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { pluralKey } from '../../../../shared/utils/plural';

import { DraftLessonBox } from '../draft-lesson/draft-lesson';
import { DraftLesson, DraftViewMode, getEmptyReason, PeriodColumn } from '../draft-shared';


// One day of a section or a teacher, period by period (phone).
@Component({
  selector: 'app-draft-day-list',
  imports: [
    TranslatePipe,
    DraftLessonBox,
  ],
  templateUrl: './draft-day-list.html',
  styleUrl: './draft-day-list.css',
})
export class DraftDayList {

  // Of the whole week.
  readonly lessons = input.required<DraftLesson[]>();
  readonly columns = input.required<PeriodColumn[]>();
  readonly day = input.required<number>();
  readonly mode = input.required<DraftViewMode>();

  // The lessons are only read (see draft-week).
  readonly readOnly = input(false);

  // The period of now, when this day is today.
  readonly nowPeriod = input<number | null>(null);

  readonly lessonSelect = output<DraftLesson>();

  readonly rows = computed(() => {

    const dayLessons = this.lessons().filter(l => l.day === this.day());

    return this.columns().map(column => {

      const lesson = dayLessons.find(l => l.period === column.number) ?? null;

      return {
        ...column,
        lesson,
        empty: lesson ? null : getEmptyReason(dayLessons, column.number, this.mode()),
      };
    });
  });

  readonly pluralKey = pluralKey;
}
