import { Component, computed, inject, input, output } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import {
  ConfirmDialog,
  ConfirmDialogData,
} from '../confirm-dialog/confirm-dialog';


// Undo asks first when it would remove more changes than this.
// (A few changes are quick to type again.)
const UNDO_WITHOUT_ASKING = 3;


// A unique id for each bar on the page, so the Save button can point at
// the line that says why it is disabled (aria-describedby).
let nextSaveBarId = 0;


// The unsaved-changes bar (spec: "شريط التغييرات غير المحفوظة").
// One component for every screen that saves in one go:
//   - Grades sheet (grades-page)
//   - Attendance record sheet (record-sheet)
//   - Attendance officer (attendance-officer-page)
//
// The parent page decides when to show it (only when there is something to
// save) and passes the texts already translated. The bar only draws them:
//
//   [start]  dot · title · one line (hint or error)      [end]  Undo · Save
//
// - error:   a problem that must be fixed first (red line, Save disabled).
// - canSave: false = Save disabled for a normal reason; the hint says why
//            (e.g. "choose a status for every student").
// - saving:  Save keeps its navy colour with a spinner and cannot be pressed
//            again; Undo is disabled.
// - changes: how many changes Undo would remove. More than 3: Undo asks
//            first (it is next to Save on the phone, and cannot be undone).
//
// Colours: --save-* tokens (src/tokens.css). Save is the screen's one
// primary (navy) button, so it uses Material's filled button as everywhere.
@Component({
  selector: 'app-save-bar',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './save-bar.html',
  styleUrl: './save-bar.css',
})
export class SaveBar {

  private readonly dialog = inject(MatDialog);

  // ===== Inputs (all texts are already translated by the parent) =====

  // "4 unsaved changes", "New attendance officer: …"
  readonly title = input.required<string>();

  // One short line under the title (hidden on the phone unless it is
  // the reason Save is disabled).
  readonly hint = input<string | null>(null);

  // Keep the hint on the phone too, when it is worth the line.
  readonly showHintOnPhone = input(false);

  // What must be fixed before saving. Shown instead of the hint.
  readonly error = input<string | null>(null);

  readonly undoLabel = input.required<string>();
  readonly saveLabel = input.required<string>();
  readonly savingLabel = input.required<string>();

  // Material Symbols name of the icon in the Save button.
  readonly saveIcon = input('save');

  // True while the parent page is saving.
  readonly saving = input(false);

  // False when Save is not allowed yet for a normal reason (see hint).
  readonly canSave = input(true);


  // The number of unsaved changes. 0 = Undo never asks.
  readonly changes = input(0);


  // ===== Outputs (the parent page does the real work) =====

  readonly undo = output<void>();
  readonly save = output<void>();


  // The id of the hint / error line.
  readonly noteId = `save-bar-note-${nextSaveBarId++}`;

  // Save cannot be used: there is an error, or the parent says not yet.
  // (While saving the button is not disabled, so it keeps its colour;
  // onSave() ignores the click instead.)
  readonly blocked = computed(
    () => !!this.error() || !this.canSave()
  );


  onUndo(): void {

    if (this.changes() <= UNDO_WITHOUT_ASKING) {
      this.undo.emit();
      return;
    }

    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        data: {
          icon: 'undo',
          titleKey: 'SHARED.SAVE_BAR.UNDO_TITLE',
          messageKey: 'SHARED.SAVE_BAR.UNDO_MESSAGE',
          messageParams: { count: this.changes() },
          confirmKey: 'SHARED.SAVE_BAR.UNDO_CONFIRM',
          tone: 'danger',
        },
      })
      .afterClosed()
      .subscribe(confirmed => {
        if (confirmed) {
          this.undo.emit();
        }
      });
  }

  onSave(): void {

    if (this.saving() || this.blocked()) {
      return;
    }

    this.save.emit();
  }
}
