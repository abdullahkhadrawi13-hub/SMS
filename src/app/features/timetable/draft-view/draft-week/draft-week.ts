import { Component, computed, input, output } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { pluralKey } from '../../../../shared/utils/plural';

import { DraftLessonBox } from '../draft-lesson/draft-lesson';
import {
  DraftLesson,
  DraftViewMode,
  EmptyReason,
  getEmptyReason,
  isSameDouble,
  PeriodColumn,
} from '../draft-shared';


interface WeekCell {
  period: number;
  lesson: DraftLesson | null;
  empty: EmptyReason | null;

  // Two periods back to back are one cell of 2 columns.
  colSpan: 1 | 2;

  // The break after this cell (minutes): a narrow column of its own.
  breakAfter: number;
}


// The week of one section or one teacher (computer): a row for every day,
// a column for every period.
@Component({
  selector: 'app-draft-week',
  imports: [
    TranslatePipe,
    DraftLessonBox,
  ],
  templateUrl: './draft-week.html',
  styleUrl: './draft-week.css',
})
export class DraftWeek {

  readonly lessons = input.required<DraftLesson[]>();
  readonly columns = input.required<PeriodColumn[]>();
  readonly days = input.required<number[]>();
  readonly mode = input.required<DraftViewMode>();

  // The assignment whose lessons are marked (null: none).
  readonly markedId = input<number | null>(null);

  // The teacher's, student's or parent's own page: the lessons are only read.
  readonly readOnly = input(false);

  // The row of today, and the period of now in it (null: not marked).
  readonly today = input<number | null>(null);
  readonly nowPeriod = input<number | null>(null);

  readonly lessonSelect = output<DraftLesson>();

  readonly rows = computed(() => this.days().map(day => {

    const dayLessons = this.lessons().filter(l => l.day === day);
    const cells: WeekCell[] = [];

    for (const { number: period, breakAfter } of this.columns()) {

      const lesson = dayLessons.find(l => l.period === period) ?? null;
      const last = cells.at(-1);

      // The second half of the cell before. A break has its own column, so
      // a cell cannot go over it.
      if (last && last.breakAfter === 0 && last.colSpan === 1 && isSameDouble(last.lesson, lesson)) {
        last.colSpan = 2;
        last.breakAfter = breakAfter;
        continue;
      }

      cells.push({
        period,
        lesson,
        empty: lesson ? null : getEmptyReason(dayLessons, period, this.mode()),
        colSpan: 1,
        breakAfter,
      });
    }

    return { day, cells };
  }));

  isNow(day: number, cell: WeekCell): boolean {

    const now = this.nowPeriod();

    return day === this.today()
      && now !== null
      && now >= cell.period
      && now < cell.period + cell.colSpan;
  }

  readonly pluralKey = pluralKey;
}
