import {
  ChangeDetectorRef,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  OnDestroy,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

import { AttendanceReport, AttendanceReportStudent } from '../../../../core/models/attendance';
import { SchoolInfo } from '../../../../core/models/school-settings';
import { Language } from '../../../../core/services/language';
import { pluralKey } from '../../../../shared/utils/plural';
import { todayApiDate } from '../../../attendance/shared/attendance-shared';

import { formatRate, formatReportDate, reportName, reportSection } from '../attendance-report';


// The paper of the attendance report (A4), set like a school record: the
// school at the top, the numbers in a sentence, one table for the students
// who were absent, and the others as names only.
// Hidden on the screen; when the page is printed it is the only thing on the
// paper (src/styles/print.css, which also writes the foot of the pages).
//
// It prints what is on the screen: the same class, section and range. With
// the filter "with absences" on, the names of the others are left out.
//
// The layout scrolls inside a box as high as the screen, so a paper inside
// it would be cut after one page: the component moves itself to <body>.
@Component({
  selector: 'app-report-print',
  imports: [TranslatePipe],
  templateUrl: './report-print.html',
  styleUrl: './report-print.css',
})
export class ReportPrint implements OnDestroy {

  private readonly language = inject(Language);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly report = input.required<AttendanceReport>();
  readonly school = input<SchoolInfo | null>(null);
  readonly termName = input('');
  readonly yearName = input('');
  readonly onlyAbsent = input(false);

  readonly formatDate = formatReportDate;
  readonly formatRate = formatRate;
  readonly pluralKey = pluralKey;

  readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  readonly schoolName = computed(() => {
    const school = this.school();
    return school ? (this.isArabic() ? school.schoolNameAr : school.schoolNameEn) : '';
  });

  readonly className = computed(() =>
    this.isArabic() ? this.report().classNameAr : this.report().classNameEn
  );

  // '' = every section.
  readonly sectionName = computed(() => reportSection(this.report(), this.isArabic()));

  readonly showSections = computed(() =>
    this.report().sectionId === null && this.report().sections.length > 1
  );

  readonly sections = computed(() => this.report().sections.map(section => ({
    ...section,
    name: reportSection(section, this.isArabic()),
  })));

  // The table: only the students who were absent, the most first.
  readonly absent = computed(() => this.toLines(student => student.absentCount > 0));

  // The others, as names. A student nobody recorded (no rate) was not
  // "never absent", so he has his own list.
  readonly nameLists = computed(() => this.onlyAbsent() ? [] : [
    {
      key: 'ATTENDANCE_REPORT.PAPER.NEVER_ABSENT',
      students: this.toLines(student => student.absentCount === 0 && student.attendanceRate !== null),
    },
    {
      key: 'ATTENDANCE_REPORT.PAPER.NOT_RECORDED',
      students: this.toLines(student => student.attendanceRate === null),
    },
  ].filter(list => list.students.length > 0));

  // The day of printing: the page may stay open for days.
  readonly printedOn = signal(todayApiDate());

  private readonly onBeforePrint = () => {
    this.printedOn.set(todayApiDate());
    // Now: the browser takes the page as soon as this ends.
    this.changeDetector.detectChanges();
  };

  private isDestroyed = false;


  constructor() {
    // After Angular has put the host in the page.
    queueMicrotask(() => {
      if (!this.isDestroyed) {
        document.body.appendChild(this.host);
      }
    });

    // The browser loads a font when it is first shown, and the paper is
    // hidden until it is printed: ask for its letters now.
    for (const weight of [400, 600, 700]) {
      document.fonts.load(`${weight} 16px "Noto Naskh Arabic"`, 'ا1').catch(() => []);
    }

    window.addEventListener('beforeprint', this.onBeforePrint);
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    window.removeEventListener('beforeprint', this.onBeforePrint);
    this.host.remove();
  }


  // "2026-11-26" → "26/11": the range is inside one term, so the year is known.
  shortDate(date: string | null): string {
    return formatReportDate(date).slice(0, 5);
  }

  private toLines(keep: (student: AttendanceReportStudent) => boolean) {
    return this.report().students.filter(keep).map(student => ({
      ...student,
      name: reportName(student, this.isArabic()),
      section: reportSection(student, this.isArabic()),
    }));
  }
}
