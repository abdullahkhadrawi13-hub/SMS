import { Component, computed, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { DashboardService } from '../../../../core/services/dashboard';
import { Language } from '../../../../core/services/language';
import { NumbersStrip } from '../../../../shared/components/numbers-strip/numbers-strip';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { StateCard } from '../../../../shared/components/state-card/state-card';

import { TodayAttendanceCard } from '../../shared/today-attendance-card/today-attendance-card';
import { AttentionCard } from '../../shared/attention-card/attention-card';
import { CurrentTermCard } from '../../shared/current-term-card/current-term-card';
import { adminNumbers } from '../../shared/admin-numbers';
import { dashboardLoader } from '../../shared/dashboard-loader';


// The Admin dashboard (spec: "SMS — مواصفات تصميم الكحلي والذهبي" → لوحة التحكم):
// main column  = today's attendance with the sections map, then the numbers strip;
// side column  = needs your attention, then the current term.
//
// Everything comes from one request: GET /api/dashboard/school.
@Component({
  selector: 'app-admin-dashboard',
  imports: [
    RouterLink,
    TranslatePipe,
    MatButtonModule,
    MatIconModule,
    PageHeader,
    StateCard,
    TodayAttendanceCard,
    NumbersStrip,
    AttentionCard,
    CurrentTermCard,
  ],
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.css'
})
export class AdminDashboard implements OnInit {

  private readonly dashboardService = inject(DashboardService);
  private readonly language = inject(Language);

  readonly loader = dashboardLoader(() => this.dashboardService.getSchool());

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
