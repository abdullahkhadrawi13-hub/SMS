import { Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, forkJoin, Observable, of, Subscription } from 'rxjs';

import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

import { StudentAttendanceSummary } from '../../../core/models/attendance';
import { SchoolNames } from '../../../core/models/school-settings';
import { StudentGradesReport } from '../../../core/models/student-grades-report';
import { ApiMessageService } from '../../../core/services/api-message';
import { AttendanceService } from '../../../core/services/attendance';
import { Language } from '../../../core/services/language';
import { SchoolSettingsService } from '../../../core/services/school-settings';
import { StudentGradesService } from '../../../core/services/student-grades';
import { StateCard } from '../../../shared/components/state-card/state-card';
import { getClassSectionParams, StudentGradesViewer } from '../../grades/student-grades/student-grades';
import { getSamePlaceTerm, toHistoryYears } from '../academic-history';
import { MarksCertificate } from '../marks-certificate/marks-certificate';


// The academic history of one student: a year, a term, and its certificate.
// The open term is in the URL (?term=4); without it, the newest one.
//
//   studentId null:  GET /api/studentgrades/me            + attendance/summary/me
//   studentId 5:     GET /api/studentgrades/by-student/5  + attendance/summary/by-student/5
//   both:            GET /api/schoolsettings/school (the name on the certificate)
//
// One request each: they bring every term, so changing the term asks for
// nothing. The marks still show when the attendance ("—" for the days
// absent) or the school name cannot be read.
@Component({
  selector: 'app-student-history',
  imports: [MatIconModule, TranslatePipe, StateCard, MarksCertificate],
  templateUrl: './student-history.html',
  styleUrl: './student-history.css',
})
export class StudentHistory {

  private readonly gradesService = inject(StudentGradesService);
  private readonly attendanceService = inject(AttendanceService);
  private readonly schoolService = inject(SchoolSettingsService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly language = inject(Language);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly studentId = input<number | null>(null);
  readonly viewer = input<StudentGradesViewer>('portal');

  readonly report = signal<StudentGradesReport | null>(null);
  readonly school = signal<SchoolNames | null>(null);
  private readonly attendance = signal<StudentAttendanceSummary | null>(null);

  readonly loading = signal(true);
  readonly errorMessage = signal('');
  readonly errorRetryable = signal(true);

  // Kept when the term changes (to compare the two terms of a subject),
  // closed when the year or the student changes.
  readonly openSubject = signal<number | null>(null);

  private request?: Subscription;

  private readonly params = toSignal(this.route.queryParamMap);

  private readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  readonly years = computed(() => toHistoryYears(this.report()?.terms ?? []));

  // The open term and its year (index 0 = the newest year).
  // null = the student has no term.
  readonly selected = computed(() => {

    const terms = this.report()?.terms ?? [];
    const wanted = Number(this.params()?.get('term'));
    const term = terms.find(item => item.academicTermId === wanted) ?? terms[0];

    return term
      ? { term, index: this.years().findIndex(year => year.name === term.yearName) }
      : null;
  });

  // "Grade 2, 2025/2026"
  readonly yearOptions = computed(() =>
    this.years().map(year => ({
      class: getClassSectionParams(year.terms[year.terms.length - 1], this.isArabic()).class,
      year: year.name,
    }))
  );

  readonly termOptions = computed(() => {

    const selected = this.selected();

    return (selected ? this.years()[selected.index].terms : []).map(term => ({
      id: term.academicTermId,
      name: this.isArabic() ? term.termNameAr : term.termNameEn,
    }));
  });

  readonly absentDays = computed(() =>
    this.attendance()?.terms
      .find(item => item.academicTermId === this.selected()?.term.academicTermId)
      ?.absentCount ?? null
  );


  constructor() {
    effect(() => {
      this.studentId();
      untracked(() => this.load());
    });
  }


  openYear(index: number): void {

    const selected = this.selected();
    const year = this.years()[index];

    if (!selected || !year) {
      return;
    }

    this.openSubject.set(null);
    this.openTerm(
      getSamePlaceTerm(this.years()[selected.index], selected.term.academicTermId, year).academicTermId
    );
  }

  // The same history entry: the browser's "Back" leaves the page instead
  // of going through every term that was opened.
  openTerm(term: number): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { term },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }


  load(): void {

    const id = this.studentId();

    this.request?.unsubscribe();

    this.loading.set(true);
    this.errorMessage.set('');
    this.report.set(null);
    this.attendance.set(null);
    this.openSubject.set(null);

    this.request = forkJoin({
      grades: id === null
        ? this.gradesService.getMine()
        : this.gradesService.getByStudent(id),
      attendance: this.optional(id === null
        ? this.attendanceService.getMySummary()
        : this.attendanceService.getStudentSummary(id)
      ),
      school: this.optional(this.schoolService.getSchoolInfo()),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ grades, attendance, school }) => {

          this.loading.set(false);

          if (!grades.success || !grades.data) {
            this.errorMessage.set(this.apiMessageService.getMessage(grades));
            return;
          }

          this.report.set(grades.data);
          this.attendance.set(attendance?.success ? attendance.data : null);
          this.school.set(school?.success ? school.data : null);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the academic history:', error);

          this.loading.set(false);
          this.errorMessage.set(this.apiMessageService.getErrorMessage(error));
          this.errorRetryable.set(this.apiMessageService.canRetry(error));
        },
      });
  }

  // A request the page can do without: null when it fails.
  private optional<T>(request: Observable<T>): Observable<T | null> {
    return request.pipe(
      catchError(error => {
        console.error('Failed to load a part of the academic history:', error);
        return of(null);
      })
    );
  }
}
