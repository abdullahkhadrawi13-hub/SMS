import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';

import { Auth } from '../services/auth';


// A page that can stop the user from leaving with unsaved changes.
// canLeave() returns true when nothing is unsaved; otherwise the page
// asks the user (its own confirmation dialog) and answers with their choice.
export interface LeaveConfirmation {
  canLeave(): boolean | Observable<boolean>;
}


// Asks the page before leaving it (another sidebar page, logout, back button...).
// Used by the grades and attendance pages (and others): leaving with marks
// that are not saved yet shows "Leave without saving?" first.
//
// Not asked when the session has ended (401): the user is logged out already
// and cannot save, so the login page opens straight away.
// (The unsaved work is kept by core/services/expired-session.ts.)
//
// Note: closing or refreshing the browser tab does not go through the router;
// the page handles that itself (window:beforeunload).
export const unsavedChangesGuard: CanDeactivateFn<LeaveConfirmation> = (
  component
) => {

  if (!inject(Auth).isLoggedIn()) {
    return true;
  }

  return component?.canLeave ? component.canLeave() : true;
};
