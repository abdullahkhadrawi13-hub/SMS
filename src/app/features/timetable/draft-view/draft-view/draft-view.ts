import { Component, computed, inject, input, linkedSignal, model, output, signal } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { TimetablePeriod } from '../../../../core/models/timetable';
import { Language } from '../../../../core/services/language';
import { pluralKey } from '../../../../shared/utils/plural';

import { DraftDayList } from '../draft-day-list/draft-day-list';
import { DraftPicker, SectionChoice, TeacherChoice } from '../draft-picker/draft-picker';
import {
  countGaps,
  DraftLesson,
  DraftViewMode,
  toPeriodColumns,
  toSortedIds,
} from '../draft-shared';
import {
  countLocked,
  getSwapRefusal,
  getWholeLesson,
  LessonLock,
  LessonSwap,
  SwapRefusal,
  toPlaceKey,
} from '../draft-swap';
import { DraftWeek } from '../draft-week/draft-week';
import { DraftWholeDay } from '../draft-whole-day/draft-whole-day';


// What can be picked, when the lessons are only of the open week.
export interface WeekChoices {
  sections: SectionChoice[];
  teachers: TeacherChoice[];
  days: number[];
}

// The drafts and the published timetable are on the page together.
let nextId = 0;

const DRAFT_MODES: DraftViewMode[] = ['section', 'teacher', 'day'];
const WEEK_MODES: DraftViewMode[] = ['section', 'teacher'];


// A draft or the published timetable: the week of one section or one
// teacher, or (a draft) every section on one day.
//   - draft-picker:    which one (beside the week)
//   - draft-week:      the week, a row for every day (computer)
//   - draft-day-list:  one day of it (phone)
//   - draft-whole-day: every section on one day
//
// Pressing a lesson marks the ones like it (the same subject, or the same
// teacher in a whole day), with a button to the week of its teacher or
// section. On the phone, where one day shows, it opens that week directly.
//
// A draft comes with all its lessons, and the lists are read from them. The
// published timetable comes one week at a time: its tab gives the lists
// (choices), and loads the week the user picks.
//
// Editing (canEdit, the week of a section on a computer): pressing a lesson
// selects it, to swap it with another one or to lock it in its place. The tab
// sends the change and gives the new lessons back.
//
// What the user picked stays when another draft opens, so the same week can
// be compared between the drafts.
@Component({
  selector: 'app-draft-view',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    DraftDayList,
    DraftPicker,
    DraftWeek,
    DraftWholeDay,
  ],
  templateUrl: './draft-view.html',
  styleUrl: './draft-view.css',
})
export class DraftView {

  private readonly language = inject(Language);

  private readonly translate = inject(TranslateService);

  readonly titleId = `week-title-${nextId++}`;

  readonly lessons = input.required<DraftLesson[]>();
  readonly periods = input.required<TimetablePeriod[]>();

  // null: the lessons are of the whole school.
  readonly choices = input<WeekChoices | null>(null);

  // Another draft or week is loading: this one is faded.
  readonly isRefreshing = input(false);

  // The draft can be changed, and a change is being saved.
  readonly canEdit = input(false);
  readonly isSaving = input(false);

  // The swap that was saved last (null: none in this draft).
  readonly swapped = input<LessonSwap | null>(null);

  readonly lessonSwap = output<LessonSwap>();
  readonly lessonLock = output<LessonLock>();

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // ===== What the user picked =====

  readonly modes = computed(() => this.choices() ? WEEK_MODES : DRAFT_MODES);

  readonly mode = model<DraftViewMode>('section');
  readonly pickedSectionId = model<number | null>(null);
  readonly pickedTeacherId = model<number | null>(null);

  private readonly pickedDay = signal<number | null>(null);

  // The pressed lesson (null: none).
  private readonly marked = signal<DraftLesson | null>(null);


  // ===== Lists =====

  // In the order of the backend (class, then section).
  readonly sections = computed<SectionChoice[]>(() =>
    this.choices()?.sections ?? [...new Map(this.lessons().map(l => [l.sectionId, l])).values()].map(l => ({
      id: l.sectionId,
      name: l.sectionName,
      className: l.className,
      letter: l.sectionLetter,
    }))
  );

  // The ones with the most gaps first: they are what a draft is judged by.
  readonly teachers = computed<TeacherChoice[]>(() => {

    const choices = this.choices();

    if (choices) {
      return choices.teachers;
    }

    const byTeacher = new Map<number, DraftLesson[]>();

    for (const lesson of this.lessons()) {
      byTeacher.set(lesson.teacherId, [...byTeacher.get(lesson.teacherId) ?? [], lesson]);
    }

    return [...byTeacher]
      .map(([id, lessons]) => ({
        id,
        name: lessons[0].teacherName,
        shortName: lessons[0].teacherShortName,
        gaps: countGaps(lessons),
      }))
      .sort((a, b) =>
        b.gaps - a.gaps || a.name.localeCompare(b.name, this.isArabic() ? 'ar' : 'en')
      );
  });

  // Every day with lessons in the draft, so all the weeks have the same shape.
  readonly days = computed(() =>
    this.choices()?.days ?? toSortedIds(this.lessons().map(l => l.day))
  );

  readonly day = computed(() => {
    const day = this.pickedDay();

    return day !== null && this.days().includes(day) ? day : this.days()[0] ?? 0;
  });

  // What the arrows and the phone list go through.
  readonly options = computed<{ id: number; name: string }[]>(() =>
    this.mode() === 'teacher' ? this.teachers() : this.sections()
  );

  // The picked one, or the first when this draft does not have it.
  readonly current = computed(() => {

    const id = this.mode() === 'teacher' ? this.pickedTeacherId() : this.pickedSectionId();

    return this.options().find(c => c.id === id) ?? this.options()[0] ?? null;
  });


  // ===== The week =====

  private readonly pickedLessons = computed(() => {

    const id = this.current()?.id;

    switch (this.mode()) {
      case 'section': return this.lessons().filter(l => l.sectionId === id);
      case 'teacher': return this.lessons().filter(l => l.teacherId === id);
      case 'day': return this.lessons();
    }
  });

  // While a published week loads, the last one stays (faded).
  readonly weekLessons = linkedSignal<{ lessons: DraftLesson[]; isWaiting: boolean }, DraftLesson[]>({
    source: () => ({
      lessons: this.pickedLessons(),
      isWaiting: this.choices() !== null && this.isRefreshing(),
    }),
    computation: ({ lessons, isWaiting }, previous) =>
      isWaiting && previous ? previous.value : lessons,
  });

  readonly columns = computed(() => toPeriodColumns(this.periods(), this.weekLessons()));

  readonly gapCount = computed(() => countGaps(this.weekLessons()));


  // ===== The marked lessons =====

  // The marked one, as it is in this draft and language (null: none here).
  readonly markedLesson = computed(() => {

    const marked = this.marked();

    return marked && (this.shownLessons().find(l => this.isLikeMarked(l, marked)) ?? null);
  });

  readonly markedCount = computed(() => {

    const marked = this.markedLesson();

    return marked ? this.shownLessons().filter(l => this.isLikeMarked(l, marked)).length : 0;
  });

  private readonly shownLessons = computed(() =>
    this.mode() === 'day'
      ? this.weekLessons().filter(l => l.day === this.day())
      : this.weekLessons()
  );

  private isLikeMarked(lesson: DraftLesson, marked: DraftLesson): boolean {

    // Editing is about one lesson, not all the ones of its subject.
    if (this.isEditing()) {
      return lesson.assignmentId === marked.assignmentId
        && toPlaceKey(lesson) === toPlaceKey(marked);
    }

    return this.mode() === 'day'
      ? lesson.teacherId === marked.teacherId
      : lesson.assignmentId === marked.assignmentId;
  }

  readonly pluralKey = pluralKey;


  // ===== Editing the week of a section =====

  readonly isEditing = computed(() => this.canEdit() && this.mode() === 'section');

  readonly lockedCount = computed(() => countLocked(this.weekLessons()));

  readonly isAllLocked = computed(() => this.weekLessons().every(l => l.isLocked));

  // "Swap" was pressed: the next lesson is the one to swap with. It ends when
  // the lessons change.
  private readonly swapStarted = linkedSignal({
    source: this.lessons,
    computation: () => false,
  });

  readonly isSwapping = computed(
    () => this.isEditing() && this.swapStarted() && this.markedLesson() !== null
  );

  // The lessons that the selected one cannot change places with, and why.
  private readonly refusals = computed(() => {

    const refusals = new Map<string, SwapRefusal>();
    const selected = this.markedLesson();

    if (!selected || !this.isSwapping()) {
      return refusals;
    }

    for (const lesson of this.weekLessons()) {

      const refusal = lesson === selected
        ? null
        : getSwapRefusal(selected, lesson, this.weekLessons(), this.lessons(), this.columns());

      if (refusal) {
        refusals.set(toPlaceKey(lesson), refusal);
      }
    }

    return refusals;
  });

  readonly blocked = computed<ReadonlySet<string> | null>(
    () => this.isSwapping() ? new Set(this.refusals().keys()) : null
  );

  // Every other lesson of the week is pale.
  readonly hasNoChoice = computed(() => this.refusals().size === this.weekLessons().length - 1);

  // A pale lesson was pressed: the reason shows.
  private readonly refused = linkedSignal<boolean, SwapRefusal | null>({
    source: this.isSwapping,
    computation: () => null,
  });

  readonly hasRefusal = computed(() => this.refused() !== null);

  // The result of the last swap, until the user goes on to something else.
  private readonly shownSwap = linkedSignal(() => this.swapped());

  readonly doneSwap = computed(() => {

    const swap = this.shownSwap();

    return swap
      && this.isEditing()
      && this.markedLesson() === null
      && swap.sectionId === this.current()?.id
        ? swap
        : null;
  });

  readonly moved = computed<ReadonlySet<string>>(() => {

    const swap = this.doneSwap();

    return new Set(swap ? [toPlaceKey(swap.first), toPlaceKey(swap.second)] : []);
  });

  // "الأحد، الحصة 3"
  getPlaceText(lesson: DraftLesson): string {
    return this.translate.instant('TIMETABLE.DRAFT_VIEW.PLACE', {
      day: this.translate.instant('SCHOOL_INFO.DAYS.' + lesson.day),
      period: lesson.period,
    });
  }

  refusalText(): string {

    const refusal = this.refused();

    if (!refusal) {
      return '';
    }

    const key = 'TIMETABLE.DRAFT_VIEW.SWAP.REFUSED.' + refusal.code;

    switch (refusal.code) {

      case 'LOCKED':
        return this.translate.instant(key, { subject: refusal.lesson.subject });

      case 'TEACHER_BUSY':
        return this.translate.instant(key, {
          teacher: refusal.lesson.teacherShortName,
          section: refusal.busy.sectionName,
          place: this.getPlaceText(refusal.busy),
        });

      default:
        return this.translate.instant(key);
    }
  }


  // =========================
  // Picking
  // =========================

  selectMode(mode: DraftViewMode): void {
    this.mode.set(mode);
    this.clearMark();
  }

  selectChoice(id: number): void {

    if (this.mode() === 'teacher') {
      this.pickedTeacherId.set(id);
    } else {
      this.pickedSectionId.set(id);
    }

    this.clearMark();
  }

  selectDay(day: number): void {
    this.pickedDay.set(day);
  }

  // The arrows: the next (1) or previous (-1) section, teacher or day.
  // After the last one comes the first.
  step(by: 1 | -1): void {

    if (this.mode() === 'day') {
      this.selectDay(this.next(this.days(), this.day(), by));
      return;
    }

    const id = this.current()?.id;

    if (id !== undefined) {
      this.selectChoice(this.next(this.options().map(c => c.id), id, by));
    }
  }

  private next(ids: number[], id: number, by: number): number {
    return ids[(ids.indexOf(id) + by + ids.length) % ids.length];
  }

  // Pressing a marked one again clears it.
  toggleMark(lesson: DraftLesson): void {

    const marked = this.markedLesson();
    const isMarked = marked !== null && this.isLikeMarked(lesson, marked);

    this.clearMark();

    if (!isMarked) {
      this.marked.set(lesson);
    }
  }

  clearMark(): void {
    this.marked.set(null);
    this.swapStarted.set(false);
    this.shownSwap.set(null);
  }


  // =========================
  // Editing
  // =========================

  // A lesson of the week was pressed.
  onLessonPress(lesson: DraftLesson): void {

    if (this.isSaving()) {
      return;
    }

    const selected = this.markedLesson();

    if (!selected || !this.isSwapping()) {
      this.toggleMark(lesson);
      return;
    }

    // The selected one again: back to its buttons.
    if (lesson === selected) {
      this.stopSwap();
      return;
    }

    const refusal = this.refusals().get(toPlaceKey(lesson)) ?? null;

    this.refused.set(refusal);

    if (!refusal) {
      this.clearMark();
      this.lessonSwap.emit({
        sectionId: lesson.sectionId,
        first: selected,
        second: lesson,
        isUndo: false,
      });
    }
  }

  startSwap(): void {
    this.swapStarted.set(true);
  }

  stopSwap(): void {
    this.swapStarted.set(false);
  }

  undoSwap(swap: LessonSwap): void {
    this.shownSwap.set(null);
    this.lessonSwap.emit({ ...swap, isUndo: true });
  }

  toggleLock(lesson: DraftLesson): void {

    this.clearMark();
    this.lessonLock.emit({
      isLocked: !lesson.isLocked,
      lessons: getWholeLesson(lesson, this.weekLessons()),
    });
  }

  toggleAllLocks(): void {

    const isLocked = !this.isAllLocked();

    this.clearMark();
    this.lessonLock.emit({
      isLocked,
      lessons: this.weekLessons().filter(l => l.isLocked !== isLocked),
    });
  }

  // The other week of a lesson: of its teacher, or of its section when the
  // week of the teacher is open.
  openOther(lesson: DraftLesson): void {

    if (this.mode() === 'teacher') {
      this.selectMode('section');
      this.selectChoice(lesson.sectionId);
    } else {
      this.selectMode('teacher');
      this.selectChoice(lesson.teacherId);
    }
  }
}
