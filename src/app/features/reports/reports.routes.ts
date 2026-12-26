import { provideNativeDateAdapter } from '@angular/material/core';
import { Routes } from '@angular/router';

// The roleGuard is in app.routes.ts, like the other sections.
// One report for now, so /reports opens it. A second report: a list of
// reports here, and each report on its own path.
export const REPORTS_ROUTES: Routes = [
  {
    path: '',
    providers: [
      // The date picker of the report (dates as Date objects)
      provideNativeDateAdapter()
    ],
    loadComponent: () =>
      import('./attendance-report/attendance-report-page/attendance-report-page')
        .then(m => m.AttendanceReportPage)
  }
];
