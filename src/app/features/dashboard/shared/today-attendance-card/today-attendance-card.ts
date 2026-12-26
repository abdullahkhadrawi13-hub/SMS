import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { DashboardMapSection, TodayAttendance } from '../../../../core/models/dashboard';
import { Language } from '../../../../core/services/language';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { fromApiDateTime } from '../../../../shared/utils/date-time';
import { pluralKey } from '../../../../shared/utils/plural';



// One square of the sections map, ready for the template.
interface MapCell {
  id: number;
  letter: string;
  queryParams: { classId: number; sectionId: number };
  state: DashboardMapSection['state'];
  captionKey: string;
  captionParams: Record<string, number>;
  ariaClass: string;
}

interface MapRow {
  id: number;
  className: string;
  cells: MapCell[];
}


// "حضور اليوم" on the Admin and AssistantPrincipal dashboards, and on the
// Teacher dashboard of the attendance officer:
// how many sections finished today's sheet, the absentees and the rate,
// then a map with one square per section (complete / partial / not started).
// Spec: "SMS — مواصفات تصميم الكحلي والذهبي" → خريطة الشعب في لوحة التحكم.
//
// A square opens the attendance sheet of its section.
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

  // The map fills its two columns top to bottom (the first classes on the
  // start side, the rest on the end side), so it needs the number of lines.
  readonly mapLines = computed(() =>
    Math.max(1, Math.ceil((this.data()?.classes.length ?? 0) / 2))
  );

  readonly rows = computed<MapRow[]>(() => {
    const isArabic = this.isArabic();

    return (this.data()?.classes ?? []).map(cls => {
      const className = isArabic ? cls.nameAr : cls.nameEn;

      return {
        id: cls.classId,
        className,
        cells: cls.sections.map(section => {
          const letter = isArabic ? section.nameAr : section.nameEn;

          return {
            id: section.sectionId,
            letter,
            queryParams: { classId: cls.classId, sectionId: section.sectionId },
            state: section.state,
            ...this.caption(section),
            ariaClass: `${className} ${letter}`,
          };
        }),
      };
    });
  });

  // The small line in a square: "غياب 2", "بلا غياب", "15 من 19", "لم تبدأ".
  private caption(section: DashboardMapSection): Pick<MapCell, 'captionKey' | 'captionParams'> {

    if (section.state === 'notStarted') {
      return { captionKey: 'DASHBOARD.TODAY.CELL.NOT_STARTED', captionParams: {} };
    }

    if (section.state === 'partial') {
      return {
        captionKey: 'DASHBOARD.TODAY.CELL.PARTIAL',
        captionParams: { recorded: section.recordedCount, total: section.studentCount },
      };
    }

    if (section.absentCount === 0) {
      return { captionKey: 'DASHBOARD.TODAY.CELL.NONE_ABSENT', captionParams: {} };
    }

    return {
      captionKey: 'DASHBOARD.TODAY.CELL.ABSENT',
      captionParams: { count: section.absentCount },
    };
  }
}
