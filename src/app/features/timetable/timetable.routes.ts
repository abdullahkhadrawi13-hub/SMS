import { Routes } from '@angular/router';

import { roleMatchGuard } from '../../core/guards/role-match-guard';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes-guard';
import { UserRole } from '../../core/models/user-role';

// Three routes share the same path (/timetable).
// The router takes the first one that matches the role of the user.
export const TIMETABLE_ROUTES: Routes = [

  // Admin (enters, generates and publishes) / Assistant Principal (reads).
  {
    path: '',
    canMatch: [roleMatchGuard],
    data: {
      roles: [UserRole.Admin, UserRole.AssistantPrincipal]
    },

    // Leaving with unsaved changes asks first (TimetablePage.canLeave()).
    canDeactivate: [unsavedChangesGuard],

    loadComponent: () =>
      import('./timetable-page/timetable-page')
        .then(m => m.TimetablePage)
  },

  // Teacher and Student: «جدولي».
  {
    path: '',
    canMatch: [roleMatchGuard],
    data: {
      roles: [UserRole.Teacher, UserRole.Student]
    },
    loadComponent: () =>
      import('./published/my-timetable/my-timetable')
        .then(m => m.MyTimetable)
  },

  // Parent: «جدول أبنائي».
  {
    path: '',
    canMatch: [roleMatchGuard],
    data: {
      roles: [UserRole.Parent]
    },
    loadComponent: () =>
      import('./published/children-timetable/children-timetable')
        .then(m => m.ChildrenTimetable)
  }

];
