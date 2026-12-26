import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiResponse } from '../models/api-response';
import { PagedResult } from '../models/paged-result';
import {
  CreateUserRequest,
  ResetPasswordRequest,
  UpdateUserRequest,
  UserAccount
} from '../models/user-account';
import { UserRole } from '../models/user-role';
import { environment } from '../../../environments/environment';


// Users API (API Reference, section 3). Admin only.
//
// Not the same as the User service (core/services/user.ts), which keeps the
// logged-in user. This one manages the accounts of other users.
// The Admin accounts page (Settings) uses all of it; the students, teachers
// and parents pages only reset passwords.
@Injectable({
  providedIn: 'root',
})
export class UserAccountsService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl =
    `${environment.apiUrl}/users`;


  // GET /api/users?role=
  // The accounts of one role, in one page. 100 is the most the API gives:
  // enough for the Admins and Assistant Principals of a school.
  getUsersByRole(
    role: UserRole
  ): Observable<ApiResponse<PagedResult<UserAccount>>> {

    const params = new HttpParams()
      .set('pageNumber', 1)
      .set('pageSize', 100)
      .set('role', role);

    return this.http.get<ApiResponse<PagedResult<UserAccount>>>(
      this.apiUrl,
      { params }
    );
  }


  // GET /api/users/{userId}
  getUser(userId: number): Observable<ApiResponse<UserAccount>> {

    return this.http.get<ApiResponse<UserAccount>>(
      `${this.apiUrl}/${userId}`
    );
  }


  // POST /api/auth/createUser (an Admin or an Assistant Principal)
  createUser(request: CreateUserRequest): Observable<ApiResponse<null>> {

    return this.http.post<ApiResponse<null>>(
      `${environment.apiUrl}/auth/createUser`,
      request
    );
  }


  // PUT /api/users/{userId}
  updateUser(
    userId: number,
    request: UpdateUserRequest
  ): Observable<ApiResponse<unknown>> {

    return this.http.put<ApiResponse<unknown>>(
      `${this.apiUrl}/${userId}`,
      request
    );
  }


  // PUT /api/users/{userId}/status?isActive=
  // Deactivating signs the user out at once. 400 on the Admin's own account.
  updateUserStatus(
    userId: number,
    isActive: boolean
  ): Observable<ApiResponse<unknown>> {

    return this.http.put<ApiResponse<unknown>>(
      `${this.apiUrl}/${userId}/status`,
      null,
      { params: new HttpParams().set('isActive', isActive) }
    );
  }


  // POST /api/users/{userId}/reset-password
  // Any user, any role. Takes about a second (password hashing is slow
  // on purpose), so the caller shows a loading state.
  resetPassword(
    userId: number,
    request: ResetPasswordRequest
  ): Observable<ApiResponse<null>> {

    return this.http.post<ApiResponse<null>>(
      `${this.apiUrl}/${userId}/reset-password`,
      request
    );
  }
}
