import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Subject, catchError, forkJoin, of, switchMap } from 'rxjs';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { TranslatePipe } from '@ngx-translate/core';

import { AcademicTerm } from '../../../core/models/academic-term';
import { ApiResponse } from '../../../core/models/api-response';
import { SchoolClass, SchoolClassSimpleDto } from '../../../core/models/school-class';
import { ActiveSectionDto, SectionSimpleDto } from '../../../core/models/section';
import { Student, StudentStatus } from '../../../core/models/student';
import { StudentAcademicRecord } from '../../../core/models/student-academic-record';
import { AcademicTermsService } from '../../../core/services/academic-terms';
import { AcademicYearsService } from '../../../core/services/academic-years';
import { ApiMessageService } from '../../../core/services/api-message';
import { Language } from '../../../core/services/language';
import { SchoolClassesService } from '../../../core/services/school-classes';
import { SectionsService } from '../../../core/services/sections';
import { StudentAcademicRecordsService } from '../../../core/services/student-academic-records';
import { StateCard } from '../../../shared/components/state-card/state-card';
import { StudentStatusBadge } from '../../../shared/components/student-status/student-status';
import { ActionResult } from '../../../shared/services/action-result';


// Where the student was last registered, with its names.
interface LastRegistration {
  record: StudentAcademicRecord;
  term: AcademicTerm;
  schoolClass: SchoolClass;
  section: SectionSimpleDto | undefined;
}

// Why the class or the section is not chosen in advance.
type ChoiceNote = 'NEW_YEAR' | 'CLASS_OFF' | 'SECTION_OFF';


// Registers a student who has no record in the current term: withdrawn
// before the last rollover and back now, for example. Editing the student
// does not do it when the class and the section stay the same (API
// Reference, section 4), so a record is created here:
//   POST /api/studentacademicrecords   (always as "regular")
//
// Shown inside the "Change student status" dialog, in place of its options.
//
// The last class and section are chosen in advance only when the last
// registration was in the same year: in a new year the class usually
// changes, so the Admin chooses it.
@Component({
  selector: 'app-student-term-registration',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    StateCard,
    StudentStatusBadge
  ],
  templateUrl: './student-term-registration.html',
  styleUrl: './student-term-registration.css'
})
export class StudentTermRegistration implements OnInit {

  private readonly recordsService = inject(StudentAcademicRecordsService);
  private readonly termsService = inject(AcademicTermsService);
  private readonly yearsService = inject(AcademicYearsService);
  private readonly classesService = inject(SchoolClassesService);
  private readonly sectionsService = inject(SectionsService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly language = inject(Language);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly student = input.required<Student>();

  // The current term, its grades open.
  readonly term = input.required<AcademicTerm>();

  // The student's records, all in other terms.
  readonly records = input.required<StudentAcademicRecord[]>();

  readonly submittingChange = output<boolean>();
  readonly registered = output<string>();   // the backend's message
  readonly cancelled = output<void>();

  readonly loading = signal(true);
  readonly errorMessage = signal('');
  readonly errorRetryable = signal(true);

  readonly last = signal<LastRegistration | null>(null);
  readonly note = signal<ChoiceNote | null>(null);

  private readonly yearNames = signal(new Map<number, string>());

  readonly classes = signal<SchoolClassSimpleDto[]>([]);
  readonly sections = signal<ActiveSectionDto[]>([]);
  readonly loadingSections = signal(false);
  readonly sectionsFailed = signal(false);

  readonly classId = signal<number | null>(null);
  readonly sectionId = signal<number | null>(null);

  // The errors show only after pressing "Register".
  readonly submitAttempted = signal(false);
  readonly isSubmitting = signal(false);

  private readonly classChosen = new Subject<number>();

  readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  readonly sectionPlaceholderKey = computed(() => {

    if (this.classId() === null) {
      return 'STUDENTS_FORM.PLACEMENT.SECTION_FIRST';
    }

    if (this.loadingSections()) {
      return 'STUDENTS_FORM.PLACEMENT.LOADING_SECTIONS';
    }

    return this.sections().length === 0 && !this.sectionsFailed()
      ? 'STUDENTS_FORM.PLACEMENT.NO_SECTIONS'
      : 'STUDENTS_FORM.PLACEMENT.SELECT_SECTION';
  });

  readonly classInvalid = computed(() => this.submitAttempted() && this.classId() === null);

  readonly sectionInvalid = computed(() =>
    this.submitAttempted() && this.classId() !== null
    && !this.loadingSections() && this.sectionId() === null
  );


  constructor() {
    // A new class cancels the sections request of the one before it.
    this.classChosen
      .pipe(
        switchMap(classId =>
          this.sectionsService.getActiveSectionsByClass(classId).pipe(
            catchError((error: HttpErrorResponse) => {
              console.error('Failed to load sections:', error);
              return of(null);
            })
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe(response => {
        this.loadingSections.set(false);
        this.sectionsFailed.set(!response?.success);
        this.sections.set(response?.success ? response.data : []);
      });
  }


  ngOnInit(): void {
    this.load();
  }


  // The names of the terms and years, the active classes, and where the
  // student was last.
  load(): void {

    this.loading.set(true);
    this.errorMessage.set('');

    forkJoin({
      terms: this.termsService.getAcademicTerms(),
      years: this.yearsService.getAcademicYears(),
      classes: this.classesService.getActiveSchoolClasses()
    })
      .pipe(
        switchMap(({ terms, years, classes }) => {

          const failed = this.findFailed(terms, years, classes);

          if (failed) {
            return of({ failed, last: null });
          }

          this.yearNames.set(new Map(years.data.map(y => [y.academicYearId, y.yearName])));
          this.classes.set(classes.data);

          const found = this.findLastRecord(terms.data);

          if (!found) {
            return of({ failed: undefined, last: null });
          }

          // Every section of that class, the inactive ones too: the last
          // one may be inactive now.
          return forkJoin({
            schoolClass: this.classesService.getSchoolClass(found.record.classId),
            sections: this.sectionsService.getSectionsByClass(found.record.classId)
          }).pipe(
            switchMap(({ schoolClass, sections }) => of({
              failed: this.findFailed(schoolClass, sections),
              last: { ...found, schoolClass: schoolClass.data, sections: sections.data }
            }))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ failed, last }) => {

          this.loading.set(false);

          if (failed) {
            this.errorMessage.set(this.apiMessageService.getMessage(failed));
            return;
          }

          if (last) {
            this.showLast(last, last.sections);
          }
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the registration form:', error);

          this.loading.set(false);
          this.errorMessage.set(this.apiMessageService.getErrorMessage(error));
          this.errorRetryable.set(this.apiMessageService.canRetry(error));
        }
      });
  }


  onClassChange(value: string): void {

    const classId = Number(value);

    this.classId.set(classId);
    this.sectionId.set(null);
    this.sections.set([]);
    this.note.set(null);
    this.sectionsFailed.set(false);
    this.loadingSections.set(true);

    this.classChosen.next(classId);
  }


  onSectionChange(value: string): void {
    this.sectionId.set(Number(value));
    this.note.set(null);
  }


  register(): void {

    if (this.isSubmitting()) {
      return;
    }

    this.submitAttempted.set(true);

    const classId = this.classId();
    const sectionId = this.sectionId();

    if (classId === null || sectionId === null) {
      this.host.nativeElement
        .querySelector<HTMLElement>(classId === null ? '#str-class' : '#str-section')
        ?.focus();
      return;
    }

    this.setSubmitting(true);

    this.recordsService
      .createRecord({
        studentId: this.student().studentId,
        academicTermId: this.term().academicTermId,
        classId,
        sectionId,
        studentStatus: StudentStatus.Active
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {

          this.setSubmitting(false);

          const message = this.apiMessageService.getMessage(response);

          if (response.success) {
            this.registered.emit(message);
          } else {
            this.actionResult.show('error', message);
          }
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to register the student:', error);

          this.setSubmitting(false);
          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        }
      });
  }


  // =========================
  // Names
  // =========================

  className(c: SchoolClassSimpleDto): string {
    return this.isArabic() ? c.classNameAr : c.classNameEn;
  }

  sectionName(s: ActiveSectionDto | undefined): string {
    return (this.isArabic() ? s?.sectionAr : s?.sectionEn) ?? '';
  }

  termParams(term: AcademicTerm): { term: string; year: string } {
    return {
      term: this.isArabic() ? term.nameAr : term.nameEn,
      year: this.yearNames().get(term.academicYearId) ?? ''
    };
  }


  // =========================
  // Helpers
  // =========================

  // The record of the latest term.
  private findLastRecord(
    terms: AcademicTerm[]
  ): { record: StudentAcademicRecord; term: AcademicTerm } | undefined {

    return this.records()
      .flatMap(record => {
        const term = terms.find(t => t.academicTermId === record.academicTermId);
        return term ? [{ record, term }] : [];
      })
      .sort((a, b) => b.term.startDate.localeCompare(a.term.startDate))[0];
  }


  private showLast(
    last: Omit<LastRegistration, 'section'>,
    classSections: SectionSimpleDto[]
  ): void {

    const section = classSections.find(s => s.sectionId === last.record.sectionId);

    this.last.set({ ...last, section });

    if (last.term.academicYearId !== this.term().academicYearId) {
      this.note.set('NEW_YEAR');
      return;
    }

    if (!last.schoolClass.isActive) {
      this.note.set('CLASS_OFF');
      return;
    }

    this.classId.set(last.record.classId);
    this.sections.set(classSections.filter(s => s.isActive));

    if (section?.isActive) {
      this.sectionId.set(section.sectionId);
    } else if (section) {
      this.note.set('SECTION_OFF');
    }
  }


  private findFailed(...responses: ApiResponse<unknown>[]): ApiResponse<unknown> | undefined {
    return responses.find(response => !response.success);
  }


  private setSubmitting(isSubmitting: boolean): void {
    this.isSubmitting.set(isSubmitting);
    this.submittingChange.emit(isSubmitting);
  }
}
