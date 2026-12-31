import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';

import {
  AiAnswer,
  AiChatMessage,
  TimetableSuggestion,
  TimetableSuggestionError
} from '../models/ai-assistant';
import { Auth } from './auth';
import { Language } from './language';
import { environment } from '../../../environments/environment';

// The assistant reads at most this many earlier messages.
const MAX_HISTORY = 12;


// The AI assistant: a service of its own (ai/agent), not the backend API.
// It is read only, and asks the backend with the token of the logged-in
// user, so it sees only what this user may see.
@Injectable({
  providedIn: 'root',
})
export class AiAssistantService {

  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly language = inject(Language);
  private readonly router = inject(Router);

  // POST /ask. history: the earlier messages, so "and grade 6?" is understood.
  // page: the open page, so "this page" and "this student" are understood.
  ask(question: string, history: AiChatMessage[]): Observable<AiAnswer> {
    return this.http.post<AiAnswer>(`${environment.aiUrl}/ask`, {
      question,
      token: this.auth.getToken(),
      language: this.language.currentDirection() === 'rtl' ? 'ar' : 'en',
      history: history.slice(-MAX_HISTORY).map(message => ({
        role: message.role,
        content: message.drafts?.some(draft => draft.state === 'saved')
          ? `${message.content}\n(The user pressed Save: this attendance is saved.)`
          : message.content,
      })),
      page: this.router.url,
    });
  }

  // POST /timetable/suggest (Admin). It only reads the saved inputs.
  // weeks: class id → lessons a week, as the admin wants them.
  // replace: suggest again for the classes that are already complete too.
  suggestTimetable(
    academicTermId: number,
    weeks: Record<number, number>,
    replace: boolean
  ): Observable<TimetableSuggestion | TimetableSuggestionError> {
    return this.http.post<TimetableSuggestion | TimetableSuggestionError>(
      `${environment.aiUrl}/timetable/suggest`,
      { token: this.auth.getToken(), academicTermId, weeks, replace }
    );
  }
}
