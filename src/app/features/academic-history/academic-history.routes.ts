import { Routes } from '@angular/router';

import { roleMatchGuard } from '../../core/guards/role-match-guard';
import { UserRole } from '../../core/models/user-role';

// Two routes share the path, like the grades section: the first one that
// matches the role is used. (The staff see a student's history in a tab
// of the student page.)
export const ACADEMIC_HISTORY_ROUTES: Routes = [
  {
    path: '',
    canMatch: [roleMatchGuard],
    data: { roles: [UserRole.Student] },
    loadComponent: () => import('./my-history/my-history').then(m => m.MyHistory)
  },
  {
    path: '',
    canMatch: [roleMatchGuard],
    data: { roles: [UserRole.Parent] },
    loadComponent: () => import('./children-history/children-history').then(m => m.ChildrenHistory)
  }
];
