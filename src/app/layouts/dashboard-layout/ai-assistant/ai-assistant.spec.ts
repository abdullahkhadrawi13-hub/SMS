import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { Auth } from '../../../core/services/auth';
import { User } from '../../../core/services/user';
import { UserRole } from '../../../core/models/user-role';
import { environment } from '../../../../environments/environment';
import { AiAssistant } from './ai-assistant';

const DRAFT = {
  date: '2026-12-28',
  class_ar: 'الصف الخامس', class_en: 'Grade 5', section_ar: 'أ', section_en: 'A',
  absent: [{ ar: 'سارة', en: 'Sara' }],
  present_count: 1,
  entries: [{ studentId: 5, status: 0 }, { studentId: 6, status: 1 }]
};

describe('AiAssistant attendance', () => {
  let fixture: ComponentFixture<AiAssistant>;
  let http: HttpTestingController;
  const page = () => fixture.nativeElement as HTMLElement;
  const saveButton = () => page().querySelector<HTMLButtonElement>('app-attendance-draft-card button');

  async function ask(question: string, actions: unknown[] = []) {
    fixture.componentInstance.draft.set(question);
    fixture.componentInstance.send(new Event('submit'));
    const request = http.expectOne(`${environment.aiUrl}/ask`);
    request.flush({ answer: 'ok', actions });
    await fixture.whenStable();
    return request.request.body;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AiAssistant],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: Auth, useValue: { getToken: () => 'token' } },
        { provide: User, useValue: { user: () => ({ role: UserRole.Admin }) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AiAssistant);
    http = TestBed.inject(HttpTestingController);
    fixture.componentInstance.open();
    await ask('record', [DRAFT]);
  });

  afterEach(() => http.verify());

  it('saves only when the button is pressed, exactly what was shown', async () => {
    http.expectNone(`${environment.apiUrl}/attendance`);

    saveButton()!.click();
    const request = http.expectOne(`${environment.apiUrl}/attendance`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ date: DRAFT.date, entries: DRAFT.entries });

    // A second press while saving sends nothing.
    fixture.componentInstance.saveDraft(fixture.componentInstance.chat().at(-1)!.drafts[0]);

    request.flush({ success: true, data: [] });
    await fixture.whenStable();
    expect(saveButton()).toBeNull();
    expect(page().querySelector('.saved')).not.toBeNull();

    // The assistant is told, so it does not say it is still unsaved.
    const body = await ask('did you save it?');
    expect(body.history.at(-1).content).toContain('saved');
    expect(body.history.at(-1).drafts).toBeUndefined();
  });

  it('keeps the button and shows why when the backend refuses', async () => {
    saveButton()!.click();
    http.expectOne(`${environment.apiUrl}/attendance`)
      .flush({ success: false, messageAr: 'مسجل بالفعل', messageEn: 'Already recorded' }, { status: 400, statusText: 'Bad Request' });
    await fixture.whenStable();

    expect(page().querySelector('.field-error')).not.toBeNull();
    expect(saveButton()!.disabled).toBe(false);
  });

  it('asks for the summary with one click in an empty chat', async () => {
    fixture.componentInstance.startNewChat();
    await fixture.whenStable();

    page().querySelector<HTMLButtonElement>('.suggestions button')!.click();
    const request = http.expectOne(`${environment.aiUrl}/ask`);
    expect(request.request.body.question).toBe('AI_ASSISTANT.ASK.SUMMARY');
    request.flush({ answer: 'ok', actions: [] });
  });

  it('does not save an old draft after the conversation went on', async () => {
    await ask('also Omar is absent');

    expect(saveButton()).toBeNull();
  });
});
