import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';

import { filter, map, Observable, of, tap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef
} from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { TranslatePipe } from '@ngx-translate/core';

import {
  LOGIN_ID_MAX_LENGTH,
  USER_NAME_MAX_LENGTH
} from '../../../../shared/constants/field-lengths';
import {
  generateTempPassword,
  TEMP_PASSWORD_MAX_LENGTH
} from '../../../../shared/utils/temp-password';
import { toEnglishDigits } from '../../../../shared/utils/english-digits';
import { isLoginIdTaken } from '../../../../shared/utils/login-id-taken';
import {
  ARABIC_NAME,
  ENGLISH_NAME,
  LOGIN_ID_MIN_LENGTH,
  PASSWORD_MIN_LENGTH,
  PHONE_LENGTH,
  digitsOnlyValidator,
  nameValidator
} from '../../../../shared/utils/form-validators';
import { getFullName } from '../../../../shared/utils/person-name';

import { User } from '../../../../core/services/user';
import { UserAccountsService } from '../../../../core/services/user-accounts';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { ActionResult } from '../../../../shared/services/action-result';

import { UpdateUserRequest, UserAccount } from '../../../../core/models/user-account';
import { UserRole, getRoleTranslationKey } from '../../../../core/models/user-role';

import { StateCard } from '../../../../shared/components/state-card/state-card';
import {
  ConfirmDialogData,
  ConfirmDialog
} from '../../../../shared/components/confirm-dialog/confirm-dialog';


// Data passed when the form is opened in edit mode.
export interface AdminAccountFormData {
  userId?: number;
}


// What the dialog closes with after a successful save
// (✕ and Cancel close it with nothing).
export interface AdminAccountFormResult {
  success: true;
  action: 'created' | 'updated';
  // The backend message, shown by admin-accounts-page.
  message: string;
}


// The name of one of the form's text fields (the role is not one).
type FieldName = Exclude<keyof AdminAccountForm['accountForm']['controls'], 'role'>;


// The four parts of a name, in order. Used by the template to draw
// the Arabic row and the English row with the same labels.
type NamePart = 'firstName' | 'fatherName' | 'grandFatherName' | 'familyName';

const NAME_PARTS: { part: NamePart; labelKey: string }[] = [
  { part: 'firstName',       labelKey: 'ADMIN_ACCOUNTS.FORM.NAME.FIRST' },
  { part: 'fatherName',      labelKey: 'ADMIN_ACCOUNTS.FORM.NAME.FATHER' },
  { part: 'grandFatherName', labelKey: 'ADMIN_ACCOUNTS.FORM.NAME.GRAND_FATHER' },
  { part: 'familyName',      labelKey: 'ADMIN_ACCOUNTS.FORM.NAME.FAMILY' },
];


// The role is chosen when adding, and never changes after that. The least
// powerful one comes first, and none is chosen by default, so nobody makes
// an Admin by mistake.
const ROLES = [
  { value: UserRole.AssistantPrincipal, hintKey: 'ADMIN_ACCOUNTS.FORM.ROLE.ASSISTANT_PRINCIPAL_HINT' },
  { value: UserRole.Admin,              hintKey: 'ADMIN_ACCOUNTS.FORM.ROLE.ADMIN_HINT' },
].map(role => ({ ...role, labelKey: getRoleTranslationKey(role.value) }));


// Add / edit the account of an Admin or an Assistant Principal
// (Settings → Admin accounts). It is the teacher form plus the role:
//
//   - fixed header (title, one line, ✕), the body scrolls, fixed footer
//   - the layout and the fields use the shared look in styles.css
//     (.fd, .fd-head, .fd-body… and .field, .field-box…)
//   - the rules of the names and the phone come from
//     shared/utils/form-validators.ts (the same as the teacher form)
//   - closing with unsaved changes asks "Discard changes?" first
//     (backdrop click, Esc, ✕ and Cancel, and the browser's Back:
//     shared/utils/form-in-url.ts calls confirmDiscard() when ?form / ?edit
//     leaves the URL)
//   - a refresh or closing the tab with unsaved changes: the browser asks
//     first (its own "Leave site?" message, see onBeforeUnload)
//   - saving with errors: every field is marked, the first wrong field
//     gets the focus, and the footer says how many need fixing
//   - after saving: closes with the backend message, which admin-accounts-page
//     shows in action-result-dialog
//
// The dialog is opened by admin-accounts-page with panelClass 'form-dialog'
// (full screen on the phone, see styles.css).
@Component({
  selector: 'app-admin-account-form',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    StateCard,
  ],
  templateUrl: './admin-account-form.html',
  styleUrl: './admin-account-form.css',
  host: {
    // The shared form dialog layout in styles.css (.fd, .fd-head, .fd-body…)
    class: 'fd',
    '(window:beforeunload)': 'onBeforeUnload($event)'
  }
})
export class AdminAccountForm {

  // Max lengths for the inputs (same limits as the backend).
  readonly nameMaxLength = USER_NAME_MAX_LENGTH;
  readonly loginIdMaxLength = LOGIN_ID_MAX_LENGTH;
  readonly passwordMaxLength = TEMP_PASSWORD_MAX_LENGTH;

  readonly nameParts = NAME_PARTS;
  readonly roles = ROLES;

  private readonly fb = inject(FormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly dialog = inject(MatDialog);
  private readonly dialogRef = inject(MatDialogRef<AdminAccountForm>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly language = inject(Language);

  private readonly accountsService = inject(UserAccountsService);
  private readonly currentUser = inject(User);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);

  // Optional data passed by the page (userId in edit mode).
  private readonly dialogData =
    inject<AdminAccountFormData>(MAT_DIALOG_DATA, { optional: true });

  // The direction is set once on <html> by the Language service;
  // here we only need to know which name to show (Arabic or English).
  readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  // Id of the account being edited, or null when adding a new one.
  readonly userId = signal<number | null>(
    this.dialogData?.userId ?? null
  );

  // True when the form edits an existing account.
  readonly isEditMode = signal(!!this.dialogData?.userId);

  // True while the account is being loaded in edit mode.
  readonly isLoading = signal(false);

  // True while the form is being saved.
  readonly isSubmitting = signal(false);

  // Loading the account failed (edit): shown in a state card with Retry.
  readonly loadError = signal('');

  // Not an Admin or Assistant Principal: loading again changes nothing.
  readonly isOtherAccount = signal(false);

  // A problem found before sending (invalid id): shown above the footer.
  readonly errorMessage = signal('');

  // The account as it came from GET (edit mode).
  readonly account = signal<UserAccount | null>(null);

  // Edit header line: the name in the UI language · the role.
  readonly accountName = computed(() => {
    const account = this.account();

    return account ? getFullName(account, this.isArabic()) : '';
  });

  // The Admin's own password is changed from the navbar, not reset.
  readonly isOwnAccount = computed(() =>
    this.userId() === this.currentUser.user()?.userId
  );

  readonly accountRoleKey = computed(() => {
    const account = this.account();

    return account ? getRoleTranslationKey(account.role) : '';
  });

  // "N fields need fixing" next to the buttons, after a save with errors.
  readonly submitAttempted = signal(false);
  readonly invalidCount = signal(0);

  readonly invalidCountKey = computed(() => {
    const count = this.invalidCount();

    if (count === 1) return 'ADMIN_ACCOUNTS.FORM.ERRORS_COUNT.ONE';
    if (count === 2) return 'ADMIN_ACCOUNTS.FORM.ERRORS_COUNT.TWO';
    if (count <= 10) return 'ADMIN_ACCOUNTS.FORM.ERRORS_COUNT.FEW';

    return 'ADMIN_ACCOUNTS.FORM.ERRORS_COUNT.MANY';
  });

  // The discard question is open (so a second Esc does not open another).
  private isConfirmingClose = false;


  readonly accountForm = this.fb.nonNullable.group({
    role: this.fb.control<UserRole | null>(null, Validators.required),

    firstNameAr: ['', [nameValidator, Validators.pattern(ARABIC_NAME)]],
    fatherNameAr: ['', [nameValidator, Validators.pattern(ARABIC_NAME)]],
    grandFatherNameAr: ['', [nameValidator, Validators.pattern(ARABIC_NAME)]],
    familyNameAr: ['', [nameValidator, Validators.pattern(ARABIC_NAME)]],

    firstNameEn: ['', [nameValidator, Validators.pattern(ENGLISH_NAME)]],
    fatherNameEn: ['', [nameValidator, Validators.pattern(ENGLISH_NAME)]],
    grandFatherNameEn: ['', [nameValidator, Validators.pattern(ENGLISH_NAME)]],
    familyNameEn: ['', [nameValidator, Validators.pattern(ENGLISH_NAME)]],

    loginId: ['', [Validators.required, Validators.minLength(LOGIN_ID_MIN_LENGTH)]],

    temporaryPassword: ['', [Validators.required, Validators.minLength(PASSWORD_MIN_LENGTH)]],

    phoneNumber: ['', [
      Validators.required,
      digitsOnlyValidator,
      Validators.minLength(PHONE_LENGTH),
      Validators.maxLength(PHONE_LENGTH)
    ]]
  });


  constructor() {
    this.setUpClosing();

    // Keep the error count up to date while the user fixes the fields.
    this.accountForm.statusChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.invalidCount.set(this.countInvalid()));

    this.restartClearedFields();

    if (this.isEditMode()) {
      // The role and the password are not edited here, so they are not
      // required in edit mode.
      for (const control of [
        this.accountForm.controls.role,
        this.accountForm.controls.temporaryPassword
      ]) {
        control.clearValidators();
        control.updateValueAndValidity();
      }

      this.loadAccount();
    }
  }


  // =========================
  // Closing
  // =========================

  // Backdrop click and Esc do not close the dialog by themselves:
  // they go through requestClose(), which asks first when something changed.
  private setUpClosing(): void {
    this.dialogRef.disableClose = true;

    this.dialogRef
      .backdropClick()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.requestClose());

    this.dialogRef
      .keydownEvents()
      .pipe(
        filter(event => event.key === 'Escape'),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(event => {
        event.preventDefault();
        this.requestClose();
      });
  }


  // ✕, Cancel, backdrop click and Esc.
  requestClose(): void {
    this.confirmDiscard().subscribe(canClose => {
      if (canClose) {
        this.dialogRef.close();
      }
    });
  }


  // May the form close now?
  //   - true straight away when nothing was changed
  //   - otherwise asks "Discard changes?": true on "Discard changes"
  //   - false while saving, or while the question is already open
  // It does not close the dialog itself: requestClose() does, and
  // admin-accounts-page does after "Back" took ?form / ?edit out of the URL.
  confirmDiscard(): Observable<boolean> {
    if (this.isSubmitting() || this.isConfirmingClose) {
      return of(false);
    }

    if (!this.accountForm.dirty) {
      return of(true);
    }

    this.isConfirmingClose = true;

    return this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        data: {
          icon: 'edit_note',
          titleKey: 'ADMIN_ACCOUNTS.FORM.DISCARD.TITLE',
          messageKey: 'ADMIN_ACCOUNTS.FORM.DISCARD.MESSAGE',
          confirmKey: 'ADMIN_ACCOUNTS.FORM.DISCARD.CONFIRM',
          tone: 'danger',
        },
      })
      .afterClosed()
      .pipe(
        tap(() => (this.isConfirmingClose = false)),
        map(confirmed => confirmed === true)
      );
  }


  // Refresh, closing the tab, or typing another address while something
  // was changed: the browser asks "Leave site?" first. The text is the
  // browser's own, in its language; a page cannot change it.
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.accountForm.dirty) {
      event.preventDefault();

      // Older browsers ask only when returnValue is set.
      event.returnValue = '';
    }
  }


  // =========================
  // Edit: load the account
  // =========================

  loadAccount(): void {
    const id = this.userId();

    if (!id) {
      return;
    }

    this.isLoading.set(true);
    this.loadError.set('');

    this.accountsService
      .getUser(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          if (!response.success || !response.data) {
            this.loadError.set(
              this.apiMessageService.getMessage(response) ||
              'ADMIN_ACCOUNTS.FORM.ERROR.LOAD_FAILED'
            );

            this.isLoading.set(false);
            return;
          }

          const account = response.data;

          // A link with the id of a teacher, a student or a parent:
          // their accounts are edited on their own pages.
          if (!ROLES.some(role => role.value === account.role)) {
            this.isOtherAccount.set(true);
            this.loadError.set('ADMIN_ACCOUNTS.FORM.ERROR.NOT_ADMIN_ACCOUNT');
            this.isLoading.set(false);
            return;
          }

          this.account.set(account);

          this.accountForm.patchValue({
            firstNameAr: account.firstNameAr,
            fatherNameAr: account.fatherNameAr,
            grandFatherNameAr: account.grandFatherNameAr,
            familyNameAr: account.familyNameAr,

            firstNameEn: account.firstNameEn,
            fatherNameEn: account.fatherNameEn,
            grandFatherNameEn: account.grandFatherNameEn,
            familyNameEn: account.familyNameEn,

            loginId: account.loginId,
            phoneNumber: account.phoneNumber
          });

          this.isLoading.set(false);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load account:', error);

          this.loadError.set('ADMIN_ACCOUNTS.FORM.ERROR.LOAD_FAILED');
          this.isLoading.set(false);
        }
      });
  }


  // =========================
  // Temporary password (add only)
  // =========================

  // Fills the field with a password like Abc-4def-g7 (11 characters,
  // backend: 8 to 100, no other rules). The field stays editable by hand.
  generatePassword(): void {
    const control = this.accountForm.controls.temporaryPassword;

    control.setValue(generateTempPassword());
    control.markAsDirty();
    control.markAsTouched();
  }


  // =========================
  // Phone number
  // =========================

  // Arabic digits become English ones while typing or pasting
  // (٠٧٩ → 079), so the user never sees an error for typing them,
  // and the backend still gets English digits only.
  onPhoneInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const converted = toEnglishDigits(input.value);

    if (converted === input.value) {
      return;
    }

    // Same length, so the cursor stays where the user is typing.
    const cursor = input.selectionStart;

    input.value = converted;
    input.setSelectionRange(cursor, cursor);

    this.accountForm.controls.phoneNumber.setValue(converted);
  }


  // =========================
  // Save
  // =========================

  onSubmit(): void {
    // The button keeps its colour while saving, so guard here instead.
    if (this.isSubmitting()) {
      return;
    }

    this.errorMessage.set('');

    if (this.accountForm.invalid) {
      this.accountForm.markAllAsTouched();

      this.submitAttempted.set(true);
      this.invalidCount.set(this.countInvalid());

      this.focusFirstInvalid();
      return;
    }

    this.isSubmitting.set(true);

    if (this.isEditMode()) {
      this.updateAccount();
    } else {
      this.createAccount();
    }
  }


  // The body shared by POST and PUT.
  // Names are sent without spaces at the start and end.
  private buildRequest(): UpdateUserRequest {
    const formValue = this.accountForm.getRawValue();

    return {
      firstNameAr: formValue.firstNameAr.trim(),
      fatherNameAr: formValue.fatherNameAr.trim(),
      grandFatherNameAr: formValue.grandFatherNameAr.trim(),
      familyNameAr: formValue.familyNameAr.trim(),

      firstNameEn: formValue.firstNameEn.trim(),
      fatherNameEn: formValue.fatherNameEn.trim(),
      grandFatherNameEn: formValue.grandFatherNameEn.trim(),
      familyNameEn: formValue.familyNameEn.trim(),

      loginId: formValue.loginId,
      phoneNumber: formValue.phoneNumber
    };
  }


  // Creates the account (POST /api/auth/createUser).
  private createAccount(): void {
    const { role, temporaryPassword } = this.accountForm.getRawValue();

    // Never null here: the role is required, and the form is valid.
    if (role === null) {
      return;
    }

    this.accountsService
      .createUser({ ...this.buildRequest(), role, temporaryPassword })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          this.isSubmitting.set(false);

          if (!response.success) {
            this.actionResult.show('error', this.apiMessageService.getMessage(response));
            return;
          }

          // admin-accounts-page shows the backend message once ?form / ?edit
          // is out of the URL: going "Back" over that step would close
          // a message opened now.
          this.dialogRef.close({
            success: true,
            action: 'created',
            message: this.apiMessageService.getMessage(response)
          } satisfies AdminAccountFormResult);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to create account:', error);

          this.isSubmitting.set(false);

          if (this.markLoginIdTaken(error)) {
            return;
          }

          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        }
      });
  }


  // Edits an existing account (PUT /api/users/{userId}).
  // The edit body is the same as creation without the password.
  private updateAccount(): void {
    const id = this.userId();

    if (!id) {
      this.errorMessage.set('ADMIN_ACCOUNTS.FORM.ERROR.INVALID_ID');
      this.isSubmitting.set(false);
      return;
    }

    const request = this.buildRequest();

    this.accountsService
      .updateUser(id, request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          this.isSubmitting.set(false);

          if (!response.success) {
            this.actionResult.show('error', this.apiMessageService.getMessage(response));
            return;
          }

          this.refreshCurrentUser(id, request);

          this.dialogRef.close({
            success: true,
            action: 'updated',
            message: this.apiMessageService.getMessage(response)
          } satisfies AdminAccountFormResult);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to update account:', error);

          this.isSubmitting.set(false);

          if (this.markLoginIdTaken(error)) {
            return;
          }

          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        }
      });
  }


  // The Admin edited their own account: the name in the navbar and in the
  // profile comes from the login, so it is updated here too.
  private refreshCurrentUser(userId: number, request: UpdateUserRequest): void {
    const user = this.currentUser.getUser();

    if (user?.userId === userId) {
      this.currentUser.setUser({ ...user, ...request });
    }
  }


  // =========================
  // Errors
  // =========================

  // The login ID belongs to someone else: its field turns red with the
  // reason under it, until it is changed, and gets the focus. There is no
  // message in a dialog then: it would say the same thing twice.
  // false: another error, for the dialog.
  private markLoginIdTaken(error: HttpErrorResponse): boolean {
    if (!isLoginIdTaken(error)) {
      return false;
    }

    this.submitAttempted.set(true);
    this.accountForm.controls.loginId.setErrors({ taken: true });

    const field = this.host.nativeElement
      .querySelector<HTMLElement>('input[formControlName="loginId"]');

    field?.focus();
    field?.scrollIntoView({ block: 'center', behavior: 'smooth' });

    return true;
  }


  // Fields that are still wrong.
  private countInvalid(): number {
    return Object.values(this.accountForm.controls)
      .filter(control => control.invalid)
      .length;
  }


  // The first wrong field in the order it is shown, so the user starts there.
  private focusFirstInvalid(): void {
    const field = this.host.nativeElement.querySelector<HTMLElement>(
      'input.ng-invalid'
    );

    field?.focus();
    field?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }


  // When a field shows its error (the same as the teacher form):
  //   - a wrong kind of character (English letters in an Arabic name,
  //     Arabic letters in an English one, a letter in the phone number)
  //     shows at once, while typing
  //   - a length error (2 letters in a name, 3 in the login ID, 8 in the
  //     password, 10 digits in the phone) shows when the user leaves the field
  //   - an empty field says "required" only after pressing Add / Save,
  //     so just moving through the fields never shows an error
  //   - after pressing the button every error shows, and each one goes
  //     away as soon as its field is fixed
  isFieldInvalid(fieldName: FieldName): boolean {
    const control = this.accountForm.controls[fieldName];

    if (!control.invalid) {
      return false;
    }

    if (this.submitAttempted()) {
      return true;
    }

    if (control.hasError('pattern') || control.hasError('digitsOnly') || control.hasError('taken')) {
      return true;
    }

    return control.touched && control.value.trim() !== '';
  }


  // Clearing a field starts it over: it goes back to "not touched", so
  // typing again ("أ") shows the length error only when the user leaves
  // the field, like the first time.
  // After pressing Add / Save this does not matter: submitAttempted shows
  // every error until it is fixed.
  private restartClearedFields(): void {
    const { role, ...textFields } = this.accountForm.controls;

    for (const control of Object.values(textFields)) {
      control.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(value => {
          if (value.trim() === '') {
            control.markAsUntouched();
          }
        });
    }
  }


  // The id of a field's error line, for aria-describedby.
  describedBy(fieldName: string, hasHelp = false): string | null {
    if (this.isFieldInvalid(fieldName as FieldName)) {
      return `af-${fieldName}-error`;
    }

    return hasHelp ? `af-${fieldName}-help` : null;
  }


  // The role has no "wrong" value: it is only missing, after pressing Add.
  isRoleInvalid(): boolean {
    return this.submitAttempted() && this.accountForm.controls.role.invalid;
  }


  // Name rows: the form control of a name part in one language.
  nameControl(part: NamePart, lang: 'Ar' | 'En'): FieldName {
    return `${part}${lang}` as FieldName;
  }
}
