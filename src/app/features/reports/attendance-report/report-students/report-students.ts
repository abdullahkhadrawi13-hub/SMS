import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, input, model, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';

import { AttendanceReport } from '../../../../core/models/attendance';
import { Language } from '../../../../core/services/language';
import { StateCard } from '../../../../shared/components/state-card/state-card';

import {
  countAbsentStudents,
  formatRate,
  formatReportDate,
  reportName,
  reportSection,
} from '../attendance-report';


// Under 720px a list replaces the table.
const NARROW_SCREEN = '(max-width: 719.98px)';


// The students of the report, the most absences first (the order of the
// API): a table on the computer, two lines per student on the phone.
// A name opens the student's page on the "Attendance" tab.
@Component({
  selector: 'app-report-students',
  imports: [MatIconModule, RouterLink, TranslatePipe, StateCard],
  templateUrl: './report-students.html',
  styleUrl: './report-students.css',
})
export class ReportStudents {

  private readonly language = inject(Language);

  readonly report = input.required<AttendanceReport>();

  // Only the students with an absence (the page keeps it: the paper uses it).
  readonly onlyAbsent = model(false);

  // "✕ every section", on the report of one section.
  readonly showAllSections = output<void>();

  readonly formatDate = formatReportDate;

  readonly isNarrow = toSignal(
    inject(BreakpointObserver)
      .observe(NARROW_SCREEN)
      .pipe(map(state => state.matches)),
    { initialValue: false }
  );

  readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  readonly showSection = computed(() => this.report().sectionId === null);

  readonly absentStudents = computed(() => countAbsentStudents(this.report().students));

  readonly rows = computed(() => {
    const isArabic = this.isArabic();

    return this.report().students
      .filter(student => !this.onlyAbsent() || student.absentCount > 0)
      .map(student => ({
        id: student.studentId,
        number: student.studentNumber,
        name: reportName(student, isArabic),
        section: reportSection(student, isArabic),
        absent: student.absentCount,
        present: student.presentCount,
        rate: student.attendanceRate ?? 0,
        rateText: formatRate(student.attendanceRate),
        lastAbsent: formatReportDate(student.lastAbsentDate),
      }));
  });
}
