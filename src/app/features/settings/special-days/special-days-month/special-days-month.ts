import { Component, computed, inject, input, model, output } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { SchoolCalendar, SPECIAL_DAY_HOLIDAY } from '../../../../core/models/special-day';
import { Language } from '../../../../core/services/language';
import { findSpecialDay, isDayOff } from '../../../../shared/utils/school-days';
import {
  CalendarMonth,
  formatMonth,
  getMonths,
  getWeekdayNames,
  isSameMonth,
} from '../../../attendance/student-attendance/student-attendance';
import { toApiDate } from '../../academic-years/academic-years';
import { formatDay, getSpecialDayName } from '../special-days';

type MonthDayKind = 'holiday' | 'school' | 'weekly' | 'normal' | 'outside';

interface MonthDay {
  date: string;
  day: number;
  kind: MonthDayKind;
  isToday: boolean;
  name: string;      // the holiday or extra school day, "" = none
  label: string;     // "الأربعاء، 16 كانون الأول"
  canAdd: boolean;   // the Admin can add a special day here
}

// One month of the term: holidays, extra school days and weekly days off.
// The Admin clicks a free day to add a special day on it.
// The month is a two-way binding: the arrows stop at the ends of the term.
@Component({
  selector: 'app-special-days-month',
  imports: [MatButtonModule, MatIconModule, TranslatePipe],
  templateUrl: './special-days-month.html',
  styleUrl: './special-days-month.css',
})
export class SpecialDaysMonth {

  private readonly language = inject(Language);

  readonly calendar = input.required<SchoolCalendar>();

  // The term's first and last day.
  readonly from = input.required<string>();
  readonly to = input.required<string>();

  readonly today = input.required<string>();
  readonly canManage = input(false);

  readonly month = model.required<CalendarMonth>();

  // A free day was clicked.
  readonly pickDay = output<string>();


  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  private readonly months = computed(() => getMonths(this.from(), this.to()));

  private readonly monthIndex = computed(() =>
    this.months().findIndex(month => isSameMonth(month, this.month()))
  );

  readonly hasPrevious = computed(() => this.monthIndex() > 0);
  readonly hasNext = computed(() => this.monthIndex() < this.months().length - 1);

  readonly title = computed(() => formatMonth(this.month(), this.isArabic()));
  readonly weekdays = computed(() => getWeekdayNames(this.isArabic()));

  // Empty cells before the 1st (Sunday first).
  readonly blanks = computed(() =>
    Array.from({ length: new Date(...this.month(), 1).getDay() })
  );

  readonly days = computed<MonthDay[]>(() => {

    const [year, month] = this.month();
    const calendar = this.calendar();
    const isArabic = this.isArabic();
    const count = new Date(year, month + 1, 0).getDate();

    return Array.from({ length: count }, (_, i) => {

      const date = toApiDate(new Date(year, month, i + 1));
      const special = findSpecialDay(calendar, date);

      const kind: MonthDayKind =
        date < this.from() || date > this.to() ? 'outside'
        : special ? (special.kind === SPECIAL_DAY_HOLIDAY ? 'holiday' : 'school')
        : isDayOff(calendar, date) ? 'weekly'
        : 'normal';

      return {
        date,
        day: i + 1,
        kind,
        isToday: date === this.today(),
        name: special ? getSpecialDayName(special, isArabic) : '',
        label: formatDay(date, isArabic),
        canAdd: this.canManage() && !special && kind !== 'outside',
      };
    });
  });

  move(step: 1 | -1): void {

    const month = this.months()[this.monthIndex() + step];

    if (month) {
      this.month.set(month);
    }
  }
}
