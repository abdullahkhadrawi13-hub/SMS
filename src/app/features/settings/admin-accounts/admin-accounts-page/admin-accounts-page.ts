import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { BreakpointObserver } from '@angular/cdk/layout';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

import { Subscription, forkJoin } from 'rxjs';

import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { PHONE_QUERY } from '../../../../layouts/dashboard-layout/dashboard-layout';

import { UserAccount } from '../../../../core/models/user-account';
import { UserRole } from '../../../../core/models/user-role';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { Permissions } from '../../../../core/services/permissions';
import { User } from '../../../../core/services/user';
import { UserAccountsService } from '../../../../core/services/user-accounts';
import {
  ConfirmDialog,
  ConfirmDialogData
} from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import {
  ResetPasswordDialog,
  ResetPasswordDialogData,
  ResetPasswordResult
} from '../../../../shared/components/reset-password-dialog/reset-password-dialog';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { ActionResult } from '../../../../shared/services/action-result';
import { formInUrl } from '../../../../shared/utils/form-in-url';
import { getAvatarTone, getShortName } from '../../../../shared/utils/person-name';
import { AdminAccountForm, AdminAccountFormResult } from '../admin-account-form/admin-account-form';
import { AdminAccountsTable } from '../admin-accounts-table/admin-accounts-table';


// Settings → Admin accounts (Admin only): the accounts of the Admins and
// Assistant Principals. Teachers, students and parents have their own pages.
//
// The API filters by one role at a time, so the list is two requests:
//   GET /api/users?role=0   +   GET /api/users?role=1
//
// The add / edit form is in the URL (?form=new, ?edit=5), like the
// teachers page (shared/utils/form-in-url.ts).
@Component({
  selector: 'app-admin-accounts-page',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    TranslatePipe,
    PageHeader,
    StateCard,
    AdminAccountsTable
  ],
  templateUrl: './admin-accounts-page.html'
})
export class AdminAccountsPage {

  private readonly accountsService = inject(UserAccountsService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly permissions = inject(Permissions);
  private readonly user = inject(User);
  private readonly language = inject(Language);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);

  readonly currentUserId = computed(() => this.user.user()?.userId ?? null);

  // The Admins first, then the Assistant Principals.
  readonly accounts = signal<UserAccount[]>([]);

  readonly isLoading = signal(false);
  readonly errorMessage = signal('');
  readonly errorRetryable = signal(true);

  // true when the screen is narrower than 720px (same as the layout).
  readonly isPhone = signal(this.breakpoints.isMatched(PHONE_QUERY));

  private request?: Subscription;

  readonly form = formInUrl({
    component: AdminAccountForm,
    historyId: 'admin-account-form',
    stepKey: 'adminAccountForm',
    data: userId => userId !== undefined ? { userId } : undefined,
    canOpen: () => this.permissions.canManageAdminAccounts(),

    // Saved: reload the list and show the backend message.
    closed: (result?: AdminAccountFormResult) => {
      if (result?.success) {
        this.load();
        this.actionResult.show('success', result.message);
      }
    }
  });


  constructor() {

    this.load();

    this.breakpoints
      .observe(PHONE_QUERY)
      .pipe(takeUntilDestroyed())
      .subscribe(result => this.isPhone.set(result.matches));

    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe(params => this.form.syncWithUrl(params));
  }


  load(): void {

    this.request?.unsubscribe();

    this.isLoading.set(true);
    this.errorMessage.set('');

    this.request = forkJoin([
      this.accountsService.getUsersByRole(UserRole.Admin),
      this.accountsService.getUsersByRole(UserRole.AssistantPrincipal)
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: responses => {

          this.isLoading.set(false);

          const failed = responses.find(response => !response.success);

          if (failed) {
            this.errorMessage.set(this.apiMessageService.getMessage(failed));
            return;
          }

          this.accounts.set(responses.flatMap(response => response.data.items));
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the admin accounts:', error);

          this.isLoading.set(false);
          this.errorMessage.set(this.apiMessageService.getErrorMessage(error));
          this.errorRetryable.set(this.apiMessageService.canRetry(error));
        }
      });
  }


  // The same dialog as the students, teachers and parents pages.
  // Nothing in the list changes, so no reload after it.
  openResetPassword(account: UserAccount): void {

    this.dialog.open<ResetPasswordDialog, ResetPasswordDialogData, ResetPasswordResult>(
      ResetPasswordDialog,
      {
        width: '520px',
        maxWidth: '95vw',
        maxHeight: '90vh',
        // Shared dialog panel (styles.css): full screen on the phone
        panelClass: 'form-dialog',
        data: {
          user: account,
          // The same avatar colour as the table row
          avatarTone: getAvatarTone(account.userId),
          detail: {
            labelKey: 'ADMIN_ACCOUNTS.TABLE.PHONE',
            value: account.phoneNumber
          }
        }
      }
    );
  }


  // Deactivating asks first: it signs the person out at once.
  // Activating does not, it takes nothing from anybody.
  toggleStatus(account: UserAccount): void {

    if (!account.isActive) {
      this.updateStatus(account);
      return;
    }

    const isArabic = this.language.currentDirection() === 'rtl';

    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        direction: this.language.currentDirection(),
        data: {
          icon: 'person_off',
          titleKey: 'ADMIN_ACCOUNTS.DEACTIVATE_CONFIRM.TITLE',
          titleParams: { name: getShortName(account, isArabic) },
          messageKey: 'ADMIN_ACCOUNTS.DEACTIVATE_CONFIRM.MESSAGE',
          confirmKey: 'ADMIN_ACCOUNTS.DEACTIVATE_CONFIRM.CONFIRM',
          tone: 'warn'
        }
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(confirmed => {
        if (confirmed) {
          this.updateStatus(account);
        }
      });
  }


  // PUT /api/users/{userId}/status
  private updateStatus(account: UserAccount): void {

    this.accountsService
      .updateUserStatus(account.userId, !account.isActive)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {

          if (!response.success) {
            this.actionResult.show('error', this.apiMessageService.getMessage(response));
            return;
          }

          this.load();
          this.actionResult.show('success', this.apiMessageService.getMessage(response));
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to update the account status:', error);

          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        }
      });
  }
}
