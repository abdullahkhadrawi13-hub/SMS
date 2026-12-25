import { Component, computed, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { filter, map } from 'rxjs';

import { MatButtonModule } from '@angular/material/button';
import { DateAdapter, provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { TranslatePipe } from '@ngx-translate/core';

import { ApiResponse } from '../../../../core/models/api-response';
import {
  AddSpecialDaysResult,
  SchoolCalendar,
  SPECIAL_DAY_HOLIDAY,
  SPECIAL_DAY_SCHOOL,
  SPECIAL_DAYS_MAX_RANGE,
  SpecialDayKind,
} from '../../../../core/models/special-day';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { SpecialDaysService } from '../../../../core/services/special-days';
import {
  ConfirmDialog,
  ConfirmDialogData,
} from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { SPECIAL_DAY_NAME_MAX_LENGTH } from '../../../../shared/constants/field-lengths';
import { ActionResult } from '../../../../shared/services/action-result';
import { requiredTextValidator } from '../../../../shared/utils/form-validators';
import { pluralKey } from '../../../../shared/utils/plural';
import {
  addDays,
  findSpecialDay,
  getWeekday,
  isDayOff,
} from '../../../../shared/utils/school-days';
import {
  countDays,
  formatLongDate,
  fromApiDate,
  getDateLocale,
  LONG_DATE_FORMATS,
  toApiDate,
} from '../../academic-years/academic-years';
import { formatDay, getSpecialDayName, SpecialDaysTerm } from '../special-days';

export interface SpecialDaysFormData {
  term: SpecialDaysTerm;
  termLabel: string;

  // The days of the term already known, to say what is wrong before saving.
  calendar: SchoolCalendar;

  // The day clicked in the month, or null.
  date: string | null;
}

// A problem with the chosen period, as a translation.
interface PeriodError {
  key: string;
  params?: Record<string, string>;
}

// Any character except the letters of the other language: names of holidays
// have digits, brackets and apostrophes ("New Year's Day").
const NO_ENGLISH_LETTERS = /^[^A-Za-z]*$/;
const NO_ARABIC_LETTERS = /^[^\u0600-\u06FF]*$/;

type NameField = 'nameAr' | 'nameEn';


// "Add days": a holiday or an extra school day, one day or several
// (POST /api/specialdays). A plain dialog in the shared form look.
//
//   - a new "from" date also fills "to" when it is empty or earlier
//   - a date that cannot be used is disabled in the calendar, and a period
//     with such a day in the middle says which one, before saving
//   - closing with something typed asks "Discard changes?" first
//   - closes with the backend's answer after a successful save; the page
//     shows its message
@Component({
  selector: 'app-special-days-form',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDatepickerModule,
    MatDialogModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
  ],
  // A dialog does not see the providers of the route that opened it.
  providers: [provideNativeDateAdapter(LONG_DATE_FORMATS)],
  templateUrl: './special-days-form.html',
  styleUrl: './special-days-form.css',
  host: { class: 'fd' },
})
export class SpecialDaysForm {

  private readonly fb = inject(FormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly dialog = inject(MatDialog);
  private readonly dialogRef =
    inject(MatDialogRef<SpecialDaysForm, ApiResponse<AddSpecialDaysResult>>);
  private readonly dateAdapter = inject<DateAdapter<Date>>(DateAdapter);
  private readonly specialDaysService = inject(SpecialDaysService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly language = inject(Language);
  private readonly destroyRef = inject(DestroyRef);

  readonly data = inject<SpecialDaysFormData>(MAT_DIALOG_DATA);

  readonly holiday = SPECIAL_DAY_HOLIDAY;
  readonly schoolDay = SPECIAL_DAY_SCHOOL;
  readonly nameMaxLength = SPECIAL_DAY_NAME_MAX_LENGTH;

  readonly minDate = fromApiDate(this.data.term.from);
  readonly maxDate = fromApiDate(this.data.term.to);

  readonly isSubmitting = signal(false);
  readonly submitAttempted = signal(false);

  private isConfirmingClose = false;

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  readonly form = this.fb.nonNullable.group({

    // A weekly day off was clicked: most likely the school works on it.
    kind: this.fb.nonNullable.control<SpecialDayKind>(
      this.data.date && isDayOff(this.data.calendar, this.data.date)
        ? SPECIAL_DAY_SCHOOL
        : SPECIAL_DAY_HOLIDAY
    ),

    from: this.fb.control<Date | null>(
      this.data.date ? fromApiDate(this.data.date) : null,
      Validators.required
    ),
    to: this.fb.control<Date | null>(
      this.data.date ? fromApiDate(this.data.date) : null,
      Validators.required
    ),

    nameAr: ['', [requiredTextValidator, Validators.pattern(NO_ENGLISH_LETTERS)]],
    nameEn: ['', [requiredTextValidator, Validators.pattern(NO_ARABIC_LETTERS)]],
  });

  private readonly value = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() }
  );

  readonly kind = computed(() => this.value().kind);

  readonly termDates = computed(() => {
    const { term } = this.data;
    const isArabic = this.isArabic();

    return {
      from: formatLongDate(term.from, isArabic),
      to: formatLongDate(term.to, isArabic),
    };
  });


  // ===== Period =====

  // Both dates picked, as API dates (null = one is missing).
  private readonly period = computed(() => {
    const { from, to } = this.value();
    return from && to ? { from: toApiDate(from), to: toApiDate(to) } : null;
  });

  private readonly dayCount = computed(() => {
    const { from, to } = this.value();
    return from && to ? countDays(from, to) : 0;
  });

  // The same checks as the backend, said before saving.
  readonly periodError = computed((): PeriodError | null => {

    const period = this.period();

    if (!period) {
      return null;
    }

    if (period.to < period.from) {
      return { key: 'SPECIAL_DAYS.ERROR.END_BEFORE_START' };
    }

    if (this.dayCount() > SPECIAL_DAYS_MAX_RANGE) {
      return { key: 'SPECIAL_DAYS.ERROR.TOO_LONG' };
    }

    const { calendar } = this.data;
    const isArabic = this.isArabic();

    for (let date = period.from; date <= period.to; date = addDays(date, 1)) {

      const special = findSpecialDay(calendar, date);

      if (special) {
        return {
          key: 'SPECIAL_DAYS.ERROR.TAKEN',
          params: {
            date: formatDay(date, isArabic),
            name: getSpecialDayName(special, isArabic),
          },
        };
      }

      if (
        this.kind() === SPECIAL_DAY_SCHOOL
        && !calendar.weeklyDaysOff.includes(getWeekday(date))
      ) {
        return {
          key: 'SPECIAL_DAYS.ERROR.NOT_DAY_OFF',
          params: { date: formatDay(date, isArabic) },
        };
      }
    }

    return null;
  });

  // The help line: "الثلاثاء، 22 كانون الأول 2026", or the two days.
  readonly periodText = computed(() => {

    const period = this.period();

    if (!period || this.periodError()) {
      return null;
    }

    const isArabic = this.isArabic();
    const count = this.dayCount();

    return {
      count,
      countKey: pluralKey('SPECIAL_DAYS.DAYS', count),
      from: formatDay(period.from, isArabic, count === 1),
      to: formatDay(period.to, isArabic),
    };
  });

  // A holiday on days that have passed (or today): attendance stays.
  readonly showPastNote = computed(() =>
    this.kind() === SPECIAL_DAY_HOLIDAY
    && this.periodText() !== null
    && this.period()!.from <= toApiDate(new Date())
  );

  // Days that cannot be used are disabled in the calendar: a day already
  // added, and for an extra school day every day that is not a weekly day off.
  // A new function for each type, so the calendar draws its days again.
  readonly dateFilter = computed(() => {

    const { calendar } = this.data;
    const isSchoolDay = this.kind() === SPECIAL_DAY_SCHOOL;

    return (date: Date | null): boolean =>
      date !== null
      && findSpecialDay(calendar, toApiDate(date)) === null
      && (!isSchoolDay || calendar.weeklyDaysOff.includes(date.getDay()));
  });


  // ===== Errors =====

  readonly invalidCount = computed(() => {

    this.value();
    const { from, to, nameAr, nameEn } = this.form.controls;

    return [from, to, nameAr, nameEn]
      .filter(control => control.hasError('required') || control.hasError('pattern'))
      .length + (this.periodError() ? 1 : 0);
  });

  readonly errorsCountKey = computed(
    () => pluralKey('SPECIAL_DAYS.ERRORS_COUNT', this.invalidCount())
  );


  constructor() {

    this.dateAdapter.setLocale(getDateLocale(this.isArabic()));

    this.dialogRef.disableClose = true;

    this.dialogRef.backdropClick()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.requestClose());

    this.dialogRef.keydownEvents()
      .pipe(
        filter(event => event.key === 'Escape'),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(event => {
        event.preventDefault();
        this.requestClose();
      });

    // One day is the usual case: "to" follows "from".
    this.form.controls.from.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(from => {
        const { to } = this.form.controls;

        if (from && (!to.value || to.value < from)) {
          to.setValue(from);
        }
      });
  }


  // A date: "required" only after pressing Add. A problem with the period
  // shows at once, under both dates.
  isDateInvalid(field: 'from' | 'to'): boolean {
    return this.periodError() !== null
      || (this.submitAttempted() && this.form.controls[field].value === null);
  }

  // A letter of the other language shows at once; "required" after Add.
  isNameInvalid(field: NameField): boolean {
    const control = this.form.controls[field];

    return control.hasError('pattern')
      || (this.submitAttempted() && control.invalid);
  }

  nameErrorKey(field: NameField): string {

    if (this.form.controls[field].hasError('pattern')) {
      return field === 'nameAr'
        ? 'SPECIAL_DAYS.ERROR.ARABIC_ONLY'
        : 'SPECIAL_DAYS.ERROR.ENGLISH_ONLY';
    }

    return 'SPECIAL_DAYS.ERROR.REQUIRED';
  }


  // ===== Closing =====

  requestClose(): void {

    if (this.isSubmitting() || this.isConfirmingClose) {
      return;
    }

    if (!this.form.dirty) {
      this.dialogRef.close();
      return;
    }

    this.isConfirmingClose = true;

    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        maxWidth: '95vw',
        direction: this.language.currentDirection(),
        data: {
          icon: 'edit_note',
          titleKey: 'ACADEMIC_YEARS.DISCARD.TITLE',
          messageKey: 'ACADEMIC_YEARS.DISCARD.MESSAGE',
          confirmKey: 'ACADEMIC_YEARS.DISCARD.CONFIRM',
          tone: 'danger',
        },
      })
      .afterClosed()
      .subscribe(confirmed => {
        this.isConfirmingClose = false;

        if (confirmed) {
          this.dialogRef.close();
        }
      });
  }


  // ===== Save =====

  submit(): void {

    if (this.isSubmitting()) {
      return;
    }

    const period = this.period();

    if (this.form.invalid || !period || this.periodError()) {
      this.submitAttempted.set(true);

      // Once the errors are on the screen: the first wrong field.
      setTimeout(() =>
        this.host.nativeElement
          .querySelector<HTMLElement>('.field-box.is-invalid input')
          ?.focus()
      );
      return;
    }

    const { kind, nameAr, nameEn } = this.form.getRawValue();

    this.isSubmitting.set(true);

    this.specialDaysService
      .add({
        fromDate: period.from,
        toDate: period.to,
        kind,
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.isSubmitting.set(false);

          if (response.success) {
            this.dialogRef.close(response);
          } else {
            this.actionResult.show('error', this.apiMessageService.getMessage(response));
          }
        },
        error: (error: HttpErrorResponse) => {
          console.error('Failed to add the special days:', error);

          this.isSubmitting.set(false);
          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        },
      });
  }
}
