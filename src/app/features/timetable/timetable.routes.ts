import { Routes } from '@angular/router';

import { unsavedChangesGuard } from '../../core/guards/unsaved-changes-guard';

// The role check is in app.routes.ts (Admin and AssistantPrincipal).
export const TIMETABLE_ROUTES: Routes = [
  {
    path: '',

    // Leaving with unsaved changes asks first (TimetablePage.canLeave()).
    canDeactivate: [unsavedChangesGuard],

    loadComponent: () =>
      import('./timetable-page/timetable-page')
        .then(m => m.TimetablePage)
  }
];
