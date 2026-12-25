import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { Language } from '../../../../core/services/language';
import { Permissions } from '../../../../core/services/permissions';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { getWeekday } from '../../../../shared/utils/school-days';
import { DayOff, formatAttendanceDate, getDayOffName } from '../attendance-shared';

// A day with no school, in the place of the sheet, the daily summary or the
// absentees list. It says why:
//   a holiday          its name
//   a weekly day off   what to do if the school works on that day: it must
//                      first be added as a make-up day, by the Admin
// The Admin also gets a button to Settings → Holidays and special days.
@Component({
  selector: 'app-day-off-card',
  imports: [
    RouterLink,

    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    StateCard,
  ],
  templateUrl: './day-off-card.html',
})
export class DayOffCard {

  private readonly language = inject(Language);
  private readonly permissions = inject(Permissions);

  readonly dayOff = input.required<DayOff>();

  // Some sections have records on this day (saved before it became a day
  // off): the card says they can be opened to correct them.
  readonly hasRecords = input(false);

  readonly canManage = this.permissions.canManageSpecialDays;

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  // null = an ordinary weekly day off.
  readonly name = computed(() => getDayOffName(this.dayOff(), this.isArabic()));

  readonly dayKey = computed(
    () => `SCHOOL_INFO.DAYS.${getWeekday(this.dayOff().date)}`
  );

  readonly messageKey = computed(() => {

    if (this.name() !== null) {
      return 'ATTENDANCE.DAY_OFF.HOLIDAY_MESSAGE';
    }

    return this.canManage()
      ? 'ATTENDANCE.DAY_OFF.WEEKLY_MESSAGE_ADMIN'
      : 'ATTENDANCE.DAY_OFF.WEEKLY_MESSAGE';
  });

  readonly displayDate = computed(() =>
    formatAttendanceDate(this.dayOff().date, this.isArabic())
  );
}
