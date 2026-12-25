import { Component, computed, inject, input, output } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { Language } from '../../../../core/services/language';
import { pluralKey } from '../../../../shared/utils/plural';
import { SpecialDayRange } from '../../../../shared/utils/school-days';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { formatDay, formatShortMonth, getSpecialDayName } from '../special-days';

// One line: a holiday or extra school days, one day or several in a row.
interface RangeRow {
  range: SpecialDayRange;
  name: string;
  day: number;
  month: string;
  from: string;
  to: string;
  daysKey: string;
}

interface RangeGroup {
  titleKey: string;
  rows: RangeRow[];
}

// The special days of the term: the upcoming ones first (the nearest on
// top), then the past ones (the latest on top).
// Only shows them; the page owns the data and deletes.
@Component({
  selector: 'app-special-days-list',
  imports: [MatButtonModule, MatIconModule, TranslatePipe, StateCard],
  templateUrl: './special-days-list.html',
  styleUrl: './special-days-list.css',
})
export class SpecialDaysList {

  private readonly language = inject(Language);

  readonly ranges = input.required<SpecialDayRange[]>();
  readonly today = input.required<string>();

  // Admin: the delete buttons.
  readonly canManage = input(false);

  readonly deleteRange = output<SpecialDayRange>();


  readonly groups = computed<RangeGroup[]>(() => {

    const isArabic = this.language.currentDirection() === 'rtl';
    const today = this.today();

    const rows = this.ranges().map(range => ({
      range,
      name: getSpecialDayName(range, isArabic),
      day: Number(range.from.slice(-2)),
      month: formatShortMonth(range.from, isArabic),
      from: formatDay(range.from, isArabic, range.count === 1),
      to: formatDay(range.to, isArabic),
      daysKey: pluralKey('SPECIAL_DAYS.DAYS', range.count),
    }));

    return [
      {
        titleKey: 'SPECIAL_DAYS.LIST.UPCOMING',
        rows: rows.filter(row => row.range.to >= today),
      },
      {
        titleKey: 'SPECIAL_DAYS.LIST.PAST',
        rows: rows.filter(row => row.range.to < today).reverse(),
      },
    ].filter(group => group.rows.length > 0);
  });
}
