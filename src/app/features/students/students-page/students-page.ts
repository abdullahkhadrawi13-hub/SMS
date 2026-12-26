import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { BreakpointObserver } from '@angular/cdk/layout';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { PageEvent } from '@angular/material/paginator';

import { MatDialog, MatDialogModule } from '@angular/material/dialog';

import { ActivatedRoute, Router } from '@angular/router';

import { TranslatePipe } from '@ngx-translate/core';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Subject, Subscription, debounceTime } from 'rxjs';

import { PHONE_QUERY } from '../../../layouts/dashboard-layout/dashboard-layout';

import { Students } from '../../../core/services/students';
import { PagedResult } from '../../../core/models/paged-result';

import { ApiMessageService } from '../../../core/services/api-message';
import { Permissions } from '../../../core/services/permissions';
import { ActionResult } from '../../../shared/services/action-result';

import { Student } from '../../../core/models/student';

import { StudentsForm, StudentFormResult } from '../students-form/students-form';

import {
  StudentsFilter,
  StudentFilterValues,
  EMPTY_STUDENT_FILTER
} from '../students-filter/students-filter';

import { pluralKey } from '../../../shared/utils/plural';
import { listUrlState } from '../../../shared/utils/list-url-state';
import { formInUrl } from '../../../shared/utils/form-in-url';

// How long the search waits after the last key before reloading the list.
const SEARCH_DEBOUNCE_MS = 400;

import { StudentsHeader } from '../students-header/students-header';
import { SearchField } from '../../../shared/components/search-field/search-field';
import { StudentsTable } from '../students-table/students-table';

import {
  ResetPasswordDialog,
  ResetPasswordDialogData,
  ResetPasswordResult
} from '../../../shared/components/reset-password-dialog/reset-password-dialog';
import {
  StudentStatusDialog,
  StudentStatusDialogData,
  StudentStatusDialogResult
} from '../student-status-dialog/student-status-dialog';
import { getAvatarTone } from '../../../shared/utils/person-name';



@Component({
  selector: 'app-students-page',

  imports: [
    StudentsHeader,
    SearchField,
    StudentsFilter,
    StudentsTable,

    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    TranslatePipe
  ],

  // The look is the shared "List page" in styles.css (.list-area, .list-toolbar…).
  templateUrl: './students-page.html'
})
export class StudentsPage {

  private readonly studentsService = inject(Students);

  private readonly destroyRef =
    inject(DestroyRef);

  private readonly dialog =
    inject(MatDialog);

  private readonly router = inject(Router);

  private readonly route = inject(ActivatedRoute);

  private readonly apiMessageService =
    inject(ApiMessageService);

  private readonly actionResult = inject(ActionResult);

  // Says what the current user is allowed to do.
  private readonly permissions = inject(Permissions);

  // Only the Admin can add, edit, activate or deactivate students.
  // The Assistant Principal and the teacher can only read.
  readonly canManage = this.permissions.canManageStudents;

  readonly students =
    signal<Student[]>([]);

  readonly totalCount =
    signal(0);

  // The search, the filters and the page, kept in the URL
  // (shared/utils/list-url-state.ts).
  readonly list = listUrlState({
    classId: 'id',
    sectionId: 'id',
    isActive: 'boolean',
    studentStatus: 'studentStatus'
  });

  readonly pageNumber = this.list.pageNumber;

  readonly pageSize = this.list.pageSize;

  readonly search = this.list.search;

  readonly classFilter = this.list.filters.classId;

  readonly sectionFilter = this.list.filters.sectionId;

  readonly statusFilter = this.list.filters.isActive;

  readonly studentStatusFilter = this.list.filters.studentStatus;

  readonly isLoading =
    signal(false);

  readonly errorMessage =
    signal('');

  // Did the last loaded list use a search or a filter?
  // Chooses the empty message: "no match" or "no students yet".
  readonly hasQuery =
    signal(false);

  // The list has loaded at least once with no error:
  // the number of results shows only then (not "0 students" while loading).
  readonly hasLoaded =
    signal(false);

  // The number under the search: the matching students of the last
  // loaded list. null without a search or filter (the total is in the
  // pagination under the table), while loading the first time, or on error.
  readonly resultCount = computed(() =>
    this.hasLoaded() && !this.errorMessage() && this.hasQuery()
      ? this.totalCount()
      : null
  );

  // Its translation key, with the right Arabic plural form
  // ("طالب واحد يطابق البحث"، "3 طلاب يطابقون البحث"، ...).
  readonly resultsKey = computed(() => {
    const count = this.resultCount();

    return count === null ? null : pluralKey('STUDENTS.COUNT.MATCHING', count);
  });


  // ===== Phone: the filters open under the search =====

  private readonly breakpoints = inject(BreakpointObserver);

  // true when the screen is narrower than 720px (same as the layout).
  readonly isPhone = signal(this.breakpoints.isMatched(PHONE_QUERY));

  // The "Filter" button on the phone opens or closes the lists.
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
  // /students?form=new   the add form
  // /students?edit=12    the edit form of student 12
  // "Back" closes it (after "Discard changes?"), a refresh or a link
  // opens it again (shared/utils/form-in-url.ts).

  private readonly form = formInUrl({
    component: StudentsForm,
    historyId: 'students-form',
    stepKey: 'studentForm',
    data: studentId => studentId !== undefined ? { studentId } : undefined,
    canOpen: () => this.canManage(),

    // Saved: reload the list and show the backend message.
    closed: (result?: StudentFormResult) => {
      if (result?.success) {
        this.loadStudents();
        this.actionResult.show('success', result.message);
      }
    }
  });


  constructor() {

    // Restore the search, filter and page from the URL
    // (e.g. after "Back" from a student's page, or a refresh).
    this.list.readFromUrl();

    this.loadStudents();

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

    // Opened from a link that already has filters (e.g. "Back" from a
    // student's page): show them on the phone too.
    this.filtersOpen.set(this.activeFilterCount() > 0);

    // The list (page, filter, search) and the add / edit form
    // (?form=new, ?edit=12) follow the URL, also on "Back" / "Forward".
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        if (this.list.syncWithUrl(params)) {
          this.loadStudents();
        }

        this.form.syncWithUrl(params);
      });

  }


  loadStudents(addStep = false): void {

    this.list.writeToUrl(addStep);

    this.lastSearch = this.search().trim();

    this.loadSubscription?.unsubscribe();

    this.isLoading.set(true);

    this.errorMessage.set('');

    const hasQuery = this.list.hasSearchOrFilter();

    this.loadSubscription = this.studentsService
      .getStudents(
        this.pageNumber(),
        this.pageSize(),
        this.search(),
        this.classFilter(),
        this.sectionFilter(),
        this.statusFilter(),
        this.studentStatusFilter()
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({

        next: response => {

          if (!response.success) {

            this.students.set([]);

            this.totalCount.set(0);

            this.errorMessage.set(
              this.apiMessageService.getMessage(response)
            );

            this.isLoading.set(false);

            return;
          }

          const data: PagedResult<Student> = response.data;

          // لو الصفحة الحالية رجعت فاضية وهي مش أول صفحة
          // (مثلاً بعد تعطيل آخر طالب فيها) — ارجع صفحة للوراء وأعد التحميل
          if (data.items.length === 0 && data.pageNumber > 1) {

            this.pageNumber.set(data.pageNumber - 1);

            this.loadStudents();

            return;
          }

          this.students.set(data.items);

          this.totalCount.set(data.totalCount);

          this.hasQuery.set(hasQuery);

          this.hasLoaded.set(true);

          this.pageNumber.set(data.pageNumber);

          this.pageSize.set(data.pageSize);

          this.isLoading.set(false);

        },


        error: (error: HttpErrorResponse) => {

          console.error(
            'Failed to load students:',
            error
          );

          this.students.set([]);

          this.totalCount.set(0);

          this.errorMessage.set(
            'STUDENTS.ERROR.LOAD_FAILED'
          );

          this.isLoading.set(false);

        }

      });

  }


  onSearch(): void {

    this.pageNumber.set(1);

    this.loadStudents();

  }


  clearSearch(): void {

    this.search.set('');

    this.pageNumber.set(1);

    this.loadStudents();

  }


  // A key was typed: the list reloads 400ms after the last one.
  onSearchTyping(value: string): void {

    this.searchTyping.next(value);

  }


  onPageChange(
    event: PageEvent
  ): void {

    this.pageNumber.set(
      event.pageIndex + 1
    );

    this.pageSize.set(
      event.pageSize
    );

    this.loadStudents(true);

  }


  // Opens the student's page (/students/:id).
  // fromStudentsList tells that page that "Back" can return here
  // with the same search, filter and page.
  openStudentDetails(
    studentId: number
  ): void {

    this.router.navigate(['/students', studentId], {
      state: { fromStudentsList: true }
    });

  }


  // The buttons only put the form in the URL (a new "Back" step);
  // the form opens from there.
  openAddStudent(): void {

    this.form.openNew();

  }


  openEditStudent(
    studentId: number
  ): void {

    this.form.openEdit(studentId);

  }


  // A filter changed in the search row: applied straight away.
  onFilterChange(values: StudentFilterValues): void {

    this.classFilter.set(values.classId ?? undefined);
    this.sectionFilter.set(values.sectionId ?? undefined);
    this.statusFilter.set(values.isActive ?? undefined);
    this.studentStatusFilter.set(values.studentStatus ?? undefined);

    this.pageNumber.set(1);

    this.loadStudents(!values.fromUrlFix);

  }


  // "Clear filters" next to the number of results: the lists back
  // to "All". The search text stays (it has its own ✕).
  clearFilters(): void {

    this.onFilterChange({ ...EMPTY_STUDENT_FILTER });

  }


  toggleFilters(): void {

    this.filtersOpen.update(open => !open);

  }


  toggleStudentStatus(
  student: Student
): void {

  const newStatus =
    !student.isActive;


  this.studentsService
    .updateStudentStatus(
      student.studentId,
      newStatus
    )
    .pipe(
      takeUntilDestroyed(this.destroyRef)
    )
    .subscribe({

      next: response => {

        if (!response.success) {

          this.actionResult.show(
            'error',
            this.apiMessageService.getMessage(response)
          );

          return;
        }


        this.loadStudents();

        this.actionResult.show(
          'success',
          this.apiMessageService.getMessage(response)
        );

      },


      error: (error: HttpErrorResponse) => {

        console.error(
          'Failed to update student status:',
          error
        );


        this.actionResult.show(
          'error',
          this.apiMessageService.getErrorMessage(error)
        );

      }

    });

}

  // Opens "Change student status" (regular / withdrawn / transferred).
  // The list reloads after a save: the badge changes, and with a status
  // filter the student may leave the list.
  openStudentStatus(
    student: Student
  ): void {

    this.dialog
      .open<StudentStatusDialog, StudentStatusDialogData, StudentStatusDialogResult>(
        StudentStatusDialog,
        {
          width: '460px',
          maxWidth: '95vw',
          maxHeight: '90vh',
          // Shared dialog panel (styles.css): full screen on the phone
          panelClass: 'form-dialog',
          data: { student }
        }
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (result?.changed) {
          this.loadStudents();
        }
      });

  }


  // Opens "Reset password" (POST /api/users/{userId}/reset-password).
  // Nothing in the list changes, so no reload after it.
  openResetPassword(
    student: Student
  ): void {

    this.dialog.open<ResetPasswordDialog, ResetPasswordDialogData, ResetPasswordResult>(
      ResetPasswordDialog,
      {
        width: '520px',
        maxWidth: '95vw',
        maxHeight: '90vh',
        // Shared dialog panel (styles.css): full screen on the phone
        panelClass: 'form-dialog',
        data: {
          user: student,
          // The same avatar colour as the table row
          avatarTone: getAvatarTone(student.studentId),
          detail: {
            labelKey: 'STUDENTS.STUDENT_NUMBER',
            value: student.studentNumber
          }
        }
      }
    );

  }


  retry(): void {

    this.loadStudents();

  }

}