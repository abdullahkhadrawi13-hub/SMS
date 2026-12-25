import { Component, inject } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';
import {
  MAT_SNACK_BAR_DATA,
  MatSnackBarRef
} from '@angular/material/snack-bar';

import { TranslatePipe } from '@ngx-translate/core';


// The short "Saved" message at the bottom of the screen.
// It goes away by itself, so the user keeps working without pressing "OK".
// Opened by ActionResult only (shared/services/action-result.ts); screen
// readers hear it (Material's live region).
// Its place and shadow: src/styles/dialogs.css ("Success toast").
@Component({
  selector: 'app-success-toast',
  imports: [
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './success-toast.html',
  styleUrl: './success-toast.css',
})
export class SuccessToast {

  // The message, already in the current language.
  readonly message = inject<string>(MAT_SNACK_BAR_DATA);

  private readonly toastRef =
    inject<MatSnackBarRef<SuccessToast>>(MatSnackBarRef);

  close(): void {
    this.toastRef.dismiss();
  }
}
