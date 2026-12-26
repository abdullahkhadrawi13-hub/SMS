import { LoginResponse } from './login-response';
import { UserRole } from './user-role';


// User accounts (API Reference, section 3: Authentication & Users).
// Admin only.


// One account (GET /api/users and GET /api/users/{userId}):
// the login's user, without the token.
export type UserAccount = Omit<LoginResponse, 'token'>;


// PUT /api/users/{userId}. Every field is required.
// The role and the password are not here: the role never changes.
export type UpdateUserRequest = Omit<
  UserAccount,
  'userId' | 'role' | 'isActive' | 'mustChangePassword'
>;


// POST /api/auth/createUser: an Admin or an Assistant Principal only.
// Any other role is refused (400): teachers, students and parents are
// created by their own endpoints.
export interface CreateUserRequest extends UpdateUserRequest {
  role: UserRole;
  temporaryPassword: string;
}


// POST /api/users/{userId}/reset-password
//
// adminPassword:     the logged-in Admin's own password, to confirm.
//                    Wrong → 400 "Admin password is incorrect.".
//                    5 wrong (here, at login or in the rollover) → 429.
// temporaryPassword: the user's new password, 8 to 100 characters.
//                    The user must change it at the next login
//                    (mustChangePassword becomes true), and every older
//                    token of the user stops working at once.
//
// Success: 200 with data: null.
export interface ResetPasswordRequest {
  adminPassword: string;
  temporaryPassword: string;
}
