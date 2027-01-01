import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { forkJoin, Subscription } from 'rxjs';

import { ApiResponse } from '../../../core/models/api-response';
import { SectionResults } from '../../../core/models/results';
import { SchoolClassSimpleDto } from '../../../core/models/school-class';
import { ActiveSectionDto, Section } from '../../../core/models/section';
import { TeacherAssignment } from '../../../core/models/teacher-assignment';
import { AcademicTermsService } from '../../../core/services/academic-terms';
import { AcademicYearsService } from '../../../core/services/academic-years';
import { ApiMessageService } from '../../../core/services/api-message';
import { Language } from '../../../core/services/language';
import { Permissions } from '../../../core/services/permissions';
import { ResultsService } from '../../../core/services/results';
import { SchoolClassesService } from '../../../core/services/school-classes';
import { SectionsService } from '../../../core/services/sections';
import { TeacherAssignmentsService } from '../../../core/services/teacher-assignments';
import { NumbersStrip } from '../../../shared/components/numbers-strip/numbers-strip';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import { PickBoard, SectionRow, toSectionGroups } from '../../../shared/components/pick-board/pick-board';
import { StateCard } from '../../../shared/components/state-card/state-card';
import { TermOption } from '../../subjects/shared/subjects-shared';

import { ResultsMode, summaryNumbers, TeacherSectionOption } from '../results';
import { ResultsCard } from '../results-card/results-card';
import { ResultsSelector } from '../results-selector/results-selector';


// The results page (parent): the totals of one section in one term.
// Route: /results (Admin, AssistantPrincipal, Teacher).
//
// The choice is in the address, and the page follows the address:
//   staff:   /results?termId=3&classId=1&sectionId=2   (no termId = current term)
//   teacher: /results?classId=1&sectionId=2
// A choice only changes the address (a new step for "Back");
// applyUrl() then loads what is missing and shows it.
//
//   GET /api/results/section   (core/services/results.ts)
@Component({
  selector: 'app-results-page',
  imports: [
    TranslatePipe,
    PageHeader,
    NumbersStrip,
    PickBoard,
    StateCard,
    ResultsCard,
    ResultsSelector,
  ],
  templateUrl: './results-page.html',
  styleUrl: './results-page.css',
})
export class ResultsPage implements OnInit {

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly permissions = inject(Permissions);
  private readonly language = inject(Language);
  private readonly apiMessageService = inject(ApiMessageService);

  private readonly termsService = inject(AcademicTermsService);
  private readonly yearsService = inject(AcademicYearsService);
  private readonly classesService = inject(SchoolClassesService);
  private readonly sectionsService = inject(SectionsService);
  private readonly assignmentsService = inject(TeacherAssignmentsService);
  private readonly resultsService = inject(ResultsService);

  private readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  readonly mode = computed<ResultsMode>(() => this.permissions.isTeacher() ? 'teacher' : 'staff');

  // Only the Admin can assign a teacher to a subject.
  readonly isAdmin = this.permissions.isAdmin;


  // ===== The lists =====

  // The lists are here: the address can be read.
  readonly isReady = signal(false);

  readonly terms = signal<TermOption[]>([]);            // newest first
  readonly classes = signal<SchoolClassSimpleDto[]>([]);
  readonly sections = signal<ActiveSectionDto[]>([]);   // of the chosen class
  readonly sectionsLoading = signal(false);

  // Teacher: their assignments in the current term.
  private readonly assignments = signal<TeacherAssignment[]>([]);

  // Teacher: each section once, also when they teach two subjects in it.
  readonly teacherSections = computed<TeacherSectionOption[]>(() => {
    const isArabic = this.isArabic();
    const options = new Map<string, TeacherSectionOption>();

    for (const a of this.assignments()) {
      const key = `${a.classId}-${a.sectionId}`;

      options.set(key, {
        key,
        classId: a.classId,
        sectionId: a.sectionId,
        label: isArabic
          ? `${a.classNameAr} · ${a.sectionAr}`
          : `${a.classNameEn} · ${a.sectionEn}`,
      });
    }

    return [...options.values()].sort((a, b) =>
      a.classId - b.classId || a.label.localeCompare(b.label));
  });


  // ===== The choice =====

  readonly termId = signal<number | null>(null);
  readonly classId = signal<number | null>(null);
  readonly sectionId = signal<number | null>(null);


  // ===== The results =====

  readonly results = signal<SectionResults | null>(null);
  readonly isLoading = signal(false);

  readonly errorMessage = signal('');

  // false after a 403: the error card shows no "Retry".
  readonly errorRetryable = signal(true);

  private retryAction: () => void = () => this.loadLists();

  readonly numbers = computed(() => {
    const results = this.results();
    return results && this.mode() === 'staff' ? summaryNumbers(results) : [];
  });

  // Teacher: they do not see the term in the navbar, so the line under the
  // title starts with it.
  readonly subtitle = computed(() => {
    const first = this.assignments()[0];

    if (this.mode() === 'staff') {
      return { key: 'RESULTS.SUBTITLE', params: {} };
    }

    return first
      ? {
        key: 'RESULTS.SUBTITLE_TEACHER_TERM',
        params: { term: this.isArabic() ? first.academicTermNameAr : first.academicTermNameEn },
      }
      : { key: 'RESULTS.SUBTITLE_TEACHER', params: {} };
  });

  // Staff: the active sections of the school, for the board.
  private readonly allSections = signal<Section[]>([]);

  // Nothing is chosen yet: every section, to open one.
  private readonly boardRows = computed<SectionRow[]>(
    () => this.mode() === 'teacher' ? this.assignments() : this.allSections()
  );

  readonly board = computed(() =>
    toSectionGroups(this.boardRows(), this.isArabic(), this.classes().map(c => c.schoolClassId))
  );

  onBoardPick(sectionId: number): void {

    const row = this.boardRows().find(r => r.sectionId === sectionId);

    if (row) {
      this.changeUrl({ classId: row.classId, sectionId });
    }
  }

  // Nothing to show yet: what to do.
  readonly emptyKey = computed(() => {
    if (this.mode() === 'staff') {
      return 'RESULTS.EMPTY.SELECT';
    }

    return this.teacherSections().length === 0
      ? 'RESULTS.EMPTY.NO_SECTIONS'
      : 'RESULTS.EMPTY.SELECT_TEACHER';
  });

  // A new request cancels the previous one, so an old answer never
  // replaces a newer choice.
  private sectionsRequest?: Subscription;
  private resultsRequest?: Subscription;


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

    if (this.mode() === 'teacher') {
      this.loadTeacherSections();
    } else {
      this.loadStaffLists();
    }
  }

  // GET /api/teacherassignments/mine (current term)
  private loadTeacherSections(): void {

    this.assignmentsService
      .getMyAssignments()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          if (!response.success) {
            this.showError(this.apiMessageService.getMessage(response));
            return;
          }

          this.assignments.set(response.data);
          this.isReady.set(true);
          this.applyUrl();
        },
        error: (error: HttpErrorResponse) => this.onRequestError('my sections', error),
      });
  }

  // The terms (with their year names) and the active classes.
  private loadStaffLists(): void {

    forkJoin({
      terms: this.termsService.getAcademicTerms(),
      years: this.yearsService.getAcademicYears(),
      classes: this.classesService.getActiveSchoolClasses(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ terms, years, classes }) => {

          const failed = [terms, years, classes].find(
            (response: ApiResponse<unknown>) => !response.success
          ) as ApiResponse<unknown> | undefined;

          if (failed) {
            this.showError(this.apiMessageService.getMessage(failed));
            return;
          }

          const yearNames = new Map(years.data.map(y => [y.academicYearId, y.yearName]));

          this.terms.set(
            terms.data
              .map(t => ({
                academicTermId: t.academicTermId,
                nameAr: t.nameAr,
                nameEn: t.nameEn,
                yearName: yearNames.get(t.academicYearId) ?? '',
                startDate: t.startDate,
                isCurrent: t.isCurrent,
                areGradesClosed: t.areGradesClosed,
              }))
              .sort((a, b) => b.startDate.localeCompare(a.startDate))
          );

          this.classes.set(classes.data);
          this.isReady.set(true);
          this.applyUrl();
          this.loadAllSections();
        },
        error: (error: HttpErrorResponse) => this.onRequestError('terms and classes', error),
      });
  }


  // GET /api/sections?isActive=true
  // If it fails, the lists above still choose a section.
  private loadAllSections(): void {
    this.sectionsService
      .getAllSections({ isActive: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => this.allSections.set(response.success ? response.data : []),
        error: (error: HttpErrorResponse) => console.error('Failed to load all sections:', error),
      });
  }


  // =========================
  // The user's choice → the address
  // =========================

  onTermChange(termId: number): void {
    this.changeUrl({ termId });
  }

  onClassChange(classId: number): void {
    this.changeUrl({ classId, sectionId: null });
  }

  onSectionChange(sectionId: number): void {
    this.changeUrl({ sectionId });
  }

  onTeacherSectionChange(option: TeacherSectionOption): void {
    this.changeUrl({ classId: option.classId, sectionId: option.sectionId });
  }

  private changeUrl(queryParams: Record<string, number | null>, replaceUrl = false): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }


  // =========================
  // The address → the page
  // =========================

  private applyUrl(): void {

    if (this.mode() === 'teacher') {
      this.applyTeacherUrl();
      return;
    }

    const terms = this.terms();
    const urlTerm = this.readId('termId');

    const term =
      terms.find(t => t.academicTermId === urlTerm)
      ?? terms.find(t => t.isCurrent)
      ?? terms[0];

    this.termId.set(term?.academicTermId ?? null);

    const urlClass = this.readId('classId');
    const classId = this.classes().some(c => c.schoolClassId === urlClass) ? urlClass : null;

    if (classId !== this.classId()) {
      this.classId.set(classId);
      this.sectionId.set(null);
      this.sections.set([]);
      this.loadSections();
      return;
    }

    // Still loading: loadSections() reads the address again when it ends.
    if (!this.sectionsLoading()) {
      this.applySection();
    }
  }

  private applyTeacherUrl(): void {

    const options = this.teacherSections();
    const key = `${this.readId('classId')}-${this.readId('sectionId')}`;
    const chosen = options.find(option => option.key === key);

    // One section only: it is chosen right away.
    if (!chosen && options.length === 1) {
      this.changeUrl({ classId: options[0].classId, sectionId: options[0].sectionId }, true);
      return;
    }

    this.classId.set(chosen?.classId ?? null);
    this.sectionId.set(chosen?.sectionId ?? null);
    this.loadResults();
  }

  // GET /api/sections/active-by-class/{classId}, then the section of the address.
  private loadSections(): void {

    this.sectionsRequest?.unsubscribe();
    this.clearResults();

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

    this.loadResults();
  }


  // =========================
  // GET /api/results/section
  // =========================

  private loadResults(): void {

    this.clearResults();

    const classId = this.classId();
    const sectionId = this.sectionId();

    if (classId === null || sectionId === null) {
      return;
    }

    this.retryAction = () => this.loadResults();
    this.isLoading.set(true);

    this.resultsRequest = this.resultsService
      .getSection({ academicTermId: this.termId() ?? undefined, classId, sectionId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.isLoading.set(false);

          if (!response.success || !response.data) {
            this.showError(this.apiMessageService.getMessage(response));
            return;
          }

          this.results.set(response.data);
        },
        error: (error: HttpErrorResponse) => {
          this.isLoading.set(false);
          this.onRequestError('the section results', error);
        },
      });
  }

  private clearResults(): void {
    this.resultsRequest?.unsubscribe();
    this.isLoading.set(false);
    this.errorMessage.set('');
    this.results.set(null);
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
}
