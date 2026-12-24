import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { forkJoin, Subscription } from 'rxjs';

import {
  TimetableClassDay,
  TimetableInputs,
  TimetablePeriod,
  TimetableReadiness,
  TimetableRequirement,
} from '../../../core/models/timetable';
import { AcademicTermsService } from '../../../core/services/academic-terms';
import { AcademicYearsService } from '../../../core/services/academic-years';
import { ApiMessageService } from '../../../core/services/api-message';
import { TimetableService } from '../../../core/services/timetable';

import { TermOption } from '../../subjects/shared/subjects-shared';


// A term in the page's dropdown. The inputs of an inactive term
// cannot be changed (the API answers 400), so its page is read-only.
export interface TimetableTermOption extends TermOption {
  isActive: boolean;
}


// The terms, the chosen term and its saved inputs, shared by the tabs of
// the Timetable page (GET /api/timetable/inputs brings all of them at once).
//
// It holds only what is saved. Each tab keeps its own unsaved changes, and
// after a successful save it calls setPeriods() / setClassDays() /
// setRequirements(), so the other tabs see the new inputs without loading the page again.
//
// Not providedIn 'root': the Timetable page provides it, so it lives
// only while the page is open.
@Injectable()
export class TimetableInputsStore {

  private readonly termsService = inject(AcademicTermsService);
  private readonly yearsService = inject(AcademicYearsService);
  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly destroyRef = inject(DestroyRef);


  // ===== Terms =====

  // Every term, newest first.
  readonly terms = signal<TimetableTermOption[]>([]);
  readonly termsLoading = signal(false);

  // true once the terms are loaded (the page starts writing the URL then).
  readonly isReady = signal(false);

  readonly termId = signal<number | null>(null);

  readonly selectedTerm = computed(
    () => this.terms().find(t => t.academicTermId === this.termId()) ?? null
  );


  // ===== Saved inputs of the chosen term =====

  readonly inputs = signal<TimetableInputs | null>(null);
  readonly inputsLoading = signal(false);
  readonly isLoading = computed(() => this.termsLoading() || this.inputsLoading());

  // The message of the backend (already in the current language).
  readonly errorMessage = signal('');
  readonly canRetry = signal(true);

  private inputsRequest?: Subscription;


  // ===== Readiness of the saved inputs =====

  // Checked by the backend after the inputs load and after every save.
  readonly readiness = signal<TimetableReadiness | null>(null);
  readonly readinessLoading = signal(false);
  readonly readinessError = signal('');

  private readinessRequest?: Subscription;


  // Loads the terms, then the inputs of: the term from the URL when it
  // exists, otherwise the current term, otherwise the newest one.
  load(initialTermId: number | null): void {

    this.termsLoading.set(true);
    this.errorMessage.set('');

    forkJoin({
      terms: this.termsService.getAcademicTerms(),
      years: this.yearsService.getAcademicYears(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ terms, years }) => {

          this.termsLoading.set(false);

          if (!terms.success) {
            this.showError(this.apiMessageService.getMessage(terms));
            return;
          }

          const yearNames = new Map(
            (years.success ? years.data : [])
              .map(y => [y.academicYearId, y.yearName])
          );

          const options: TimetableTermOption[] = terms.data
            .map(t => ({
              academicTermId: t.academicTermId,
              nameAr: t.nameAr,
              nameEn: t.nameEn,
              yearName: yearNames.get(t.academicYearId) ?? '',
              startDate: t.startDate,
              isCurrent: t.isCurrent,
              isActive: t.isActive,
            }))
            .sort((a, b) => b.startDate.localeCompare(a.startDate));

          this.terms.set(options);

          const term =
            options.find(t => t.academicTermId === initialTermId)
            ?? options.find(t => t.isCurrent)
            ?? options[0];

          this.termId.set(term?.academicTermId ?? null);
          this.isReady.set(true);

          this.loadInputs();
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the terms:', error);

          this.termsLoading.set(false);
          this.showError(
            this.apiMessageService.getErrorMessage(error),
            this.apiMessageService.canRetry(error)
          );
        },
      });
  }


  selectTerm(termId: number): void {

    if (termId === this.termId()) {
      return;
    }

    this.termId.set(termId);
    this.loadInputs();
  }


  // "Retry" on the error card: whatever is missing.
  retry(): void {

    if (this.isReady()) {
      this.loadInputs();
    } else {
      this.load(this.termId());
    }
  }


  // After PUT periods: the saved list is exactly what was sent.
  setPeriods(periods: TimetablePeriod[]): void {
    this.inputs.update(inputs => inputs && { ...inputs, periods });
    this.loadReadiness();
  }

  // After PUT class-days: a class that was not sent has no days.
  setClassDays(days: TimetableClassDay[]): void {
    this.inputs.update(inputs => inputs && {
      ...inputs,
      classes: inputs.classes.map(c => ({
        ...c,
        days: days
          .filter(day => day.classId === c.classId)
          .map(({ dayOfWeek, lastPeriod }) => ({ dayOfWeek, lastPeriod })),
      })),
    });
    this.loadReadiness();
  }


  // After PUT requirements: a subject that was not sent has no periods.
  setRequirements(classId: number, requirements: TimetableRequirement[]): void {
    this.inputs.update(inputs => inputs && {
      ...inputs,
      classes: inputs.classes.map(c => c.classId !== classId ? c : {
        ...c,
        subjects: c.subjects.map(subject => ({
          ...subject,
          sections: subject.sections.map(section => {

            const saved = requirements.find(r =>
              r.subjectPlanId === subject.subjectPlanId && r.sectionId === section.sectionId
            );

            return {
              ...section,
              weeklyPeriods: saved?.weeklyPeriods ?? 0,
              doubleLessons: saved?.doubleLessons ?? 0,
            };
          }),
        })),
      }),
    });
    this.loadReadiness();
  }


  // GET /api/timetable/inputs/readiness of the chosen term.
  loadReadiness(): void {

    const termId = this.termId();

    // Only the answer about the last saved inputs matters.
    this.readinessRequest?.unsubscribe();
    this.readinessError.set('');

    if (termId === null) {
      return;
    }

    this.readinessLoading.set(true);

    this.readinessRequest = this.timetableService
      .getReadiness(termId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.readinessLoading.set(false);

          if (!response.success) {
            this.readiness.set(null);
            this.readinessError.set(this.apiMessageService.getMessage(response));
            return;
          }

          this.readiness.set(response.data);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to check the timetable inputs:', error);

          this.readinessLoading.set(false);
          this.readiness.set(null);
          this.readinessError.set(this.apiMessageService.getErrorMessage(error));
        },
      });
  }


  // GET /api/timetable/inputs of the chosen term.
  private loadInputs(): void {

    const termId = this.termId();

    // A new term cancels the request of the previous one.
    this.inputsRequest?.unsubscribe();
    this.readinessRequest?.unsubscribe();
    this.inputs.set(null);
    this.readiness.set(null);
    this.readinessLoading.set(false);
    this.readinessError.set('');
    this.errorMessage.set('');

    if (termId === null) {
      this.inputsLoading.set(false);
      return;
    }

    this.inputsLoading.set(true);

    this.inputsRequest = this.timetableService
      .getInputs(termId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.inputsLoading.set(false);

          if (!response.success) {
            this.showError(this.apiMessageService.getMessage(response));
            return;
          }

          this.inputs.set(response.data);
          this.loadReadiness();
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the timetable inputs:', error);

          this.inputsLoading.set(false);
          this.showError(
            this.apiMessageService.getErrorMessage(error),
            this.apiMessageService.canRetry(error)
          );
        },
      });
  }

  private showError(message: string, canRetry = true): void {
    this.errorMessage.set(message);
    this.canRetry.set(canRetry);
  }
}
