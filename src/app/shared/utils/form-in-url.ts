import { DestroyRef, inject } from '@angular/core';
import { Location } from '@angular/common';
import { ComponentType } from '@angular/cdk/portal';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, ParamMap, Router } from '@angular/router';

import { MatDialog, MatDialogRef } from '@angular/material/dialog';

import { Observable, filter, take } from 'rxjs';

import { ownHistoryDialogId } from '../../core/services/dialog-history';
import { toPositiveNumber } from './list-url-state';

// The add / edit form of a list page, in the URL. Used by the students,
// teachers and parents pages.
//
//   /students?form=new   the add form
//   /students?edit=12    the edit form of student 12
//   (the search, filter and page stay in the URL next to them)
//
// openNew() / openEdit() only put the form in the URL, as a new step in the
// browser history; syncWithUrl() opens it. So:
//   - "Back" takes it out of the URL: the form closes (after
//     "Discard changes?" when something was typed) and the list stays
//   - a refresh or a direct link opens the form again
//   - ✕, Cancel and saving close the form and take the step back out
//
// Usage in a page (a field, so it is created in the page's injection context):
//
//   readonly form = formInUrl({
//     component: StudentsForm,
//     historyId: 'students-form',
//     stepKey: 'studentForm',
//     data: studentId => studentId !== undefined ? { studentId } : undefined,
//     canOpen: () => this.canManage(),
//     closed: result => { ... }   // e.g. reload the list after saving
//   });
//
//   this.route.queryParamMap.subscribe(params => this.form.syncWithUrl(params));


// What the form component must have: asks "Discard changes?" when
// something was typed, and says whether the form can close.
// (false = "Cancel" on that question, or still saving.)
export interface UrlForm {
  confirmDiscard(): Observable<boolean>;
}


export interface FormInUrlConfig<C extends UrlForm, D, R> {

  // The form component (opened in a dialog).
  component: ComponentType<C>;

  // The dialog's id for DialogHistory (see ownHistoryDialogId): the form
  // handles "Back" itself, in the URL.
  historyId: string;

  // The history state key of the step that opened the form
  // (e.g. 'studentForm').
  stepKey: string;

  // The dialog's data: the edited id, or undefined for the add form.
  data: (id: number | undefined) => D;

  // Only the Admin adds and edits: a link with ?form / ?edit
  // opened by anyone else just shows the list.
  canOpen: () => boolean;

  // Runs once the form is closed and the URL has no form any more
  // (e.g. saved: reload the list and show the backend message).
  closed: (result: R | undefined) => void;
}


export class FormInUrl<C extends UrlForm, D, R> {

  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);

  // The open form, and which one: 'new' or the edited id as text.
  private formDialog?: MatDialogRef<C, R>;
  private formKey: string | null = null;

  // Forms closed because the URL changed: nothing to fix in the URL after.
  private readonly closedByUrl = new WeakSet<MatDialogRef<C, R>>();


  constructor(private readonly config: FormInUrlConfig<C, D, R>) {

    // Leaving the page (e.g. a second "Back" while "Discard changes?"
    // is open): the form does not stay open over the next page.
    this.destroyRef.onDestroy(() => {
      if (this.formDialog) {
        this.closedByUrl.add(this.formDialog);
        this.formDialog.close();
      }
    });
  }


  // The add button.
  openNew(): void {

    this.putInUrl('new');
  }


  // The edit button of a row.
  openEdit(id: number): void {

    this.putInUrl(String(id));
  }


  // Runs on every change of the query params (and once at the start).
  syncWithUrl(params: ParamMap): void {

    const key = this.keyFromUrl(params);

    if (key === this.formKey) {
      return;
    }

    if (key !== null && !this.config.canOpen()) {
      this.takeOutOfUrl();
      return;
    }

    const openDialog = this.formDialog;

    if (!openDialog) {
      if (key !== null) {
        this.open(key);
      }
      return;
    }

    // "Back" (or "Forward") changed the form in the URL while it is open.
    openDialog.componentInstance
      .confirmDiscard()
      .subscribe(canClose => {

        if (!canClose) {
          // "Cancel" on "Discard changes?" (or still saving):
          // the form stays, so it goes back in the URL too.
          this.putInUrl(this.formKey!);
          return;
        }

        this.closedByUrl.add(openDialog);
        openDialog.close();

        this.formDialog = undefined;
        this.formKey = null;

        if (key !== null) {
          this.open(key);
        }
      });
  }


  // 'new', the edited id as text, or null for no form.
  private keyFromUrl(params: ParamMap): string | null {

    if (params.get('form') === 'new') {
      return 'new';
    }

    const id = toPositiveNumber(params.get('edit'));

    return id !== undefined ? String(id) : null;
  }


  private open(key: string): void {

    const id = key === 'new' ? undefined : Number(key);

    const dialogRef = this.dialog.open<C, D, R>(this.config.component, {
      width: '880px',
      maxWidth: '95vw',
      maxHeight: '90vh',

      // Shared form panel (styles): full screen on the phone
      panelClass: 'form-dialog',

      // "Back" must not close it by itself: syncWithUrl() decides,
      // so "Discard changes?" can still be asked.
      closeOnNavigation: false,

      // It handles "Back" itself (in the URL): DialogHistory leaves it.
      id: ownHistoryDialogId(this.config.historyId),

      data: this.config.data(id)
    });

    this.formDialog = dialogRef;
    this.formKey = key;

    dialogRef
      .afterClosed()
      .subscribe(result => {

        // After the URL is right (a "Back" step closes any dialog open
        // during it).
        const done = () => this.config.closed(result);

        // Closed because the URL changed: the URL is already right.
        if (this.closedByUrl.has(dialogRef)) {
          this.closedByUrl.delete(dialogRef);
          done();
          return;
        }

        // Closed from the form (✕, Cancel, saved): take it out of the URL.
        this.formDialog = undefined;
        this.formKey = null;

        this.takeOutOfUrl(done);
      });
  }


  // Adds the form to the URL as a new step of the history.
  private putInUrl(key: string): void {

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: key === 'new'
        ? { form: 'new', edit: null }
        : { form: null, edit: key },
      queryParamsHandling: 'merge',
      // Marks this history step as ours: takeOutOfUrl() goes back
      // over it instead of adding another step.
      state: { [this.config.stepKey]: true }
    });
  }


  // done: runs once the URL has no form any more.
  private takeOutOfUrl(done: () => void = () => {}): void {

    // The form was opened by our button (also after a refresh: the browser
    // keeps the step's state): "Back" over that step, so the next "Back"
    // does not land on the same list again.
    const state = this.location.getState() as Record<string, unknown> | null;

    if (state?.[this.config.stepKey] === true) {
      this.router.events
        .pipe(
          filter(event => event instanceof NavigationEnd),
          take(1),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe(() => done());

      this.location.back();
      return;
    }

    // Opened from a direct link: there is no list step before it.
    this.router
      .navigate([], {
        relativeTo: this.route,
        queryParams: { form: null, edit: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      })
      .then(() => done());
  }
}


// Creates the add / edit form of a page. Call it in a field of the page
// (its injection context): it uses the page's Router, ActivatedRoute
// and DestroyRef.
export function formInUrl<C extends UrlForm, D, R>(
  config: FormInUrlConfig<C, D, R>
): FormInUrl<C, D, R> {

  return new FormInUrl(config);
}
