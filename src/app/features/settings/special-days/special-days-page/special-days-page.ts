import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, Subscription } from 'rxjs';

import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ApiResponse } from '../../../../core/models/api-response';
import {
  AddSpecialDaysResult,
  DeleteSpecialDaysResult,
  SchoolCalendar,
  SPECIAL_DAY_HOLIDAY,
} from '../../../../core/models/special-day';
import { AcademicTermsService } from '../../../../core/services/academic-terms';
import { AcademicYearsService } from '../../../../core/services/academic-years';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { Permissions } from '../../../../core/services/permissions';
import { SpecialDaysService } from '../../../../core/services/special-days';
import {
  ConfirmDialog,
  ConfirmDialogData,
} from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { ActionResult } from '../../../../shared/services/action-result';
import { groupSpecialDays, SpecialDayRange } from '../../../../shared/utils/school-days';
import {
  CalendarMonth,
  getMonthOf,
} from '../../../attendance/student-attendance/student-attendance';
import { toApiDate } from '../../academic-years/academic-years';
import {
  formatDay,
  getSpecialDayName,
  SpecialDaysTerm,
  toSpecialDaysTerm,
} from '../special-days';
import { SpecialDaysForm, SpecialDaysFormData } from '../special-days-form/special-days-form';
import { SpecialDaysList } from '../special-days-list/special-days-list';
import { SpecialDaysMonth } from '../special-days-month/special-days-month';


// Settings → Holidays and special days (/settings/special-days).
// The holidays and the extra school days of one term: a list, and a month
// calendar beside it. Admin: add and delete. AssistantPrincipal: read only.
//
//   GET /api/academicyears + GET /api/academicterms   the term list
//   GET /api/specialdays                              the days of the term
//   DELETE /api/specialdays                           one line of the list
//   (POST is in the form: special-days-form)
//
// There is no edit in the API: delete the days and add them again.
//
// The term is kept in ?termId= (left out for the first one shown).
// ?add=YYYY-MM-DD opens the form on that date: the link of the attendance
// page on a weekly day off ("Add a make-up day").
@Component({
  selector: 'app-special-days-page',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    PageHeader,
    StateCard,
    SpecialDaysList,
    SpecialDaysMonth,
  ],
  templateUrl: './special-days-page.html',
  styleUrl: './special-days-page.css',
})
export class SpecialDaysPage {

  private readonly termsService = inject(AcademicTermsService);
  private readonly yearsService = inject(AcademicYearsService);
  private readonly specialDaysService = inject(SpecialDaysService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(Language);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly canManage = inject(Permissions).canManageSpecialDays;

  readonly today = toApiDate(new Date());


  // ===== Data =====

  // Newest first.
  readonly terms = signal<SpecialDaysTerm[]>([]);
  readonly termsLoaded = signal(false);
  readonly termId = signal<number | null>(null);

  // The days of the selected term (null = not loaded yet).
  readonly calendar = signal<SchoolCalendar | null>(null);

  readonly errorMessage = signal('');

  // The month shown beside the list.
  readonly month = signal<CalendarMonth>(getMonthOf(this.today));

  private calendarRequest?: Subscription;

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  readonly term = computed(() =>
    this.terms().find(term => term.academicTermId === this.termId()) ?? null
  );

  readonly ranges = computed(() => groupSpecialDays(this.calendar()?.days ?? []));


  constructor() {
    this.loadTerms();
  }


  // =========================
  // Loading
  // =========================

  private loadTerms(): void {

    this.errorMessage.set('');

    forkJoin({
      years: this.yearsService.getAcademicYears(),
      terms: this.termsService.getAcademicTerms(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ years, terms }) => {

          const failed = ([years, terms] as ApiResponse<unknown>[]).find(r => !r.success);

          if (failed) {
            this.errorMessage.set(this.apiMessageService.getMessage(failed));
            return;
          }

          this.terms.set(
            terms.data
              .map(term => toSpecialDaysTerm(
                term,
                years.data.find(y => y.academicYearId === term.academicYearId)?.yearName ?? ''
              ))
              .sort((a, b) => b.from.localeCompare(a.from))
          );

          this.termsLoaded.set(true);
          this.openFirstTerm();
        },
        error: (error: HttpErrorResponse) => this.showLoadError(error),
      });
  }

  // The term of ?add= or ?termId=, else the current one, else the newest.
  private openFirstTerm(): void {

    const params = this.route.snapshot.queryParamMap;
    const terms = this.terms();
    const addDate = this.canManage() ? params.get('add') : null;

    const addTerm = addDate
      ? terms.find(term => term.from <= addDate && addDate <= term.to)
      : undefined;

    const term =
      addTerm
      ?? terms.find(t => t.academicTermId === Number(params.get('termId')))
      ?? terms.find(t => t.isCurrent)
      ?? terms[0];

    if (!term) {
      return;
    }

    this.openTerm(term);

    if (addDate !== null) {

      // Once: a refresh does not open the form again.
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { add: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });

      if (addTerm) {
        this.month.set(getMonthOf(addDate));
        this.loadCalendar(() => this.openForm(addDate));
        return;
      }
    }

    this.loadCalendar();
  }

  private openTerm(term: SpecialDaysTerm): void {

    this.termId.set(term.academicTermId);
    this.calendar.set(null);

    // This month when the term covers it, else the term's first month.
    const isNow = term.from <= this.today && this.today <= term.to;
    this.month.set(getMonthOf(isNow ? this.today : term.from));
  }

  onTermSelect(value: string): void {

    const term = this.terms().find(t => t.academicTermId === Number(value));

    if (!term) {
      return;
    }

    this.openTerm(term);
    this.loadCalendar();

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { termId: term.academicTermId },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  // GET /api/specialdays for the whole term. After adding or deleting, the
  // old days stay on the screen until the new ones arrive.
  private loadCalendar(done?: () => void): void {

    const term = this.term();

    if (!term) {
      return;
    }

    this.errorMessage.set('');
    this.calendarRequest?.unsubscribe();

    this.calendarRequest = this.specialDaysService
      .getCalendar(term.from, term.to)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          if (!response.success) {
            this.errorMessage.set(this.apiMessageService.getMessage(response));
            return;
          }

          this.calendar.set(response.data);
          done?.();
        },
        error: (error: HttpErrorResponse) => this.showLoadError(error),
      });
  }

  private showLoadError(error: HttpErrorResponse): void {
    console.error('Failed to load the special days:', error);
    this.errorMessage.set(this.apiMessageService.getErrorMessage(error));
  }

  retry(): void {
    if (this.termsLoaded()) {
      this.loadCalendar();
    } else {
      this.loadTerms();
    }
  }

  getTermLabel(term: SpecialDaysTerm): string {
    return `${this.isArabic() ? term.nameAr : term.nameEn} · ${term.yearName}`;
  }


  // =========================
  // Add
  // =========================

  // date: a day clicked in the calendar, already filled in the form.
  openForm(date: string | null = null): void {

    const term = this.term();
    const calendar = this.calendar();

    if (!term || !calendar) {
      return;
    }

    this.dialog
      .open<SpecialDaysForm, SpecialDaysFormData, ApiResponse<AddSpecialDaysResult>>(
        SpecialDaysForm,
        {
          width: '560px',
          maxWidth: '95vw',
          maxHeight: '90vh',

          // Shared form panel (styles.css): full screen on the phone
          panelClass: 'form-dialog',

          direction: this.language.currentDirection(),
          data: { term, termLabel: this.getTermLabel(term), calendar, date },
        }
      )
      .afterClosed()
      .subscribe(response => {
        if (response) {
          this.showResult(response);
          this.loadCalendar();
        }
      });
  }


  // =========================
  // Delete
  // =========================

  confirmDelete(range: SpecialDayRange): void {

    const isArabic = this.isArabic();

    const period = range.count === 1
      ? formatDay(range.from, isArabic, true)
      : this.translate.instant('SPECIAL_DAYS.RANGE', {
          from: formatDay(range.from, isArabic),
          to: formatDay(range.to, isArabic),
        });

    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        direction: this.language.currentDirection(),
        data: {
          icon: 'delete',
          titleKey: 'SPECIAL_DAYS.DELETE.TITLE',
          titleParams: { name: getSpecialDayName(range, isArabic) },
          messageKey: range.kind === SPECIAL_DAY_HOLIDAY
            ? 'SPECIAL_DAYS.DELETE.HOLIDAY'
            : 'SPECIAL_DAYS.DELETE.SCHOOL_DAY',
          messageParams: { period },
          confirmKey: 'SPECIAL_DAYS.DELETE.CONFIRM',
          tone: 'danger',
        },
      })
      .afterClosed()
      .subscribe(confirmed => {
        if (confirmed) {
          this.delete(range);
        }
      });
  }

  private delete(range: SpecialDayRange): void {

    this.specialDaysService
      .delete(range.from, range.to, range.kind)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.showResult(response);

          if (response.success) {
            this.loadCalendar();
          }
        },
        error: (error: HttpErrorResponse) => {
          console.error('Failed to delete the special days:', error);
          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        },
      });
  }

  // The backend's message. Some days already have attendance: the message
  // has a warning, so it stays until the Admin closes it.
  private showResult(
    response: ApiResponse<AddSpecialDaysResult> | ApiResponse<DeleteSpecialDaysResult>
  ): void {
    this.actionResult.show(
      !response.success ? 'error'
        : (response.data?.daysWithAttendance ?? 0) > 0 ? 'warning'
        : 'success',
      this.apiMessageService.getMessage<unknown>(response)
    );
  }
}
