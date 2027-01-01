import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, forkJoin, of, Subscription } from 'rxjs';

import { AcademicTerm } from '../../../../core/models/academic-term';
import { ApiResponse } from '../../../../core/models/api-response';
import { AttendanceReport } from '../../../../core/models/attendance';
import { SchoolClassSimpleDto } from '../../../../core/models/school-class';
import { SchoolInfo } from '../../../../core/models/school-settings';
import { ActiveSectionDto } from '../../../../core/models/section';
import { AcademicTermsService } from '../../../../core/services/academic-terms';
import { AcademicYearsService } from '../../../../core/services/academic-years';
import { ApiMessageService } from '../../../../core/services/api-message';
import { AttendanceService } from '../../../../core/services/attendance';
import { Language } from '../../../../core/services/language';
import { SchoolClassesService } from '../../../../core/services/school-classes';
import { SchoolSettingsService } from '../../../../core/services/school-settings';
import { SectionsService } from '../../../../core/services/sections';
import { NumbersStrip } from '../../../../shared/components/numbers-strip/numbers-strip';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { PickBoard, toClassGroups } from '../../../../shared/components/pick-board/pick-board';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { AttendanceDaysOff } from '../../../attendance/shared/attendance-days-off';
import {
  fromApiDate,
  toApiDate,
  todayApiDate,
} from '../../../attendance/shared/attendance-shared';

import { getQuickRanges, hasNoRecords, ReportRange, reportNumbers } from '../attendance-report';
import { ReportFilters } from '../report-filters/report-filters';
import { ReportPrint } from '../report-print/report-print';
import { ReportSections } from '../report-sections/report-sections';
import { ReportStudents } from '../report-students/report-students';


// The attendance report (parent): a class, or one section, in a range of
// dates. Route: /reports (Admin, AssistantPrincipal).
//
// The choice is in the address, and the page follows the address:
//   /reports?classId=1&sectionId=2&from=2026-12-01&to=2026-12-26
//   no sectionId   = every section of the class
//   no from and to = this week
// A choice only changes the address (a new step for "Back").
//
//   GET /api/attendance/report
//
// "Print" prints report-print (its paper is always here while a report is on
// the screen, so the browser's own Ctrl+P gives the same paper).
@Component({
  selector: 'app-attendance-report-page',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    PageHeader,
    NumbersStrip,
    PickBoard,
    StateCard,
    ReportFilters,
    ReportSections,
    ReportStudents,
    ReportPrint,
  ],
  // The grey days off in the two calendars, like the attendance page.
  providers: [AttendanceDaysOff],
  templateUrl: './attendance-report-page.html',
  styleUrl: './attendance-report-page.css',
})
export class AttendanceReportPage implements OnInit {

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(Language);
  private readonly apiMessageService = inject(ApiMessageService);

  private readonly attendanceService = inject(AttendanceService);
  private readonly termsService = inject(AcademicTermsService);
  private readonly yearsService = inject(AcademicYearsService);
  private readonly classesService = inject(SchoolClassesService);
  private readonly sectionsService = inject(SectionsService);
  private readonly settingsService = inject(SchoolSettingsService);

  private readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  readonly today = todayApiDate();


  // ===== The lists =====

  // The lists are here: the address can be read.
  readonly isReady = signal(false);

  readonly classes = signal<SchoolClassSimpleDto[]>([]);
  readonly sections = signal<ActiveSectionDto[]>([]);   // of the chosen class
  readonly sectionsLoading = signal(false);

  private readonly terms = signal<AcademicTerm[]>([]);
  private readonly yearNames = signal(new Map<number, string>());

  // For the paper only: without it the paper has no school name.
  readonly school = signal<SchoolInfo | null>(null);

  readonly quickRanges = computed(() => {
    const term = this.terms().find(item => item.isCurrent);

    return getQuickRanges(
      this.today,
      term ? { from: term.startDate.slice(0, 10), to: term.endDate.slice(0, 10) } : null
    );
  });


  // No class yet: every class, to open one.
  readonly board = computed(() => toClassGroups(this.classes(), this.isArabic()));


  // ===== The choice =====

  readonly classId = signal<number | null>(null);
  readonly sectionId = signal<number | null>(null);
  readonly range = signal<ReportRange>({ from: this.today, to: this.today });


  // ===== The report =====

  readonly report = signal<AttendanceReport | null>(null);
  readonly isLoading = signal(false);
  readonly errorMessage = signal('');

  // false after a 403: the error card shows no "Retry".
  readonly errorRetryable = signal(true);

  // The API refused the range (400): the message is under the dates.
  readonly rangeError = signal('');

  // Only the students with an absence: on the screen and on the paper.
  readonly onlyAbsent = signal(false);

  readonly numbers = computed(() => {
    const report = this.report();
    return report ? reportNumbers(report) : [];
  });

  readonly noRecords = computed(() => {
    const report = this.report();
    return !!report && hasNoRecords(report);
  });

  // The term of the report and its year, on the paper.
  private readonly term = computed(() =>
    this.terms().find(item => item.academicTermId === this.report()?.academicTermId)
  );

  readonly termName = computed(() =>
    (this.isArabic() ? this.term()?.nameAr : this.term()?.nameEn) ?? ''
  );

  readonly yearName = computed(() => this.yearNames().get(this.term()?.academicYearId ?? 0) ?? '');

  private retryAction: () => void = () => this.loadLists();

  // A new request cancels the previous one, so an old answer never
  // replaces a newer choice.
  private sectionsRequest?: Subscription;
  private reportRequest?: Subscription;


  constructor() {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.isReady()) {
          this.applyUrl();
        }
      });
  }

  ngOnInit(): void {
    this.loadLists();
  }

  retry(): void {
    this.errorMessage.set('');
    this.retryAction();
  }


  // =========================
  // The lists
  // =========================

  private loadLists(): void {

    this.retryAction = () => this.loadLists();

    forkJoin({
      classes: this.classesService.getActiveSchoolClasses(),
      terms: this.termsService.getAcademicTerms(),
      years: this.yearsService.getAcademicYears(),
      school: this.settingsService.getSchoolInfo().pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ classes, terms, years, school }) => {

          const failed = [classes, terms, years].find(
            (response: ApiResponse<unknown>) => !response.success
          ) as ApiResponse<unknown> | undefined;

          if (failed) {
            this.showError(this.apiMessageService.getMessage(failed));
            return;
          }

          this.classes.set(classes.data);
          this.terms.set(terms.data);
          this.yearNames.set(new Map(years.data.map(y => [y.academicYearId, y.yearName])));
          this.school.set(school?.data ?? null);

          this.isReady.set(true);
          this.applyUrl();
        },
        error: (error: HttpErrorResponse) => this.onRequestError('the lists', error),
      });
  }


  // =========================
  // The user's choice → the address
  // =========================

  onClassChange(classId: number): void {
    this.changeUrl({ classId, sectionId: null });
  }

  onSectionChange(sectionId: number | null): void {
    this.changeUrl({ sectionId });
  }

  onRangeChange({ from, to }: ReportRange): void {
    this.changeUrl({ from, to });
  }

  private changeUrl(queryParams: Record<string, string | number | null>): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }


  // =========================
  // The address → the page
  // =========================

  private applyUrl(): void {

    const from = this.readDate('from');
    const to = this.readDate('to');

    this.range.set(from && to ? { from, to } : this.quickRanges()[0]);

    const urlClass = this.readId('classId');
    const classId = this.classes().some(c => c.schoolClassId === urlClass) ? urlClass : null;

    if (classId !== this.classId()) {
      this.classId.set(classId);
      this.sectionId.set(null);
      this.sections.set([]);
      this.onlyAbsent.set(false);
      this.loadSections();
      return;
    }

    // Still loading: loadSections() reads the address again when it ends.
    if (!this.sectionsLoading()) {
      this.applySection();
    }
  }

  // GET /api/sections/active-by-class/{classId}, then the section of the address.
  private loadSections(): void {

    this.sectionsRequest?.unsubscribe();
    this.clearReport();

    const classId = this.classId();

    if (classId === null) {
      this.sectionsLoading.set(false);
      return;
    }

    this.retryAction = () => this.loadSections();
    this.sectionsLoading.set(true);

    this.sectionsRequest = this.sectionsService
      .getActiveSectionsByClass(classId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.sectionsLoading.set(false);

          if (!response.success) {
            this.showError(this.apiMessageService.getMessage(response));
            return;
          }

          this.sections.set(response.data);
          this.applySection();
        },
        error: (error: HttpErrorResponse) => {
          this.sectionsLoading.set(false);
          this.onRequestError('sections', error);
        },
      });
  }

  private applySection(): void {

    const urlSection = this.readId('sectionId');

    this.sectionId.set(
      this.sections().some(s => s.sectionId === urlSection) ? urlSection : null
    );

    this.loadReport();
  }


  // =========================
  // GET /api/attendance/report
  // =========================

  private loadReport(): void {

    this.clearReport();

    const classId = this.classId();

    if (classId === null) {
      return;
    }

    this.retryAction = () => this.loadReport();
    this.isLoading.set(true);

    this.reportRequest = this.attendanceService
      .getReport({ ...this.range(), classId, sectionId: this.sectionId() ?? undefined })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.isLoading.set(false);

          if (!response.success || !response.data) {
            this.showError(this.apiMessageService.getMessage(response));
            return;
          }

          this.report.set(response.data);
        },
        error: (error: HttpErrorResponse) => {
          this.isLoading.set(false);

          // The class and the section come from the lists, so a 400 is
          // about the range (outside a term, over two terms, the future).
          if (error.status === 400) {
            this.rangeError.set(this.apiMessageService.getErrorMessage(error));
            return;
          }

          this.onRequestError('the attendance report', error);
        },
      });
  }

  private clearReport(): void {
    this.reportRequest?.unsubscribe();
    this.isLoading.set(false);
    this.errorMessage.set('');
    this.rangeError.set('');
    this.report.set(null);
  }


  // =========================
  // Printing
  // =========================

  // The browser's print window (also "Save as PDF"). The title of the page
  // is the name it gives the PDF file.
  print(): void {

    const report = this.report();

    if (!report) {
      return;
    }

    const title = document.title;

    document.title = [
      this.translate.instant('ATTENDANCE_REPORT.TITLE'),
      this.isArabic() ? report.classNameAr : report.classNameEn,
      this.isArabic() ? report.sectionAr : report.sectionEn,
      report.from,
      report.to,
    ].filter(Boolean).join(' - ');

    window.addEventListener('afterprint', () => document.title = title, { once: true });

    // The letters of the paper (report-print asks for them) come first.
    document.fonts.ready.then(() => window.print());
  }


  // =========================
  // Helpers
  // =========================

  private onRequestError(what: string, error: HttpErrorResponse): void {
    console.error(`Failed to load ${what}:`, error);

    this.showError(
      this.apiMessageService.getErrorMessage(error),
      this.apiMessageService.canRetry(error)
    );
  }

  private showError(message: string, retryable = true): void {
    this.errorRetryable.set(retryable);
    this.errorMessage.set(message);
  }

  // A positive whole number from the address, or null.
  private readId(name: string): number | null {
    const id = Number(this.route.snapshot.queryParamMap.get(name));
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  // A real date "YYYY-MM-DD" from the address, or null.
  private readDate(name: string): string | null {
    const value = this.route.snapshot.queryParamMap.get(name) ?? '';

    return /^\d{4}-\d{2}-\d{2}$/.test(value) && toApiDate(fromApiDate(value)) === value
      ? value
      : null;
  }
}
