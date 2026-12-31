import { Component, computed, DestroyRef, inject, input, linkedSignal, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { concat, from, mergeMap, Observable, tap, throwError, toArray } from 'rxjs';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ApiResponse } from '../../../../core/models/api-response';
import { TimetableSuggestion } from '../../../../core/models/ai-assistant';
import { TimetableInputs } from '../../../../core/models/timetable';
import { AiAssistantService } from '../../../../core/services/ai-assistant';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { TimetableService } from '../../../../core/services/timetable';
import { ActionResult } from '../../../../shared/services/action-result';
import { TimetableInputsStore } from '../../shared/timetable-inputs-store';
import { getWeekPeriods } from '../../shared/timetable-shared';

// How many classes are saved at the same time.
const SAVES_AT_ONCE = 3;

// Lessons a day, for a class with no days yet (the admin can change the total).
const USUAL_DAY = 6;


// The AI assistant suggests what is missing before a timetable can be
// generated: the school days of the classes and the weekly periods of their
// subjects. It asks first how many lessons each class has a week. Nothing is saved until the admin approves; then it is saved with
// the same requests as the "School days" and "Subject periods" tabs, and the
// Generate tab starts the generation.
@Component({
  selector: 'app-setup-suggestion',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './setup-suggestion.html',
  styleUrl: './setup-suggestion.css',
})
export class SetupSuggestion {

  private readonly store = inject(TimetableInputsStore);
  private readonly aiService = inject(AiAssistantService);
  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly language = inject(Language);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly inputs = input.required<TimetableInputs>();

  // The setup is complete already: a new suggestion replaces all of it.
  readonly replace = input(false);

  // Everything was saved.
  readonly applied = output<void>();

  readonly isLoading = signal(false);
  readonly isApplying = signal(false);
  readonly errorMessage = signal('');
  readonly suggestion = signal<TimetableSuggestion | null>(null);

  // The question about the lessons a week is open.
  readonly isAsking = signal(false);

  private readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');


  // ===== Lessons a week =====

  // From one lesson on every school day to every period of them.
  readonly weekLimits = computed(() => {
    const { weeklyDaysOff, periods } = this.inputs();
    const days = 7 - weeklyDaysOff.length;
    return { min: days, max: days * periods.length };
  });

  // Class id → the typed number (NaN: empty). Starts from the saved days.
  readonly weeks = linkedSignal<Record<number, number>>(() => {
    const { classes, weeklyDaysOff } = this.inputs();
    const { min, max } = this.weekLimits();

    return Object.fromEntries(classes
      .filter(c => c.sections.length > 0)
      .map(c => [c.classId, getWeekPeriods(c, weeklyDaysOff) || Math.min(min * USUAL_DAY, max)])
    );
  });

  readonly weekFields = computed(() => {
    const { min, max } = this.weekLimits();

    return this.inputs().classes
      .filter(c => c.classId in this.weeks())
      .map(c => {
        const value = this.weeks()[c.classId];
        return {
          classId: c.classId,
          name: this.isArabic() ? c.classNameAr : c.classNameEn,
          value,
          isValid: Number.isInteger(value) && value >= min && value <= max,
        };
      });
  });

  readonly areWeeksValid = computed(() => this.weekFields().every(field => field.isValid));

  setWeek(classId: number, value: number): void {
    this.weeks.update(weeks => ({ ...weeks, [classId]: value }));
  }

  ask(): void {
    this.suggestion.set(null);
    this.isAsking.set(true);
  }


  // The suggestion as a table: a row for each class, a column for each subject.
  readonly table = computed(() => {

    const suggestion = this.suggestion();

    if (!suggestion) {
      return null;
    }

    const isArabic = this.isArabic();
    const subjects = new Map<number, string>();

    const rows = suggestion.classes.map(({ classId, requirements }) => {
      const schoolClass = this.inputs().classes.find(c => c.classId === classId)!;
      const days = suggestion.days.filter(day => day.classId === classId);

      const cells = new Map(schoolClass.subjects.map(subject => {
        subjects.set(subject.subjectId, isArabic ? subject.subjectAr : subject.subjectEn);

        // Usually the same in every section, else "5–6".
        const periods = requirements
          .filter(r => r.subjectPlanId === subject.subjectPlanId)
          .map(r => r.weeklyPeriods);
        const least = Math.min(...periods);
        const most = Math.max(...periods);

        return [subject.subjectId, periods.length === 0 ? '' : least === most ? `${least}` : `${least}–${most}`];
      }));

      return {
        classId,
        name: isArabic ? schoolClass.classNameAr : schoolClass.classNameEn,
        days: days.map(day => day.lastPeriod).join(' · '),
        week: days.reduce((total, day) => total + day.lastPeriod, 0),
        cells,
      };
    });

    return {
      subjects: [...subjects].map(([id, name]) => ({ id, name })),
      rows,
      reason: isArabic ? suggestion.reasonAr : suggestion.reasonEn,
      busiest: {
        name: isArabic ? suggestion.busiestTeacher.nameAr : suggestion.busiestTeacher.nameEn,
        periods: suggestion.busiestTeacher.periods,
        available: suggestion.busiestTeacher.available,
      },
    };
  });


  // POST /timetable/suggest (the AI assistant). It only reads.
  suggest(event?: Event): void {

    event?.preventDefault();

    if (this.isLoading() || !this.areWeeksValid()) {
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set('');

    this.aiService
      .suggestTimetable(this.inputs().academicTermId, this.weeks(), this.replace())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: answer => {
          this.isLoading.set(false);

          if ('error' in answer) {
            this.errorMessage.set(this.isArabic() ? answer.message_ar : answer.message);
            return;
          }

          this.isAsking.set(false);
          this.suggestion.set(answer);
        },
        error: (error: HttpErrorResponse) => {
          console.error('Failed to get a timetable suggestion:', error);
          this.isLoading.set(false);
          this.errorMessage.set(this.translate.instant('AI_ASSISTANT.FAILED'));
        },
      });
  }

  discard(): void {
    this.suggestion.set(null);
    this.isAsking.set(false);
  }


  // "Approve and apply": PUT class-days, then PUT requirements of each class
  // (a class needs its days first).
  apply(): void {

    const suggestion = this.suggestion();

    if (!suggestion || this.isApplying()) {
      return;
    }

    const academicTermId = this.inputs().academicTermId;

    // Told to the page together at the end, also when a save failed half way:
    // the tabs then show what is really saved.
    const saved: (() => void)[] = [];

    const saveDays = this.send(
      this.timetableService.saveClassDays({ academicTermId, days: suggestion.days }),
      () => this.store.setClassDays(suggestion.days)
    );

    const saveClasses = from(suggestion.classes).pipe(
      mergeMap(({ classId, requirements }) => this.send(
        this.timetableService.saveRequirements({ academicTermId, classId, requirements }),
        () => this.store.setRequirements(classId, requirements)
      ), SAVES_AT_ONCE)
    );

    const showSaved = () => {
      this.isApplying.set(false);
      saved.forEach(show => show());
    };

    this.isApplying.set(true);

    // Not stopped when the page closes: a half-saved setup would be left.
    concat(saveDays, saveClasses)
      .pipe(tap(show => saved.push(show)), toArray())
      .subscribe({
        next: () => {
          showSaved();
          this.suggestion.set(null);
          this.applied.emit();
        },
        error: (error: HttpErrorResponse | Error) => {
          console.error('Failed to save the suggested setup:', error);
          showSaved();
          this.actionResult.show('error', error instanceof HttpErrorResponse
            ? this.apiMessageService.getErrorMessage(error)
            : error.message);
        },
      });
  }

  // One save. It gives back how to show it on the page once it is saved.
  private send(request: Observable<ApiResponse<null>>, show: () => void): Observable<() => void> {
    return request.pipe(
      mergeMap(response => response.success
        ? [show]
        : throwError(() => new Error(this.apiMessageService.getMessage(response))))
    );
  }

}
