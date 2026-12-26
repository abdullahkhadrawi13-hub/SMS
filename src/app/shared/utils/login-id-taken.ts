import { HttpErrorResponse } from '@angular/common/http';

import { ApiResponse } from '../../core/models/api-response';

// Did the backend refuse the save because the login ID is used by someone else?
// The student, teacher and parent forms mark the login ID field then.
//
// The API sends no error code, so this reads the English message:
//   adding a student, teacher or parent, and editing a student:
//     "Login ID already exists."
//   editing a teacher or a parent:
//     "This login ID is already used by another user."
// The case is ignored (/i): one says "Login ID", the other "login ID".
//
// If the backend changes that text, the message still shows in the dialog;
// only the red field is lost.
export function isLoginIdTaken(error: HttpErrorResponse): boolean {

  const response = error.error as Partial<ApiResponse<unknown>> | null;
  const message = response?.messageEn ?? '';

  return (error.status === 400 || error.status === 409)
    && /login\s*id/i.test(message)
    && /already/i.test(message);
}
