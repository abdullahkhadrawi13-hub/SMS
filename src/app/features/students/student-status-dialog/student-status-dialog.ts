import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { forkJoin } from 'rxjs';

import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { TranslatePipe } from '@ngx-translate/core';

import { AcademicTerm } from '../../../core/models/academic-term';
import { ApiResponse } from '../../../core/models/api-response';
import { Student, StudentStatus } from '../../../core/models/student';
import { StudentAcademicRecord } from '../../../core/models/student-academic-record';
import { AcademicTermsService } from '../../../core/services/academic-terms';
import { ApiMessageService } from '../../../core/services/api-message';
import { Language } from '../../../core/services/language';
import { StudentAcademicRecordsService } from '../../../core/services/student-academic-records';
import { StateCard } from '../../../shared/components/state-card/state-card';
import { ActionResult } from '../../../shared/services/action-result';
import { getFullName } from '../../../shared/utils/person-name';

import { StudentTermRegistration } from '../student-term-registration/student-term-registration';


export interface StudentStatusDialogData {
  student: Student;
}

// Returned only after a successful save.
export interface StudentStatusDialogResult {
  changed: true;
}


// Why the status cannot be changed now.
type BlockedReason = 'NO_TERM' | 'NO_RECORD_GRADES_CLOSED' | 'GRADES_CLOSED';

// A student with no record in the current term: what the registration needs.
interface Registration {
  term: AcademicTerm;
  records: StudentAcademicRecord[];
}


// No "Graduated": only the rollover graduates a student.
const OPTIONS = [
  {
    value: StudentStatus.Active,
    labelKey: 'SHARED.STUDENT_STATUS.ACTIVE',
    hintKey: 'STUDENTS.STATUS_DIALOG.HINT.ACTIVE'
  },
  {
    value: StudentStatus.Inactive,
    labelKey: 'SHARED.STUDENT_STATUS.INACTIVE',
    hintKey: 'STUDENTS.STATUS_DIALOG.HINT.INACTIVE'
  },
  {
    value: StudentStatus.Transferred,
    labelKey: 'SHARED.STUDENT_STATUS.TRANSFERRED',
    hintKey: 'STUDENTS.STATUS_DIALOG.HINT.TRANSFERRED'
  }
];


// "Change student status": regular, withdrawn or transferred. Admin only.
// Opened from the ⋮ menu of the students table, with panelClass
// 'form-dialog' (full screen on the phone). Not for a graduated student.
//
// The status is saved on the student's record in the current term, so the
// dialog first reads the record and the term:
//   GET /api/studentacademicrecords/student/{studentId}
//   GET /api/academicterms/current
//   PUT /api/studentacademicrecords/{recordId}   (the same class and section)
//
// No record in the current term (withdrawn before the last rollover, for
// example): the registration form is shown instead of the options
// (student-term-registration), under its own title.
//
// No current term, or its grades are closed: the reason is shown instead.
@Component({
  selector: 'app-student-status-dialog',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    StateCard,
    StudentTermRegistration
  ],
  templateUrl: './student-status-dialog.html',
  styleUrl: './student-status-dialog.css',
  // The shared dialog layout (styles/dialogs.css)
  host: { class: 'fd' }
})
export class StudentStatusDialog {

  private readonly recordsService = inject(StudentAcademicRecordsService);
  private readonly termsService = inject(AcademicTermsService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly language = inject(Language);
  private readonly destroyRef = inject(DestroyRef);

  private readonly dialogRef =
    inject(MatDialogRef<StudentStatusDialog, StudentStatusDialogResult>);

  readonly student = inject<StudentStatusDialogData>(MAT_DIALOG_DATA).student;

  readonly options = OPTIONS;

  readonly studentName = computed(() =>
    getFullName(this.student, this.language.currentDirection() === 'rtl')
  );

  readonly loading = signal(true);
  readonly errorMessage = signal('');
  readonly errorRetryable = signal(true);
  readonly blocked = signal<BlockedReason | null>(null);
  readonly isSubmitting = signal(false);

  // Set when the student has no record in the current term.
  readonly registration = signal<Registration | null>(null);

  readonly titleKey = computed(() =>
    this.registration() || this.blocked() === 'NO_RECORD_GRADES_CLOSED'
      ? 'STUDENTS.REGISTER_DIALOG.TITLE'
      : 'STUDENTS.STATUS_DIALOG.TITLE'
  );

  // The student's record in the current term.
  readonly record = signal<StudentAcademicRecord | null>(null);

  readonly selected = signal<StudentStatus | null>(null);

  readonly isChanged = computed(() =>
    this.record() !== null && this.selected() !== this.record()!.studentStatus
  );

  // What the choice does, before it is saved. Nothing between withdrawn
  // and transferred: both hide the student in the same way.
  readonly effect = computed<'leaves' | 'returns' | null>(() => {

    if (!this.isChanged()) {
      return null;
    }

    if (this.selected() === StudentStatus.Active) {
      return 'returns';
    }

    return this.record()!.studentStatus === StudentStatus.Active ? 'leaves' : null;
  });


  constructor() {
    this.load();
  }


  load(): void {

    this.loading.set(true);
    this.errorMessage.set('');

    forkJoin({
      records: this.recordsService.getByStudent(this.student.studentId),
      term: this.termsService.getCurrentTerm()
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ records, term }) => {

          this.loading.set(false);

          const responses: ApiResponse<unknown>[] = [records, term];
          const failed = responses.find(response => !response.success);

          if (failed) {
            this.errorMessage.set(this.apiMessageService.getMessage(failed));
            return;
          }

          // Success with data: null = no term is marked current.
          const currentTerm = term.data;

          const record = (records.data ?? []).find(item =>
            item.academicTermId === currentTerm?.academicTermId
          );

          if (!currentTerm) {
            this.blocked.set('NO_TERM');
          } else if (currentTerm.areGradesClosed) {
            this.blocked.set(record ? 'GRADES_CLOSED' : 'NO_RECORD_GRADES_CLOSED');
          } else if (!record) {
            this.registration.set({ term: currentTerm, records: records.data ?? [] });
          } else {
            this.record.set(record);
            this.selected.set(record.studentStatus);
          }
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the student status:', error);

          this.loading.set(false);
          this.errorMessage.set(this.apiMessageService.getErrorMessage(error));
          this.errorRetryable.set(this.apiMessageService.canRetry(error));
        }
      });
  }


  save(): void {

    const record = this.record();
    const studentStatus = this.selected();

    if (!record || studentStatus === null || !this.isChanged() || this.isSubmitting()) {
      return;
    }

    this.setSubmitting(true);

    this.recordsService
      .updateRecord(record.studentAcademicRecordId, {
        classId: record.classId,
        sectionId: record.sectionId,
        studentStatus
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {

          this.setSubmitting(false);

          if (!response.success) {
            this.actionResult.show('error', this.apiMessageService.getMessage(response));
            return;
          }

          this.dialogRef.close({ changed: true });
          this.actionResult.show('success', this.apiMessageService.getMessage(response));
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to change the student status:', error);

          this.setSubmitting(false);
          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        }
      });
  }


  // The registration form saved the student in the current term.
  onRegistered(message: string): void {
    this.dialogRef.close({ changed: true });
    this.actionResult.show('success', message);
  }


  close(): void {
    this.dialogRef.close();
  }


  // No closing by Escape or a click outside while the request runs.
  setSubmitting(isSubmitting: boolean): void {
    this.isSubmitting.set(isSubmitting);
    this.dialogRef.disableClose = isSubmitting;
  }
}
