import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { MatDialog } from '@angular/material/dialog';

import { Student } from '../../core/models/student';
import { ApiMessageService } from '../../core/services/api-message';
import { Students } from '../../core/services/students';
import {
  ResetPasswordDialog,
  ResetPasswordDialogData,
  ResetPasswordResult
} from '../../shared/components/reset-password-dialog/reset-password-dialog';
import { ActionResult } from '../../shared/services/action-result';
import { getAvatarTone } from '../../shared/utils/person-name';

import {
  StudentStatusDialog,
  StudentStatusDialogData,
  StudentStatusDialogResult
} from './student-status-dialog/student-status-dialog';


// What the Admin does to one student besides editing: the ⋮ menu of the
// students list and the buttons of the student's page.
// Call it in a field of the page (its injection context).
// changed: the student is not the same any more, load again.
export function studentActions(changed: () => void) {

  const dialog = inject(MatDialog);
  const studentsService = inject(Students);
  const apiMessageService = inject(ApiMessageService);
  const actionResult = inject(ActionResult);
  const destroyRef = inject(DestroyRef);

  return {

    // Activates / deactivates the account.
    toggleAccount(student: Student): void {

      studentsService
        .updateStudentStatus(student.studentId, !student.isActive)
        .pipe(takeUntilDestroyed(destroyRef))
        .subscribe({
          next: response => {

            if (response.success) {
              changed();
            }

            actionResult.show(
              response.success ? 'success' : 'error',
              apiMessageService.getMessage(response)
            );
          },

          error: (error: HttpErrorResponse) => {
            console.error('Failed to update student status:', error);
            actionResult.show('error', apiMessageService.getErrorMessage(error));
          }
        });
    },

    // Opens "Change student status" (regular / withdrawn / transferred).
    changeStatus(student: Student): void {

      dialog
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
        .pipe(takeUntilDestroyed(destroyRef))
        .subscribe(result => {
          if (result?.changed) {
            changed();
          }
        });
    },

    // Opens "Reset password" (POST /api/users/{userId}/reset-password).
    resetPassword(student: Student): void {

      dialog
        .open<ResetPasswordDialog, ResetPasswordDialogData, ResetPasswordResult>(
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
        )
        .afterClosed()
        .pipe(takeUntilDestroyed(destroyRef))
        .subscribe(result => {
          if (result) {
            changed();
          }
        });
    }

  };
}
