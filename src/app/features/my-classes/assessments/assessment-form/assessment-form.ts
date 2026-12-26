import { Component, computed, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { TranslatePipe } from '@ngx-translate/core';

import { ApiMessageService } from '../../../../core/services/api-message';
import { AssessmentsService } from '../../../../core/services/assessments';
import { ActionResult } from '../../../../shared/services/action-result';
import { Assessment } from '../../../../core/models/assessment';

import { formatNumber } from '../../../subjects/shared/subjects-shared';
import {
  arabicNameValidator,
  COMPONENT_NAME_MAX_LENGTH,
  englishNameValidator,
  MAX_MARK_LIMIT,
  maxMarkValidator,
} from '../../../subjects/subject-plans/plan-validators';
import {
  errorsCountKey,
  focusFirstInvalid,
  restartWhenCleared,
  showFieldError,
  useDiscardOnClose,
} from '../../../subjects/shared/subjects-form-dialog';
import { nameTakenValidator, suggestNames, toEnglishName } from '../assessment-names';
import { AssessmentFormData } from '../assessments';


// Add an assessment under an open component, or edit one the teacher added
// (POST /api/assessments, PUT /api/assessments/{id}, API Reference section 9).
// The order is not shown and not sent (PR #42): the backend puts a new
// assessment after the last one, and an edited one keeps its place.
// A 409 (someone saved at the same moment) shows the backend's message,
// reloads the page's list behind the dialog, and keeps the dialog open
// with what was typed, so pressing Save again works.
// Both requests return the assessment; the dialog closes with it.
//
// Adding starts with the next names ("كويز 4" / "Quiz 4") and the max mark of
// the last assessment, so a usual quiz needs no typing. While the English name
// is the suggested one, it follows the Arabic name (see followArabicName()).
// A name that is already in the component is an error here (the backend
// accepts it): the grade sheet would have two columns with the same title.
//
// The shared form dialog look (navy & gold, 13 Nov 2026), like the class
// and plan component forms: a plain dialog (not in the URL) that asks
// "Discard changes?" before closing with unsaved changes, errors shown at
// the right time (showFieldError), the first wrong field focused on save.
// Opened by the assessments page with panelClass 'form-dialog'.
@Component({
  selector: 'app-assessment-form',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
  ],
  templateUrl: './assessment-form.html',
  styleUrl: './assessment-form.css',
  host: {
    // The shared form dialog layout in styles.css (.fd, .fd-head, .fd-body…)
    class: 'fd',
  },
})
export class AssessmentForm {

  private readonly fb = inject(FormBuilder);

  private readonly dialogRef =
    inject(MatDialogRef<AssessmentForm, Assessment>);

  private readonly assessmentsService = inject(AssessmentsService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly data = inject<AssessmentFormData>(MAT_DIALOG_DATA);

  readonly isEditMode = this.data.mode === 'edit';

  readonly isSubmitting = signal(false);

  // "N fields need fixing" next to the buttons, after a save with errors.
  readonly submitAttempted = signal(false);
  readonly invalidCount = signal(0);
  readonly errorsKey = computed(() => errorsCountKey(this.invalidCount()));

  readonly nameMaxLength = COMPONENT_NAME_MAX_LENGTH;

  readonly maxMarkLimit = formatNumber(MAX_MARK_LIMIT);

  readonly componentWeight = formatNumber(this.data.component.weight);


  // Add mode: what the fields start with.
  private readonly suggested = this.isEditMode
    ? null
    : suggestNames(this.data.component, this.data.siblings);

  private readonly lastMaxMark = this.data.siblings.at(-1)?.maxMark ?? null;


  // Edit mode: the assessment has marks, so its max mark cannot change.
  readonly maxMarkLocked = this.data.assessment?.hasGrades ?? false;

  readonly assessmentForm = this.fb.group({

    nameAr: [
      this.data.assessment?.nameAr ?? this.suggested?.nameAr ?? '',
      [Validators.required, Validators.maxLength(COMPONENT_NAME_MAX_LENGTH), arabicNameValidator, nameTakenValidator(this.data.siblings, 'nameAr')],
    ],

    nameEn: [
      this.data.assessment?.nameEn ?? this.suggested?.nameEn ?? '',
      [Validators.required, Validators.maxLength(COMPONENT_NAME_MAX_LENGTH), englishNameValidator, nameTakenValidator(this.data.siblings, 'nameEn')],
    ],

    // Disabled when students have marks: the backend refuses a new max mark
    // then. (getRawValue() still sends the current one.)
    maxMark: [
      {
        value: (this.data.assessment?.maxMark ?? (this.isEditMode ? null : this.lastMaxMark)) as number | null,
        disabled: this.maxMarkLocked,
      },
      [Validators.required, maxMarkValidator],
    ],
  });


  // ✕, Cancel, backdrop click and Esc: asks first when something changed.
  readonly closing = useDiscardOnClose({
    isDirty: () => this.assessmentForm.dirty,
    isBusy: () => this.isSubmitting(),
  });


  constructor() {

    // Keep the error count up to date while the user fixes the fields.
    this.assessmentForm.statusChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.invalidCount.set(this.countInvalid()));

    const c = this.assessmentForm.controls;
    restartWhenCleared([c.nameAr, c.nameEn, c.maxMark], this.destroyRef);

    if (!this.isEditMode) {
      this.followArabicName();
    }
  }


  // The teacher changed the suggested Arabic name: the English one must not
  // stay "Quiz 4" beside "واجب 1". A usual name is written in English too
  // ("Homework 1"); otherwise the field is emptied for the teacher to fill.
  // It stops as soon as the teacher types an English name.
  private followArabicName(): void {

    const { nameAr, nameEn } = this.assessmentForm.controls;

    nameAr.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(value => {

        if (nameEn.dirty) {
          return;
        }

        const text = (value ?? '').trim();

        nameEn.setValue(
          text === this.suggested?.nameAr
            ? this.suggested.nameEn
            : toEnglishName(text) ?? ''
        );
      });
  }


  // A field that still has its suggested value: selected on focus,
  // so typing replaces it.
  selectSuggestion(event: FocusEvent, name: keyof typeof this.assessmentForm.controls): void {

    if (!this.isEditMode && !this.assessmentForm.controls[name].dirty) {
      (event.target as HTMLInputElement).select();
    }
  }


  // Wrong characters at once, other errors on leaving the field,
  // an empty field after pressing the button (see showFieldError()).
  isInvalid(name: keyof typeof this.assessmentForm.controls): boolean {
    return showFieldError(this.assessmentForm.controls[name], this.submitAttempted());
  }


  private countInvalid(): number {
    return Object.values(this.assessmentForm.controls)
      .filter((control: AbstractControl) => control.invalid)
      .length;
  }


  onSubmit(): void {

    // The button keeps its colour while saving, so guard here instead.
    if (this.isSubmitting()) {
      return;
    }

    if (this.assessmentForm.invalid) {
      this.assessmentForm.markAllAsTouched();

      this.submitAttempted.set(true);
      this.invalidCount.set(this.countInvalid());

      focusFirstInvalid(this.host);
      return;
    }

    const value = this.assessmentForm.getRawValue();

    const body = {
      nameAr: (value.nameAr ?? '').trim(),
      nameEn: (value.nameEn ?? '').trim(),
      maxMark: Number(value.maxMark),
    };

    const assessment = this.data.assessment;

    const request = this.isEditMode && assessment
      ? this.assessmentsService.updateAssessment(assessment.assessmentId, body)
      : this.assessmentsService.createAssessment({
          ...body,
          teacherAssignmentId: this.data.teacherAssignmentId,
          subjectPlanComponentId: this.data.component.subjectPlanComponentId,
        });

    this.isSubmitting.set(true);

    request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.isSubmitting.set(false);

          if (!response.success) {
            this.actionResult.show(
              'error',
              this.apiMessageService.getMessage(response)
            );
            return;
          }

          this.dialogRef.close(response.data);

          this.actionResult.show(
            'success',
            this.apiMessageService.getMessage(response)
          );
        },

        error: (error: HttpErrorResponse) => {

          console.error('Failed to save assessment:', error);

          this.isSubmitting.set(false);

          // 409: the list behind the dialog may be out of date.
          if (error.status === 409) {
            this.data.reloadList();
          }

          this.actionResult.show(
            'error',
            this.apiMessageService.getErrorMessage(error)
          );
        },
      });
  }

}