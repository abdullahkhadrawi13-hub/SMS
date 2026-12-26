import { Component, computed, inject, input } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { Language } from '../../../../core/services/language';
import { pluralKey } from '../../../../shared/utils/plural';

import {
  ATTENDANCE_LOCALE_AR,
  ATTENDANCE_LOCALE_EN,
  fromApiDate,
} from '../../../attendance/shared/attendance-shared';
import { DraftViewMode } from '../../draft-view/draft-shared';
import { TimedLesson, TodayLessons } from '../today-lessons';


// Above the week: today's date, the lesson of now and the next one.
// On a holiday, or when the lessons ended, one line says so instead.
@Component({
  selector: 'app-today-strip',
  imports: [TranslatePipe],
  templateUrl: './today-strip.html',
  styleUrl: './today-strip.css',
})
export class TodayStrip {

  private readonly language = inject(Language);

  readonly today = input.required<TodayLessons>();

  // "2026-12-27"
  readonly date = input.required<string>();

  // '' = an ordinary weekly day off.
  readonly holidayName = input('');

  // The first school day after a day off (null: not known).
  readonly schoolReturns = input<string | null>(null);

  // teacher: the section first. section: the subject first.
  readonly mode = input.required<DraftViewMode>();

  readonly dateText = computed(() => this.formatDate(this.date()));

  readonly returnsText = computed(() => {
    const date = this.schoolReturns();

    return date ? this.formatDate(date) : '';
  });

  getTitle({ lesson }: TimedLesson): string {
    return this.mode() === 'teacher' ? lesson.sectionName : lesson.subject;
  }

  getDetail({ lesson }: TimedLesson): string {
    return this.mode() === 'teacher' ? lesson.subject : lesson.teacherShortName;
  }

  readonly pluralKey = pluralKey;

  // "الأحد، 27 كانون الأول"
  private formatDate(date: string): string {

    const isArabic = this.language.currentDirection() === 'rtl';

    return new Intl.DateTimeFormat(isArabic ? ATTENDANCE_LOCALE_AR : ATTENDANCE_LOCALE_EN, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(fromApiDate(date));
  }
}
