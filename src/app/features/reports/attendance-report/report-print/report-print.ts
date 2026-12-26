import { Component, computed, ElementRef, inject, input, OnDestroy } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

import { AttendanceReport } from '../../../../core/models/attendance';
import { SchoolInfo } from '../../../../core/models/school-settings';
import { Language } from '../../../../core/services/language';

import {
  countAbsentStudents,
  formatRate,
  formatReportDate,
  reportName,
  reportSection,
} from '../attendance-report';
import { todayApiDate } from '../../../attendance/shared/attendance-shared';


// The paper of the attendance report (A4). Hidden on the screen; when the
// page is printed it is the only thing on the paper (src/styles/print.css).
//
// It prints what is on the screen: the same class, section and range, and
// only the students with an absence when that filter is on.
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly report = input.required<AttendanceReport>();
  readonly school = input<SchoolInfo | null>(null);
  readonly termLabel = input('');
  readonly onlyAbsent = input(false);

  readonly formatDate = formatReportDate;
  readonly formatRate = formatRate;

  // The day of printing: the page may stay open for days.
  printedOn = todayApiDate();
  private readonly updateDate = () => this.printedOn = todayApiDate();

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

  readonly absentStudents = computed(() => countAbsentStudents(this.report().students));

  readonly sections = computed(() => this.report().sections.map(section => ({
    ...section,
    name: reportSection(section, this.isArabic()),
  })));

  readonly students = computed(() => this.report().students
    .filter(student => !this.onlyAbsent() || student.absentCount > 0)
    .map(student => ({
      ...student,
      name: reportName(student, this.isArabic()),
      section: reportSection(student, this.isArabic()),
    }))
  );


  constructor() {
    // After Angular has put the host in the page.
    queueMicrotask(() => {
      if (!this.isDestroyed) {
        document.body.appendChild(this.host);
      }
    });

    window.addEventListener('beforeprint', this.updateDate);
  }

  private isDestroyed = false;

  ngOnDestroy(): void {
    this.isDestroyed = true;
    window.removeEventListener('beforeprint', this.updateDate);
    this.host.remove();
  }
}
