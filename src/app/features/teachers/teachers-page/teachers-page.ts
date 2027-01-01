import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ActivatedRoute } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';

import { Subject, Subscription, debounceTime } from 'rxjs';

import { TranslatePipe } from '@ngx-translate/core';

import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { PageEvent } from '@angular/material/paginator';

import { PHONE_QUERY } from '../../../layouts/dashboard-layout/dashboard-layout';

import { TeachersService } from '../../../core/services/teachers';
import { ApiMessageService } from '../../../core/services/api-message';
import { Permissions } from '../../../core/services/permissions';
import { ActionResult } from '../../../shared/services/action-result';
import { TeacherListDto } from '../../../core/models/teacher';

import { pluralKey } from '../../../shared/utils/plural';
import { listUrlState } from '../../../shared/utils/list-url-state';
import { formInUrl } from '../../../shared/utils/form-in-url';

import { SearchField } from '../../../shared/components/search-field/search-field';
import {
  ResetPasswordDialog,
  ResetPasswordDialogData,
  ResetPasswordResult
} from '../../../shared/components/reset-password-dialog/reset-password-dialog';

import { TeacherHeader } from '../teacher-header/teacher-header';
import {
  TeacherFilter,
  TeacherFilterValues,
  EMPTY_TEACHER_FILTER
} from '../teacher-filter/teacher-filter';
import { TeacherTable } from '../teacher-table/teacher-table';
import { TeacherForm, TeacherFormResult } from '../teacher-form/teacher-form';
import { TeacherDetails, TeacherDetailsDialogData, TeacherDetailsResult } from '../teacher-details/teacher-details';
import { getAvatarTone } from '../../../shared/utils/person-name';


// How long the search waits after the last key before reloading the list.
const SEARCH_DEBOUNCE_MS = 400;



// The teachers list (navy & gold, 11 Nov 2026). It works like the
// students list:
//   - the search reloads by itself 400ms after the last key
//   - the filter (account status) is next to the search and is applied
//     straight away
//   - the search, the filter and the page are kept in the URL
//   - the add / edit form is in the URL too (?form=new, ?edit=5),
//     so the browser's "Back" closes it and stays on the list
// The look is the shared "List page" in styles.css (.list-area, .list-toolbar…).
@Component({
  selector: 'app-teachers-page',
  imports: [
    TeacherHeader,
    SearchField,
    TeacherFilter,
    TeacherTable,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    TranslatePipe,
  ],
  templateUrl: './teachers-page.html',
})
export class TeachersPage {

  // Service used to communicate with the Teachers API.
  private readonly teachersService = inject(TeachersService);

  // Used to stop pending requests when the page is destroyed.
  private readonly destroyRef = inject(DestroyRef);

  // Opens the teacher dialogs (form, details, reset password).
  private readonly dialog = inject(MatDialog);

  private readonly route = inject(ActivatedRoute);

  // Picks the Arabic or English message from an API response.
  private readonly apiMessageService = inject(ApiMessageService);

  // Shows the success / error result dialog after an action.
  private readonly actionResult = inject(ActionResult);

  // Says what the current user is allowed to do.
  private readonly permissions = inject(Permissions);


  // Only the Admin can add, edit, activate or deactivate teachers.
  // The Assistant Principal can only read.
  readonly canManage = this.permissions.canManageTeachers;


  // Teachers of the current page.
  readonly teachers = signal<TeacherListDto[]>([]);

  // Total number of teachers matching the current search and filter.
  readonly totalCount = signal(0);

  // The search, the filter and the page, kept in the URL
  // (shared/utils/list-url-state.ts).
  readonly list = listUrlState({ isActive: 'boolean' });

  // Current page number (1-based, like the API).
  readonly pageNumber = this.list.pageNumber;

  // Current number of rows displayed per page.
  readonly pageSize = this.list.pageSize;

  // Current search text.
  readonly search = this.list.search;

  // The account status filter: undefined = all.
  readonly statusFilter = this.list.filters.isActive;

  // Indicates whether the list is currently loading.
  readonly isLoading = signal(false);

  // Error message (API message or translation key) shown instead of the table.
  readonly errorMessage = signal('');

  // Did the last loaded list use a search or a filter?
  // Chooses the empty message: "no match" or "no teachers yet".
  readonly hasQuery = signal(false);

  // The list has loaded at least once with no error:
  // the number of results shows only then (not "0 teachers" while loading).
  readonly hasLoaded = signal(false);

  // The number under the search: the matching teachers of the last
  // loaded list. null without a search or filter (the total is in the
  // pagination under the table), while loading the first time, or on error.
  readonly resultCount = computed(() =>
    this.hasLoaded() && !this.errorMessage() && this.hasQuery()
      ? this.totalCount()
      : null
  );

  // Its translation key, with the right Arabic plural form
  // ("معلم واحد يطابق البحث"، "3 معلمين يطابقون البحث"، ...).
  readonly resultsKey = computed(() => {
    const count = this.resultCount();

    return count === null ? null : pluralKey('TEACHERS.COUNT.MATCHING', count);
  });


  // ===== Phone: the filter opens under the search =====

  private readonly breakpoints = inject(BreakpointObserver);

  // true when the screen is narrower than 720px (same as the layout).
  readonly isPhone = signal(this.breakpoints.isMatched(PHONE_QUERY));

  // The "Filter" button on the phone opens or closes the filter list.
  readonly filtersOpen = signal(false);

  // How many filters are on (the number on the phone's "Filter" button).
  readonly activeFilterCount = this.list.activeFilterCount;


  // ===== Search while typing =====

  // Every key typed in the search field.
  private readonly searchTyping = new Subject<string>();

  // The search text of the last request, so the same text is not sent twice
  // (Enter, then the 400ms timer for the same text).
  private lastSearch = '';

  // The request in progress: a newer one cancels it,
  // so an old answer never replaces a newer list.
  private loadSubscription?: Subscription;


  // ===== Add / edit form in the URL =====
  // /teachers?form=new   the add form
  // /teachers?edit=5     the edit form of teacher 5
  // "Back" closes it (after "Discard changes?"), a refresh or a link
  // opens it again (shared/utils/form-in-url.ts).

  private readonly form = formInUrl({
    component: TeacherForm,
    historyId: 'teacher-form',
    stepKey: 'teacherForm',
    data: teacherId => teacherId !== undefined ? { teacherId } : undefined,
    canOpen: () => this.canManage(),

    // Saved: reload the list and show the backend message.
    closed: (result?: TeacherFormResult) => {
      if (result?.success) {
        this.loadTeachers();
        this.actionResult.show('success', result.message);
      }
    }
  });


  constructor() {

    // Restore the search, filter and page from the URL (e.g. after a refresh).
    this.list.readFromUrl();

    this.loadTeachers();

    // Search by itself 400ms after the user stops typing.
    this.searchTyping
      .pipe(
        debounceTime(SEARCH_DEBOUNCE_MS),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        if (this.search().trim() !== this.lastSearch) {
          this.onSearch();
        }
      });

    this.breakpoints
      .observe(PHONE_QUERY)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => this.isPhone.set(result.matches));

    // Opened from a link that already has the filter: show it on the phone too.
    this.filtersOpen.set(this.activeFilterCount() > 0);

    // The list (page, filter, search) and the add / edit form
    // (?form=new, ?edit=12) follow the URL, also on "Back" / "Forward".
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        if (this.list.syncWithUrl(params)) {
          this.loadTeachers();
        }

        this.form.syncWithUrl(params);
      });

  }


  // Loads teachers using the current page, search and filter values.
  loadTeachers(addStep = false): void {

    this.list.writeToUrl(addStep);

    this.lastSearch = this.search().trim();

    this.loadSubscription?.unsubscribe();

    this.isLoading.set(true);
    this.errorMessage.set('');

    const hasQuery = this.list.hasSearchOrFilter();

    this.loadSubscription = this.teachersService
      .getTeachers(
        this.pageNumber(),
        this.pageSize(),
        this.search(),
        this.statusFilter()
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {

          if (!response.success) {
            this.teachers.set([]);
            this.totalCount.set(0);

            this.errorMessage.set(
              this.apiMessageService.getMessage(response)
            );

            this.isLoading.set(false);
            return;
          }

          const data = response.data;

          // If the current page came back empty and it is not the first page
          // (for example after deactivating its last teacher under a filter),
          // go one page back and reload.
          if (data.items.length === 0 && data.pageNumber > 1) {
            this.pageNumber.set(data.pageNumber - 1);
            this.loadTeachers();
            return;
          }

          this.teachers.set(data.items);
          this.totalCount.set(data.totalCount);

          this.hasQuery.set(hasQuery);
          this.hasLoaded.set(true);

          this.pageNumber.set(data.pageNumber);
          this.pageSize.set(data.pageSize);

          this.isLoading.set(false);
        },

        error: (error: HttpErrorResponse) => {

          console.error('Failed to load teachers:', error);

          this.teachers.set([]);
          this.totalCount.set(0);

          this.errorMessage.set('TEACHERS.ERROR.LOAD_FAILED');

          this.isLoading.set(false);
        },
      });
  }


  // Enter in the search field, or 400ms after the last key.
  onSearch(): void {

    this.pageNumber.set(1);

    this.loadTeachers();
  }


  // The ✕ button of the search field.
  clearSearch(): void {

    this.search.set('');
    this.pageNumber.set(1);

    this.loadTeachers();
  }


  // A key was typed: the list reloads 400ms after the last one.
  onSearchTyping(value: string): void {

    this.searchTyping.next(value);
  }


  // Handles paginator changes and reloads the requested page.
  onPageChange(event: PageEvent): void {

    this.pageNumber.set(event.pageIndex + 1);
    this.pageSize.set(event.pageSize);

    this.loadTeachers(true);
  }


  // The filter changed in the search row: applied straight away.
  onFilterChange(values: TeacherFilterValues): void {

    this.statusFilter.set(values.isActive ?? undefined);

    this.pageNumber.set(1);

    this.loadTeachers(true);
  }


  // "Clear filters" next to the number of results: the list back to "All".
  // The search text stays (it has its own ✕).
  clearFilters(): void {

    this.onFilterChange({ ...EMPTY_TEACHER_FILTER });
  }


  toggleFilters(): void {

    this.filtersOpen.update(open => !open);
  }


  // Opens the teacher details dialog (GET /api/teachers/{teacherId}).
  openTeacherDetails(teacherId: number): void {

    this.dialog
      .open<TeacherDetails, TeacherDetailsDialogData, TeacherDetailsResult>(TeacherDetails, {
        width: '760px',
        maxWidth: '95vw',
        maxHeight: '90vh',
        // Shared dialog panel (styles.css): full screen on the phone
        panelClass: 'form-dialog',
        data: { teacherId },
      })
      // beforeClosed: the form is in the URL before DialogHistory takes the
      // step of this dialog out, as with a ⋮ menu item.
      .beforeClosed()
      .subscribe(result => {
        if (result?.edit) {
          this.openEditTeacher(teacherId);
        }
      });
  }


  // The buttons only put the form in the URL (a new "Back" step);
  // the form opens from there.
  openAddTeacher(): void {

    this.form.openNew();
  }


  openEditTeacher(teacherId: number): void {

    this.form.openEdit(teacherId);
  }


  // Opens "Reset password" (POST /api/users/{userId}/reset-password).
  // Nothing in the list changes, so no reload after it.
  openResetPassword(teacher: TeacherListDto): void {

    this.dialog.open<ResetPasswordDialog, ResetPasswordDialogData, ResetPasswordResult>(
      ResetPasswordDialog,
      {
        width: '520px',
        maxWidth: '95vw',
        maxHeight: '90vh',
        // Shared dialog panel (styles.css): full screen on the phone
        panelClass: 'form-dialog',
        data: {
          user: teacher,
          // The same avatar colour as the table row
          avatarTone: getAvatarTone(teacher.teacherId),
          detail: {
            labelKey: 'TEACHERS.TABLE.TEACHER_NUMBER',
            value: teacher.teacherNumber
          }
        }
      }
    );
  }


  // Activates or deactivates a teacher (PATCH /api/teachers/{teacherId}/status).
  toggleTeacherStatus(teacher: TeacherListDto): void {

    this.teachersService
      .updateTeacherStatus(
        teacher.teacherId,
        !teacher.isActive
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {

          if (!response.success) {
            this.actionResult.show(
              'error',
              this.apiMessageService.getMessage(response)
            );
            return;
          }

          this.loadTeachers();

          this.actionResult.show(
            'success',
            this.apiMessageService.getMessage(response)
          );
        },

        error: (error: HttpErrorResponse) => {

          console.error('Failed to update teacher status:', error);

          this.actionResult.show(
            'error',
            this.apiMessageService.getErrorMessage(error)
          );
        },
      });
  }


  // Reloads the list after a failed request.
  retry(): void {
    this.loadTeachers();
  }
}
