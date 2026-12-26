import { Component, computed, inject, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

import { AttendanceReportSection } from '../../../../core/models/attendance';
import { Language } from '../../../../core/services/language';

import { formatRate, reportSection } from '../attendance-report';


// "مقارنة الشعب": the attendance rate of each section as a bar.
// Shown when the report is for every section; a line opens its section.
@Component({
  selector: 'app-report-sections',
  imports: [MatIconModule, TranslatePipe],
  templateUrl: './report-sections.html',
  styleUrl: './report-sections.css',
})
export class ReportSections {

  private readonly language = inject(Language);

  readonly sections = input.required<AttendanceReportSection[]>();

  readonly choose = output<number>();

  private readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  readonly lines = computed(() => this.sections().map(section => ({
    id: section.sectionId,
    name: reportSection(section, this.isArabic()),
    rate: section.attendanceRate ?? 0,
    rateText: formatRate(section.attendanceRate),
    absent: section.absentCount,
  })));
}
