import { Component, computed, inject, OnInit } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';


import { DashboardService } from '../../../../core/services/dashboard';
import { Language } from '../../../../core/services/language';
import { NumbersStrip } from '../../../../shared/components/numbers-strip/numbers-strip';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { StateCard } from '../../../../shared/components/state-card/state-card';

import { TodayAttendanceCard } from '../../shared/today-attendance-card/today-attendance-card';
import { AttentionCard } from '../../shared/attention-card/attention-card';
import { CurrentTermCard } from '../../shared/current-term-card/current-term-card';
import { attendanceProgress, todayText } from '../../shared/today';
import { QuickTasks } from '../../shared/quick-tasks/quick-tasks';
import { adminNumbers } from '../../shared/admin-numbers';
import { dashboardLoader } from '../../shared/dashboard-loader';


// The AssistantPrincipal dashboard: the same cards as the Admin dashboard,
// without what the AssistantPrincipal has no right to (isAdmin = false):
//   - no "إضافة طالب" button (students are managed by the Admin only),
//   - "عرض الخطط" instead of "راجع الخطط", no "تغيير" for the attendance officer,
//   - no reminder to close the term's grades.
// "تسجيل الحضور" stays: the AssistantPrincipal can record and edit attendance.
//
// Everything comes from one request: GET /api/dashboard/school.
@Component({
  selector: 'app-assistant-principal-dashboard',
  imports: [
    TranslatePipe,
    PageHeader,
    QuickTasks,
    StateCard,
    TodayAttendanceCard,
    NumbersStrip,
    AttentionCard,
    CurrentTermCard,
  ],
  templateUrl: './assistant-principal-dashboard.html',
  styleUrl: './assistant-principal-dashboard.css'
})
export class AssistantPrincipalDashboard implements OnInit {

  private readonly dashboardService = inject(DashboardService);
  private readonly language = inject(Language);

  readonly loader = dashboardLoader(() => this.dashboardService.getSchool());

  // "الخميس، 31/12/2026"
  readonly todayText = computed(() => todayText(this.language.currentDirection() === 'rtl'));

  // Today's attendance, on its task.
  readonly progress = computed(() => attendanceProgress(this.loader.data()?.today ?? null));

  // Students, teachers, parents and classes (app-numbers-strip).
  readonly numbers = computed(() => {
    const data = this.loader.data();

    return data
      ? adminNumbers(data.stats, this.language.currentDirection() === 'rtl')
      : [];
  });


  ngOnInit(): void {
    this.loader.load();
  }
}
