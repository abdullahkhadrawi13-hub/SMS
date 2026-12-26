import { Component, computed, inject, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';

import { TranslatePipe } from '@ngx-translate/core';

import { UserAccount } from '../../../../core/models/user-account';
import { getRoleTranslationKey } from '../../../../core/models/user-role';
import { Language } from '../../../../core/services/language';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { MenuBackClose } from '../../../../shared/directives/menu-back-close';
import {
  getAvatarTone,
  getFullName,
  getInitials,
  getShortName
} from '../../../../shared/utils/person-name';


// The accounts of the Admins and Assistant Principals: a table, or a
// two-line list on the phone. No pages and no search: a school has a few.
//
// The Admin's own row has a "You" tag and only "Edit": the API refuses to
// deactivate your own account, and your own password is changed from the
// user menu of the navbar.
@Component({
  selector: 'app-admin-accounts-table',
  imports: [
    NgTemplateOutlet,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    MatTableModule,
    MenuBackClose,
    TranslatePipe,
    StatusBadge
  ],
  // The look is the shared "Data table" (styles/data-table.css).
  templateUrl: './admin-accounts-table.html',
  styleUrl: './admin-accounts-table.css'
})
export class AdminAccountsTable {

  private readonly language = inject(Language);

  readonly accounts = input.required<UserAccount[]>();
  readonly currentUserId = input<number | null>(null);

  // The list is loading again: the old rows stay, with a thin bar on top.
  readonly isRefreshing = input(false);

  // Under 720px: the two-line list instead of the table.
  readonly isPhone = input(false);

  readonly editAccount = output<number>();
  readonly resetPassword = output<UserAccount>();
  readonly toggleStatus = output<UserAccount>();

  readonly displayedColumns = [
    'name',
    'role',
    'loginId',
    'phoneNumber',
    'status',
    'actions'
  ];

  readonly rows = computed(() => {

    const isArabic = this.language.currentDirection() === 'rtl';

    return this.accounts().map(account => ({
      ...account,
      isMe: account.userId === this.currentUserId(),
      fullName: getFullName(account, isArabic),
      shortName: getShortName(account, isArabic),
      initials: getInitials(account, isArabic),
      avatarTone: getAvatarTone(account.userId),
      roleKey: getRoleTranslationKey(account.role)
    }));
  });
}
