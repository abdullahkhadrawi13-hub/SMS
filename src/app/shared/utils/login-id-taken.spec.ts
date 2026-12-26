import { HttpErrorResponse } from '@angular/common/http';

import { isLoginIdTaken } from './login-id-taken';

const refused = (messageEn: string, status = 400) =>
  new HttpErrorResponse({ status, error: { success: false, messageAr: '', messageEn, data: null } });

describe('isLoginIdTaken', () => {

  it('knows the two messages of the backend, whatever the case', () => {
    expect(isLoginIdTaken(refused('Login ID already exists.'))).toBe(true);
    expect(isLoginIdTaken(refused('This login ID is already used by another user.'))).toBe(true);
  });

  it('leaves the other errors alone', () => {
    expect(isLoginIdTaken(refused('Validation failed: Login ID is required.'))).toBe(false);
    expect(isLoginIdTaken(refused('This student is already linked to this parent.'))).toBe(false);
    expect(isLoginIdTaken(new HttpErrorResponse({ status: 0 }))).toBe(false);
  });
});
