import { Component, computed, effect, inject, input, linkedSignal, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import {
  PublishedTimetable,
  PublishedTimetableState,
  TimetableInputs,
} from '../../../../core/models/timetable';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { TimetableService } from '../../../../core/services/timetable';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { formatApiDateTime } from '../../../../shared/utils/date-time';

import {
  DraftViewMode,
  getSectionName,
  toScreenLessons,
  toSortedIds,
} from '../../draft-view/draft-shared';
import { DraftView, WeekChoices } from '../../draft-view/draft-view/draft-view';
import { PreviousTimetable, PreviousTimetableItem } from '../previous-timetable/previous-timetable';
import { TimetableChoice } from '../timetable-choice/timetable-choice';
import { getShortName } from '../../shared/timetable-shared';


// The week that is on the screen, and whose it is.
interface LoadedWeek {
  key: string;
  timetable: PublishedTimetable;
}


// The "Current timetable" tab (Admin, AssistantPrincipal): the week of any
// section or teacher, as everybody sees it now.
//   GET /api/timetable/published/by-section/{id}
//   GET /api/timetable/published/by-teacher/{id}
// One week is loaded at a time. The lists of sections and teachers come from
// the inputs of the term.
//
// The API answers for the current term only. The Admin can also look at the
// timetables that were published before, in any term (previous-timetable).
@Component({
  selector: 'app-published-tab',
  imports: [
    NgTemplateOutlet,
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    DraftView,
    PreviousTimetable,
    StateCard,
    TimetableChoice,
  ],
  templateUrl: './published-tab.html',
  styleUrl: './published-tab.css',
})
export class PublishedTab {

  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly language = inject(Language);

  readonly inputs = input.required<TimetableInputs>();
  readonly isCurrentTerm = input.required<boolean>();

  // Admin: has the drafts tab.
  readonly canManage = input(false);

  // "Copy and edit" shows (the Admin, in an active term), and can be pressed.
  readonly showEdit = input(false);
  readonly canEdit = input(false);

  // A copy was made before, and it is not published yet.
  readonly hasWaitingCopy = input(false);

  // The term cannot be changed now (unsaved inputs).
  readonly isTermLocked = input(false);

  // The timetables of this term that were published before (Admin).
  readonly history = input<PreviousTimetableItem[]>([]);
  readonly historyLoading = input(false);

  // One of them can be copied now.
  readonly canCopy = input(false);
  readonly copyPrevious = output<number>();

  readonly openDrafts = output<void>();
  readonly edit = output<void>();
  readonly openCurrentTerm = output<void>();

  // Is there a published timetable to look at (also one under review)?
  // The page opens on this tab then.
  readonly checked = output<boolean>();

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // ===== Which timetable =====

  // null: the current one. Another term starts at its last one.
  readonly previousId = linkedSignal<{ ids: number[]; isCurrentTerm: boolean }, number | null>({
    source: () => ({
      ids: this.history().map(v => v.timetableVersionId),
      isCurrentTerm: this.isCurrentTerm(),
    }),
    computation: ({ ids, isCurrentTerm }, previous) =>
      previous?.value && ids.includes(previous.value)
        ? previous.value
        : isCurrentTerm ? null : ids[0] ?? null,
  });

  readonly previous = computed(
    () => this.history().find(v => v.timetableVersionId === this.previousId()) ?? null
  );


  // ===== What can be picked =====

  // The classes that are in the timetable.
  private readonly classes = computed(() =>
    this.inputs().classes.filter(c => c.days.length > 0 && c.sections.length > 0)
  );

  readonly choices = computed<WeekChoices>(() => {

    const isArabic = this.isArabic();
    const teachers = new Map<number, string>();

    for (const section of this.classes().flatMap(c => c.subjects).flatMap(s => s.sections)) {
      if (section.teacherId !== null && section.weeklyPeriods > 0) {
        teachers.set(
          section.teacherId,
          (isArabic ? section.teacherNameAr : section.teacherNameEn) ?? ''
        );
      }
    }

    return {
      sections: this.classes().flatMap(c => {

        const className = isArabic ? c.classNameAr : c.classNameEn;

        return c.sections.map(s => {
          const letter = isArabic ? s.sectionAr : s.sectionEn;

          return { id: s.sectionId, name: getSectionName(className, letter), className, letter };
        });
      }),

      teachers: [...teachers]
        .map(([id, name]) => ({ id, name, shortName: getShortName(name), gaps: null }))
        .sort((a, b) => a.name.localeCompare(b.name, isArabic ? 'ar' : 'en')),

      days: toSortedIds([
        ...this.classes().flatMap(c => c.days.map(d => d.dayOfWeek)),
        ...this.timetable()?.lessons.map(l => l.dayOfWeek) ?? [],
      ]),
    };
  });

  // A subject keeps its colour from one section to the other.
  private readonly colorOrder = computed(() => ({
    subjectIds: this.classes()
      .flatMap(c => c.subjects)
      .filter(s => s.sections.some(section => section.weeklyPeriods > 0))
      .map(s => s.subjectId),
    classIds: this.classes().map(c => c.classId),
  }));


  // ===== What the user picked (the first one until then) =====

  readonly mode = signal<DraftViewMode>('section');
  readonly sectionId = signal<number | null>(null);
  readonly teacherId = signal<number | null>(null);

  // "section-12", or null: nothing to load. The API is asked again only when
  // this changes.
  private readonly weekKey = computed(() => {

    if (!this.isCurrentTerm()) {
      return null;
    }

    const isTeacher = this.mode() === 'teacher';
    const list = isTeacher ? this.choices().teachers : this.choices().sections;
    const picked = isTeacher ? this.teacherId() : this.sectionId();
    const id = list.some(c => c.id === picked) ? picked : list[0]?.id;

    return id ? `${this.mode()}-${id}` : null;
  });


  // ===== The loaded week =====

  private readonly week = signal<LoadedWeek | null>(null);
  readonly errorMessage = signal('');
  readonly canRetry = signal(true);

  private readonly reloads = signal(0);
  private readonly isReloading = signal(false);

  readonly timetable = computed(() => this.week()?.timetable ?? null);

  readonly isRefreshing = computed(
    () => this.isReloading() || this.week()?.key !== this.weekKey()
  );

  readonly lessons = computed(() =>
    toScreenLessons(this.timetable()?.lessons ?? [], this.isArabic(), this.colorOrder())
  );

  readonly hasNothingToLoad = computed(() => this.weekKey() === null);

  readonly publishedAt = computed(() => {
    const time = this.timetable()?.publishedAt;

    return time ? formatApiDateTime(time, this.isArabic()) : '';
  });

  readonly State = PublishedTimetableState;


  constructor() {

    effect((onCleanup) => {

      const key = this.weekKey();

      this.reloads();

      if (key === null) {
        this.week.set(null);
        this.isReloading.set(false);
        this.checked.emit(false);
        return;
      }

      const [mode, id] = key.split('-');

      this.errorMessage.set('');
      this.isReloading.set(true);

      const request = (mode === 'teacher'
        ? this.timetableService.getPublishedByTeacher(Number(id))
        : this.timetableService.getPublishedBySection(Number(id))
      ).subscribe({
        next: (response) => {

          this.isReloading.set(false);

          if (!response.success) {
            this.showError(this.apiMessageService.getMessage(response));
            return;
          }

          this.week.set({ key, timetable: response.data });
          this.checked.emit(response.data.state !== PublishedTimetableState.NotAvailable);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the published timetable:', error);

          this.isReloading.set(false);
          this.canRetry.set(this.apiMessageService.canRetry(error));
          this.showError(this.apiMessageService.getErrorMessage(error));
        },
      });

      onCleanup(() => request.unsubscribe());
    });
  }

  private showError(message: string): void {
    this.week.set(null);
    this.errorMessage.set(message);
    this.checked.emit(false);
  }

  // After a draft was published, and "Retry".
  reload(): void {
    this.previousId.set(null);
    this.reloads.update(count => count + 1);
  }
}
