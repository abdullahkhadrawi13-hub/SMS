import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';

import {
  ActionResultDialog,
  ActionResultDialogData,
  ActionResultType
} from '../components/action-result-dialog/action-result-dialog';
import { SuccessToast } from '../components/success-toast/success-toast';

// How long a success message stays. A long one needs more time to read.
const TOAST_MS = 4000;
const LONG_TOAST_MS = 7000;
const LONG_MESSAGE_LENGTH = 60;

@Injectable({
  providedIn: 'root',
})
export class ActionResult {

  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  // Shows the result of an action.
  //
  // - 'success': a short message at the bottom of the screen that goes away
  //   by itself, so the work does not stop after every save.
  //   The message comes from the backend (ApiMessageService).
  // - 'error': a dialog. The message comes from the backend.
  // - 'info' / 'warning': a dialog, a notice from the frontend
  //   (not the result of a request).
  show(type: ActionResultType, message: string): void {

    if (type === 'success') {
      this.showToast(message);
      return;
    }

    this.showDialog(type, message);
  }

  // The dialog for any type. For a success that must be read before going
  // on (the rollover); everything else uses show().
  showDialog(type: ActionResultType, message: string): void {
    this.dialog.open(ActionResultDialog, {
      data: {
        type,
        message
      } satisfies ActionResultDialogData
    });
  }

  private showToast(message: string): void {
    this.snackBar.openFromComponent(SuccessToast, {
      data: message,
      duration: message.length > LONG_MESSAGE_LENGTH ? LONG_TOAST_MS : TOAST_MS,
      panelClass: 'success-toast'
    });
  }

}
