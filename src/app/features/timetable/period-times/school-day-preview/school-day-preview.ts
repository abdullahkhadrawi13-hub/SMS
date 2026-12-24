import { Component, computed, input } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { pluralKey } from '../../../../shared/utils/plural';

import {
  formatTime,
  getBreakAfter,
  PeriodDraft,
  toMinutes,
} from '../../shared/timetable-shared';


// The height of one minute in the drawing (a 45-minute period is 38px),
// and the smallest block that still fits its text.
const PIXELS_PER_MINUTE = 0.85;
const MIN_PERIOD_HEIGHT = 24;
const MIN_BREAK_HEIGHT = 20;


// The shape of the school day, next to the period times: each period and
// break as a block as long as it lasts. It follows the screen while typing.
@Component({
  selector: 'app-school-day-preview',
  imports: [TranslatePipe],
  templateUrl: './school-day-preview.html',
  styleUrl: './school-day-preview.css',
})
export class SchoolDayPreview {

  readonly periods = input.required<PeriodDraft[]>();

  // false while a time is wrong: there is no day to draw.
  readonly valid = input(true);

  readonly blocks = computed(() => {

    const periods = this.periods();

    return periods.map((period, index) => {

      const minutes = toMinutes(period.end) - toMinutes(period.start);
      const breakAfter = getBreakAfter(periods, index);

      return {
        number: index + 1,
        time: `${formatTime(period.start)} – ${formatTime(period.end)}`,
        height: Math.max(MIN_PERIOD_HEIGHT, minutes * PIXELS_PER_MINUTE),
        breakAfter,
        breakHeight: Math.max(MIN_BREAK_HEIGHT, breakAfter * PIXELS_PER_MINUTE),
      };
    });
  });

  // "8:00 – 1:35"
  readonly dayRange = computed(() => {

    const periods = this.periods();

    return `${formatTime(periods[0]?.start ?? '')} – ${formatTime(periods.at(-1)?.end ?? '')}`;
  });

  readonly pluralKey = pluralKey;
}
