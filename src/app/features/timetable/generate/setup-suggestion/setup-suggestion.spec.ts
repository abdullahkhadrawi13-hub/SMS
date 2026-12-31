import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { environment } from '../../../../../environments/environment';
import { Auth } from '../../../../core/services/auth';
import { ActionResult } from '../../../../shared/services/action-result';
import { TimetableInputsStore } from '../../shared/timetable-inputs-store';
import { SetupSuggestion } from './setup-suggestion';

const section = (sectionId: number) => ({ sectionId, sectionAr: 'أ', sectionEn: 'A' });
const schoolClass = (classId: number) => ({
  classId, classNameAr: `الصف ${classId}`, classNameEn: `Grade ${classId}`, days: [],
  sections: [section(classId * 10 + 1), section(classId * 10 + 2)],
  subjects: [{ subjectPlanId: classId * 100, subjectId: 1, subjectAr: 'علوم', subjectEn: 'Science', sections: [] }],
});
const requirement = (classId: number, n: number, weeklyPeriods: number) => ({
  subjectPlanId: classId * 100, sectionId: classId * 10 + n, weeklyPeriods, doubleLessons: 0,
});
const SUGGESTION = {
  days: [1, 2].map(classId => ({ classId, dayOfWeek: 0, lastPeriod: 6 })),
  classes: [
    { classId: 1, requirements: [requirement(1, 1, 5), requirement(1, 2, 6)] },
    { classId: 2, requirements: [requirement(2, 1, 6), requirement(2, 2, 6)] },
  ],
  reasonAr: 'سبب', reasonEn: 'Why',
  busiestTeacher: { nameAr: 'م', nameEn: 'T', periods: 6, available: 6 },
  unequalSubjects: 1, overloadedTeachers: 0, keptClasses: 0, skippedClasses: 0,
};
const INPUTS = `${environment.apiUrl}/timetable/inputs`;

describe('SetupSuggestion', () => {
  let fixture: ComponentFixture<SetupSuggestion>;
  let http: HttpTestingController;
  let shown: string[];
  let applied: number;

  beforeEach(async () => {
    shown = [];
    applied = 0;

    await TestBed.configureTestingModule({
      imports: [SetupSuggestion],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: Auth, useValue: { getToken: () => 'token' } },
        { provide: ActionResult, useValue: { show: (type: string) => shown.push(type) } },
        {
          provide: TimetableInputsStore,
          useValue: {
            setClassDays: () => shown.push('days'),
            setRequirements: (classId: number) => shown.push(`class ${classId}`),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SetupSuggestion);
    http = TestBed.inject(HttpTestingController);
    fixture.componentRef.setInput('inputs', {
      academicTermId: 7, weeklyDaysOff: [5, 6], periods: Array.from({ length: 7 }), classes: [schoolClass(1), schoolClass(2)],
    });
    fixture.componentInstance.applied.subscribe(() => applied++);

    // It asks first; a wrong number is not sent.
    fixture.componentInstance.ask();
    fixture.componentInstance.setWeek(1, 36);
    fixture.componentInstance.suggest();
    http.expectNone(`${environment.aiUrl}/timetable/suggest`);

    fixture.componentInstance.setWeek(1, 32);
    fixture.componentInstance.suggest();
    const request = http.expectOne(`${environment.aiUrl}/timetable/suggest`);
    expect(request.request.body.weeks).toEqual({ 1: 32, 2: 30 });
    request.flush(SUGGESTION);
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('shows the suggestion and saves nothing by itself', () => {
    const cells = [...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody td')].map(td => td.textContent!.trim());

    expect(cells).toEqual(['5–6', '6', '6', '6', '6', '6']); // subject, total, each day
  });

  it('saves the days first, then the classes, then says it is done', () => {
    fixture.componentInstance.apply();
    fixture.componentInstance.apply(); // a second press sends nothing

    const days = http.expectOne(`${INPUTS}/class-days`);
    expect(days.request.body).toEqual({ academicTermId: 7, days: SUGGESTION.days });
    http.expectNone(`${INPUTS}/requirements`);
    days.flush({ success: true, data: null });

    const classes = http.match(`${INPUTS}/requirements`);
    expect(classes.map(r => r.request.body)).toEqual(SUGGESTION.classes.map(c => ({ academicTermId: 7, ...c })));
    classes.forEach(r => r.flush({ success: true, data: null }));

    expect(shown).toEqual(['days', 'class 1', 'class 2']);
    expect(applied).toBe(1);
  });

  it('shows what was saved, and does not go on, when a save fails', () => {
    fixture.componentInstance.apply();
    http.expectOne(`${INPUTS}/class-days`).flush({ success: true, data: null });

    const [first, second] = http.match(`${INPUTS}/requirements`);
    first.flush({ success: true, data: null });
    second.flush({ success: false, messageAr: 'خطأ', messageEn: 'Error', data: null });

    expect(shown).toEqual(['days', 'class 1', 'error']);
    expect(applied).toBe(0);
    expect(fixture.componentInstance.suggestion()).not.toBeNull(); // it can be tried again
    expect(fixture.componentInstance.isApplying()).toBe(false);
  });
});
