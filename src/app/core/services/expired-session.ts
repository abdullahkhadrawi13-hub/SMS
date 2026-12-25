import { DestroyRef, inject, Injectable } from '@angular/core';

import { User } from './user';

// When the session ends while the user is working (401 from the backend:
// the token is over, the password changed...), the login page opens at once.
// This service keeps what was not saved, and brings it back after the login:
//
//   1. A page with unsaved work calls watchDraft() once. It gives a function
//      that returns its draft (or null when there is nothing unsaved).
//   2. authInterceptor calls keep() on a 401, before the logout.
//   3. The login page opens takeReturnUrl(): the page that was open.
//   4. That page asks for its draft with takeDraft() once its data is loaded.
//
// Everything belongs to one user (userId): when someone else logs in on the
// same tab, it is deleted. It is in sessionStorage (like the token), so it
// survives a refresh of the login page and goes when the tab is closed.

const STORAGE_KEY = 'expiredSession';

// What a page wants to keep.
// key: what the draft belongs to, e.g. "grades:12" (the same key is used
// to ask for it again).
export interface UnsavedDraft {
  key: string;
  data: unknown;
}

interface StoredSession {
  userId: number;

  // The page that was open (null once the login page has used it).
  url: string | null;

  drafts: UnsavedDraft[];
}

@Injectable({
  providedIn: 'root'
})
export class ExpiredSession {

  private readonly user = inject(User);

  // One function for each open page that has something to keep.
  private readonly sources = new Set<() => UnsavedDraft | null>();


  // Called once by a page. It stops when the page is destroyed.
  watchDraft(
    source: () => UnsavedDraft | null,
    destroyRef: DestroyRef
  ): void {

    this.sources.add(source);
    destroyRef.onDestroy(() => this.sources.delete(source));
  }


  // The session has just ended (called before the user data is cleared).
  // url: the page that is open now.
  keep(url: string): void {

    const userId = this.user.getUser()?.userId;

    // Already logged out by an earlier 401 (several requests can fail
    // together): the first one has kept everything.
    if (userId === undefined) {
      return;
    }

    const drafts = [...this.sources]
      .map(source => source())
      .filter(draft => draft !== null);

    this.write({ userId, url, drafts });
  }


  // The page to open after the login, or null.
  // Called after the new user is set. Another user: everything is deleted.
  takeReturnUrl(): string | null {

    const stored = this.readForCurrentUser();

    if (!stored) {
      this.clear();
      return null;
    }

    // Used once: the next login opens the dashboard as usual.
    this.write({ ...stored, url: null });

    return stored.url;
  }


  // The draft kept under this key, or null. It is given once, then deleted.
  takeDraft<T>(key: string): T | null {

    const stored = this.readForCurrentUser();
    const draft = stored?.drafts.find(d => d.key === key);

    if (!stored || !draft) {
      return null;
    }

    this.write({
      ...stored,
      drafts: stored.drafts.filter(d => d !== draft)
    });

    return draft.data as T;
  }


  private readForCurrentUser(): StoredSession | null {

    try {
      const text = sessionStorage.getItem(STORAGE_KEY);
      const stored = text ? JSON.parse(text) as StoredSession : null;

      return stored && stored.userId === this.user.getUser()?.userId
        ? stored
        : null;
    } catch {
      return null;
    }
  }

  private write(session: StoredSession): void {

    if (session.url === null && session.drafts.length === 0) {
      this.clear();
      return;
    }

    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // sessionStorage is not available: nothing is kept (as before)
    }
  }

  private clear(): void {

    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // sessionStorage is not available
    }
  }
}
