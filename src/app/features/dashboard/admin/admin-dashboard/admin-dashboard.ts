import { Component, computed, DestroyRef, inject, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslatePipe } from '@ngx-translate/core';

import { MatDialog } from '@angular/material/dialog';

import { ApiMessageService } from '../../../../core/services/api-message';
import { DashboardService } from '../../../../core/services/dashboard';
import { Language } from '../../../../core/services/language';
import { NumbersStrip } from '../../../../shared/components/numbers-strip/numbers-strip';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { ActionResult } from '../../../../shared/services/action-result';

// Types only: they are gone after the build, so the form's code
// is not in the dashboard's file (see openAddStudent).
import type {
  StudentFormDialogData,
  StudentFormResult,
  StudentsForm
} from '../../../students/students-form/students-form';

import { TodayAttendanceCard } from '../../shared/today-attendance-card/today-attendance-card';
import { AttentionCard } from '../../shared/attention-card/attention-card';
import { CurrentTermCard } from '../../shared/current-term-card/current-term-card';
import { attendanceProgress, todayText } from '../../shared/today';
import { QuickTasks } from '../../shared/quick-tasks/quick-tasks';
import { adminNumbers } from '../../shared/admin-numbers';
import { dashboardLoader } from '../../shared/dashboard-loader';


// The Admin dashboard (spec: "SMS — مواصفات تصميم الكحلي والذهبي" → لوحة التحكم):
// the tasks of the user first, then
// main column  = today's attendance, then the numbers strip;
// side column  = needs your attention, then the current term.
//
// Everything comes from one request: GET /api/dashboard/school.
@Component({
  selector: 'app-admin-dashboard',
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
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.css'
})
export class AdminDashboard implements OnInit {

  private readonly dashboardService = inject(DashboardService);
  private readonly language = inject(Language);
  private readonly dialog = inject(MatDialog);
  private readonly actionResult = inject(ActionResult);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly destroyRef = inject(DestroyRef);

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


  // The form's code is on its way: a second click does not open it twice.
  private isOpeningForm = false;


  ngOnInit(): void {
    this.loader.load();
  }


  // "Add student": the same form as the students page, over the dashboard.
  // Its code is downloaded on the first click only (lazy, like the routes).
  // Not in the URL here: "Back" closes it through DialogHistory, and asks
  // "Discard changes?" first when something was typed.
  async openAddStudent(): Promise<void> {

    if (this.isOpeningForm) {
      return;
    }

    this.isOpeningForm = true;

    try {
      const { StudentsForm } =
        await import('../../../students/students-form/students-form');

      // The user went to another page while it was downloading.
      if (this.destroyRef.destroyed) {
        return;
      }

      this.dialog
        .open<StudentsForm, StudentFormDialogData, StudentFormResult>(StudentsForm, {
          // The same size as on the students page (shared/utils/form-in-url.ts)
          width: '880px',
          maxWidth: '95vw',
          maxHeight: '90vh',
          panelClass: 'form-dialog',
          data: { created: () => this.loader.refresh() }
        })
        .afterClosed()
        .subscribe(result => {
          // Saved: the message, and the new number of students.
          if (result?.success) {
            this.actionResult.show('success', result.message);
            this.loader.refresh();
          }
        });

    } catch (error) {
      console.error('Failed to load the student form:', error);

      // Not downloaded = no connection: the same message as a failed request.
      this.actionResult.show(
        'error',
        this.apiMessageService.getErrorMessage(new HttpErrorResponse({ status: 0 }))
      );

    } finally {
      this.isOpeningForm = false;
    }
  }
}
