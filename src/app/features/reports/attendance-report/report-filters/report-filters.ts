import { Component, computed, effect, inject, input, output } from '@angular/core';
import { DateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';

import { SchoolClassSimpleDto } from '../../../../core/models/school-class';
import { ActiveSectionDto } from '../../../../core/models/section';
import { Language } from '../../../../core/services/language';
import { AttendanceDaysOff } from '../../../attendance/shared/attendance-days-off';
import {
  ATTENDANCE_LOCALE_AR,
  ATTENDANCE_LOCALE_EN,
  fromApiDate,
  toApiDate,
} from '../../../attendance/shared/attendance-shared';

import { formatReportDate, QuickRange, ReportRange } from '../attendance-report';


// The fields above the report: class, section (or every section), from, to,
// and the ready ranges under them (this week, this month, the whole term).
// It only shows the choice; the page owns it.
@Component({
  selector: 'app-report-filters',
  imports: [
    MatDatepickerModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
  ],
  templateUrl: './report-filters.html',
  styleUrl: './report-filters.css',
})
export class ReportFilters {

  private readonly language = inject(Language);
  private readonly dateAdapter = inject<DateAdapter<Date>>(DateAdapter);

  readonly classes = input<SchoolClassSimpleDto[]>([]);
  readonly sections = input<ActiveSectionDto[]>([]);
  readonly sectionsLoading = input(false);

  readonly classId = input<number | null>(null);
  readonly sectionId = input<number | null>(null);   // null = every section

  readonly range = input.required<ReportRange>();
  readonly quickRanges = input<QuickRange[]>([]);
  readonly today = input.required<string>();

  // Why the API refused the range ('' = it is fine).
  readonly rangeError = input('');

  readonly classChange = output<number>();
  readonly sectionChange = output<number | null>();
  readonly rangeChange = output<ReportRange>();

  readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  // [dateClass] of the calendars: the days off are grey.
  readonly dateClass = inject(AttendanceDaysOff).dateClass;

  // The date picker works with Date objects.
  readonly fromValue = computed(() => fromApiDate(this.range().from));
  readonly toValue = computed(() => fromApiDate(this.range().to));
  readonly todayValue = computed(() => fromApiDate(this.today()));

  readonly formatDate = formatReportDate;


  constructor() {
    // The calendar follows the language (Arabic names with Latin digits).
    effect(() => {
      this.dateAdapter.setLocale(this.isArabic() ? ATTENDANCE_LOCALE_AR : ATTENDANCE_LOCALE_EN);
    });
  }


  isQuickRange(quick: QuickRange): boolean {
    return quick.from === this.range().from && quick.to === this.range().to;
  }

  // A start after the end (or the reverse) moves the other date with it.
  onFromChange(value: Date | null): void {
    if (value) {
      const from = toApiDate(value);
      const { to } = this.range();

      this.rangeChange.emit({ from, to: to < from ? from : to });
    }
  }

  onToChange(value: Date | null): void {
    if (value) {
      const to = toApiDate(value);
      const { from } = this.range();

      this.rangeChange.emit({ from: from > to ? to : from, to });
    }
  }
}
