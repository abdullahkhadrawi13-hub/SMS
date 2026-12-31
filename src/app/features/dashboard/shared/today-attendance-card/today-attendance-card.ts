import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TodayAttendance } from '../../../../core/models/dashboard';
import { Language } from '../../../../core/services/language';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { fromApiDateTime } from '../../../../shared/utils/date-time';
import { pluralKey } from '../../../../shared/utils/plural';



// "حضور اليوم" on the Admin and AssistantPrincipal dashboards, and on the
// Teacher dashboard of the attendance officer:
// how many sections finished today's sheet, the absentees and the rate.
// The sections one by one are on the attendance page (the pick board).
// Instead of the numbers, one message:
//   - on a day off (when nothing was recorded on it),
//   - when no term covers today (data = null).
@Component({
  selector: 'app-today-attendance-card',
  imports: [
    RouterLink,
    TranslatePipe,
    MatButtonModule,
    MatIconModule,
    StateCard,
  ],
  templateUrl: './today-attendance-card.html',
  styleUrl: './today-attendance-card.css',
})
export class TodayAttendanceCard {

  private readonly language = inject(Language);

  readonly data = input.required<TodayAttendance | null>();

  // The "daily summary" button (off for the attendance officer, who may not
  // read the summary).
  readonly showSummaryLink = input(true);

  // The new numbers are on their way (the refresh button turns).
  readonly isRefreshing = input(false);

  readonly refresh = output<void>();

  readonly pluralKey = pluralKey;

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  // "9:42 ص" / "9:42 AM", in the browser's local time.
  readonly updatedTime = computed(() => {
    const data = this.data();

    return data ? this.formatTime(data.updatedAt) : '';
  });

  private formatTime(updatedAt: string): string {
    return new Intl.DateTimeFormat(this.isArabic() ? 'ar-JO-u-nu-latn' : 'en-GB', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(fromApiDateTime(updatedAt));
  }

  // The message on a day off: "عطلة: عيد الاستقلال" or "السبت عطلة أسبوعية".
  // null = a school day.
  readonly dayOff = computed(() => {
    const data = this.data();

    if (!data?.isDayOff) {
      return null;
    }

    const name = this.isArabic()
      ? data.dayOffNameAr || data.dayOffNameEn
      : data.dayOffNameEn || data.dayOffNameAr;

    return {
      name,
      dayKey: `SCHOOL_INFO.DAYS.${fromApiDateTime(data.updatedAt).getDay()}`,
    };
  });

  // On a day off the numbers show only when some records are saved on it.
  readonly showNumbers = computed(() => {
    const data = this.data();

    return !!data && (!data.isDayOff || data.recordedCount > 0);
  });

  // The share of sections that finished, for the gold progress bar (0–100).
  readonly completePercent = computed(() => {
    const { sectionsComplete, sectionsTotal } = this.data() ?? { sectionsComplete: 0, sectionsTotal: 0 };
    return sectionsTotal > 0 ? Math.round((sectionsComplete / sectionsTotal) * 100) : 0;
  });

  // "94.4%" of the students who have a status; null when nobody is recorded yet.
  readonly attendanceRate = computed(() => {
    const data = this.data();

    if (!data || data.recordedCount === 0) {
      return null;
    }

    return `${Math.round((data.presentCount / data.recordedCount) * 1000) / 10}%`;
  });
}
