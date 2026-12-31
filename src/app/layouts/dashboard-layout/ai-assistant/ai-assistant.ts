import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { AiAttendanceDraft, AiChatMessage } from '../../../core/models/ai-assistant';
import { AiAssistantService } from '../../../core/services/ai-assistant';
import { ApiMessageService } from '../../../core/services/api-message';
import { AttendanceService } from '../../../core/services/attendance';
import { User } from '../../../core/services/user';
import { UserRole } from '../../../core/models/user-role';
import { toAnswerBlocks } from './answer-blocks';
import { AttendanceDraftCard } from './attendance-draft-card';


// Ready questions in an empty chat (AI_ASSISTANT.ASK.*), so the user sees
// what the assistant can do.
const SUGGESTIONS: Record<UserRole, string[]> = {
  [UserRole.Admin]: ['SUMMARY', 'ABSENT_TODAY'],
  [UserRole.AssistantPrincipal]: ['SUMMARY', 'ABSENT_TODAY'],
  [UserRole.Teacher]: ['SUMMARY', 'MY_LESSONS'],
  [UserRole.Student]: ['MY_STATUS', 'MY_LESSONS'],
  [UserRole.Parent]: ['CHILDREN_STATUS', 'CHILDREN_LESSONS']
};


// The AI assistant: a round button at the bottom corner of every page, and
// the chat it opens. The page behind stays usable.
//
// The conversation lives here only: it stays while moving between pages, and
// goes with the layout at logout, so the next user never sees it.
@Component({
  selector: 'app-ai-assistant',
  imports: [
    NgTemplateOutlet,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    AttendanceDraftCard
  ],
  templateUrl: './ai-assistant.html',
  styleUrl: './ai-assistant.css',
})
export class AiAssistant {

  private readonly service = inject(AiAssistantService);
  private readonly attendanceService = inject(AttendanceService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly translate = inject(TranslateService);
  private readonly user = inject(User);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  readonly suggestions = computed(() => {
    const role = this.user.user()?.role;
    return role === undefined ? [] : SUGGESTIONS[role];
  });

  readonly isOpen = signal(false);
  readonly isLoading = signal(false);
  readonly hasFailed = signal(false);

  // What is typed and not sent yet (kept when the chat is closed).
  readonly draft = signal('');

  private readonly messages = signal<AiChatMessage[]>([]);

  readonly chat = computed(() =>
    this.messages().map(message => ({
      isUser: message.role === 'user',
      text: message.content,
      blocks: message.role === 'user' ? [] : toAnswerBlocks(message.content),
      drafts: message.drafts ?? []
    }))
  );

  readonly isSaving = computed(() =>
    this.chat().some(message => message.drafts.some(draft => draft.state === 'saving'))
  );

  private readonly openButton = viewChild<ElementRef<HTMLElement>>('openButton');
  private readonly questionInput = viewChild<ElementRef<HTMLElement>>('questionInput');
  private readonly messagesArea = viewChild<ElementRef<HTMLElement>>('messagesArea');


  constructor() {

    // The last question goes to the top, so a long answer is read from
    // its beginning.
    afterRenderEffect(() => {
      this.chat();
      this.isLoading();
      this.hasFailed();

      const area = this.messagesArea()?.nativeElement;
      const questions = area?.querySelectorAll<HTMLElement>('.question');
      const last = questions?.[questions.length - 1];

      if (area && last) {
        area.scrollTop = last.offsetTop - area.offsetTop - 12;
      }
    });

  }


  open(): void {
    this.isOpen.set(true);
    this.focusAfterRender(() => this.questionInput());
  }

  close(): void {
    this.isOpen.set(false);
    this.focusAfterRender(() => this.openButton());
  }

  startNewChat(): void {
    this.messages.set([]);
    this.hasFailed.set(false);
    this.questionInput()?.nativeElement.focus();
  }

  askSuggestion(key: string): void {
    this.draft.set(this.translate.instant('AI_ASSISTANT.ASK.' + key));
    this.send();
    this.questionInput()?.nativeElement.focus();
  }

  send(event?: Event): void {

    event?.preventDefault();

    const question = this.draft().trim();

    if (!question || this.isLoading()) {
      return;
    }

    const history = this.messages();

    this.messages.set([...history, { role: 'user', content: question }]);
    this.draft.set('');
    this.hasFailed.set(false);
    this.isLoading.set(true);

    this.service
      .ask(question, history)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ answer, actions }) => {
          this.isLoading.set(false);
          this.messages.update(messages => [
            ...messages,
            { role: 'assistant', content: answer, drafts: actions }
          ]);
        },
        error: () => {
          // The question goes back to the field, to send it again
          // (unless another one is being typed).
          this.isLoading.set(false);
          this.hasFailed.set(true);
          this.messages.set(history);
          this.draft.update(draft => draft || question);
        }
      });
  }


  // The user checked the attendance the assistant prepared and pressed Save.
  // The backend checks again who may record it, the day and every student.
  // (Not stopped when the chat is closed: the answer is shown when it opens.)
  saveDraft(draft: AiAttendanceDraft): void {

    if (draft.state) {
      return;
    }

    const saving = this.updateDraft(draft, { state: 'saving', error: undefined });

    this.attendanceService
      .recordAttendance(draft.date, draft.entries)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => this.updateDraft(saving, response.success
          ? { state: 'saved' }
          : { state: undefined, error: this.apiMessageService.getMessage(response) }),
        error: (error: HttpErrorResponse) => this.updateDraft(saving, {
          state: undefined,
          error: this.apiMessageService.getErrorMessage(error)
        })
      });
  }


  private updateDraft(draft: AiAttendanceDraft, change: Partial<AiAttendanceDraft>): AiAttendanceDraft {
    const updated = { ...draft, ...change };

    this.messages.update(messages => messages.map(message => ({
      ...message,
      drafts: message.drafts?.map(item => (item === draft ? updated : item))
    })));

    return updated;
  }

  private focusAfterRender(element: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => element()?.nativeElement.focus(), { injector: this.injector });
  }

}
