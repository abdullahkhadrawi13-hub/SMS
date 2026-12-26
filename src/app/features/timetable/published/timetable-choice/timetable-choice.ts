import { Component, computed, inject, input, output } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Language } from '../../../../core/services/language';
import {
  formatApiDateTimeAsDate,
  formatApiDateTimeAsDay,
  formatApiDateTimeAsTime,
} from '../../../../shared/utils/date-time';

import { PreviousTimetableItem } from '../previous-timetable/previous-timetable';


// Which timetable shows: the current one, or one that was published before.
// Shows nothing when there is only one to choose.
@Component({
  selector: 'app-timetable-choice',
  imports: [
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './timetable-choice.html',
  styleUrl: './timetable-choice.css',
})
export class TimetableChoice {

  private readonly language = inject(Language);
  private readonly translate = inject(TranslateService);

  readonly history = input.required<PreviousTimetableItem[]>();

  // null: the current one.
  readonly selectedId = input.required<number | null>();

  // The current term: "Current timetable" is the first choice.
  readonly hasCurrent = input(true);

  readonly choose = output<number | null>();

  readonly isShown = computed(
    () => this.history().length + (this.hasCurrent() ? 1 : 0) > 1
  );

  // "9 November to 26 December". Replaced on the same day: "26 December,
  // 10:15 to 11:38". The card beside the list has the years.
  getLabel({ publishedAt, until }: PreviousTimetableItem): string {

    const isArabic = this.language.currentDirection() === 'rtl';

    if (!until) {
      return this.translate.instant('TIMETABLE.HISTORY.PUBLISHED_ON', {
        from: formatApiDateTimeAsDate(publishedAt, isArabic),
      });
    }

    if (formatApiDateTimeAsDate(publishedAt, isArabic) === formatApiDateTimeAsDate(until, isArabic)) {
      return this.translate.instant('TIMETABLE.HISTORY.ON_DAY', {
        day: formatApiDateTimeAsDay(publishedAt, isArabic),
        from: formatApiDateTimeAsTime(publishedAt, isArabic),
        to: formatApiDateTimeAsTime(until, isArabic),
      });
    }

    return this.translate.instant('TIMETABLE.HISTORY.FROM_TO', {
      from: formatApiDateTimeAsDay(publishedAt, isArabic),
      to: formatApiDateTimeAsDay(until, isArabic),
    });
  }

  onChange(value: string): void {
    this.choose.emit(value ? Number(value) : null);
  }
}
