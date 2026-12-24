import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import { TranslatePipe } from '@ngx-translate/core';

import { TimetableLesson, TimetableVersion } from '../../../../core/models/timetable';
import { Language } from '../../../../core/services/language';
import { pluralKey } from '../../../../shared/utils/plural';

import { formatTime, getBreakAfter, getShortName, toPeriodDrafts } from '../../shared/timetable-shared';
import { DraftLegend, LegendItem } from '../draft-legend/draft-legend';


type DraftViewMode = 'section' | 'teacher';

// A lesson with the names of its section: the teacher's week needs them.
interface DraftLesson extends TimetableLesson {
  sectionId: number;
  sectionName: string;
}

interface Choice {
  id: number;
  name: string;
}

// What a lesson shows. In the week of a section: the subject, then the
// teacher. In the week of a teacher: the section, then the subject.
interface LessonBox {
  assignmentId: number;
  title: string;
  detail: string;

  // The full name of the teacher, when detail is the short one.
  fullDetail: string;

  isDouble: boolean;
}

// Why a cell has no lesson (TIMETABLE.DRAFT_VIEW.EMPTY.<reason>).
type EmptyReason = 'DAY_ENDED' | 'DAY_OFF' | 'GAP' | 'FREE';

interface DayCell {
  day: number;
  lesson: LessonBox | null;
  empty: EmptyReason;

  // A double lesson is one cell of 2 rows: the second half is not drawn.
  rowSpan: 1 | 2;
  isCovered: boolean;
}

interface PeriodRow {
  number: number;
  time: string;
  breakAfter: number;
  cells: DayCell[];
}


// The week of one section or one teacher in a draft.
//
// Computer: a table of days and periods, with a list beside it: pressing a
// subject (or a section of the teacher) marks its lessons in the week.
// Phone: one day at a time.
//
// The chosen section, teacher and day stay when another draft opens, so the
// same week can be compared between the drafts.
@Component({
  selector: 'app-draft-view',
  imports: [
    NgTemplateOutlet,
    MatIconModule,
    MatTooltipModule,
    TranslatePipe,
    DraftLegend,
  ],
  templateUrl: './draft-view.html',
  styleUrl: './draft-view.css',
})
export class DraftView {

  private readonly language = inject(Language);

  readonly version = input.required<TimetableVersion>();
  readonly draftNumber = input.required<number>();

  // Another draft is loading: this one is faded.
  readonly isRefreshing = input(false);

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // ===== What the user picked =====

  readonly mode = signal<DraftViewMode>('section');

  private readonly pickedSectionId = signal<number | null>(null);
  private readonly pickedTeacherId = signal<number | null>(null);
  private readonly pickedDay = signal<number | null>(null);

  // The assignment marked in the week (null: none).
  readonly highlightedId = signal<number | null>(null);


  // ===== Lists =====

  private readonly lessons = computed<DraftLesson[]>(() =>
    this.version().sections.flatMap(section => {

      const sectionName = this.isArabic()
        ? `${section.classNameAr} · ${section.sectionAr}`
        : `${section.classNameEn} · ${section.sectionEn}`;

      return section.lessons.map(lesson => ({
        ...lesson,
        sectionId: section.sectionId,
        sectionName,
      }));
    })
  );

  // In the order of the backend (class, then section).
  private readonly sections = computed<Choice[]>(() =>
    this.unique(this.lessons().map(l => ({ id: l.sectionId, name: l.sectionName })))
  );

  private readonly teachers = computed<Choice[]>(() =>
    this.unique(this.lessons().map(l => ({ id: l.teacherId, name: this.getTeacherName(l) })))
      .sort((a, b) => a.name.localeCompare(b.name, this.isArabic() ? 'ar' : 'en'))
  );

  readonly choices = computed(() =>
    this.mode() === 'section' ? this.sections() : this.teachers()
  );

  // The picked one, or the first when this draft does not have it.
  readonly current = computed<Choice | null>(() => {

    const id = this.mode() === 'section' ? this.pickedSectionId() : this.pickedTeacherId();

    return this.choices().find(c => c.id === id) ?? this.choices()[0] ?? null;
  });

  // Every day with lessons in the draft, so all the weeks have the same shape.
  readonly days = computed(() =>
    [...new Set(this.lessons().map(l => l.dayOfWeek))].sort((a, b) => a - b)
  );

  readonly day = computed(() => {
    const day = this.pickedDay();

    return day !== null && this.days().includes(day) ? day : this.days()[0] ?? 0;
  });


  // ===== The week =====

  private readonly weekLessons = computed(() => {

    const id = this.current()?.id;

    return this.lessons().filter(l =>
      (this.mode() === 'section' ? l.sectionId : l.teacherId) === id
    );
  });

  readonly periodCount = computed(() => this.weekLessons().length);

  readonly rows = computed<PeriodRow[]>(() => {

    const lessons = this.weekLessons();
    const periods = toPeriodDrafts(this.version().periods);

    // Periods that no class reaches are left out.
    const lastPeriod = Math.max(0, ...this.lessons().map(l => l.periodNumber));

    const find = (day: number, period: number) =>
      lessons.find(l => l.dayOfWeek === day && l.periodNumber === period);

    return periods.slice(0, lastPeriod).map((period, index) => {

      const number = index + 1;

      return {
        number,
        time: `${formatTime(period.start)} – ${formatTime(period.end)}`,
        breakAfter: number < lastPeriod ? getBreakAfter(periods, index) : 0,

        cells: this.days().map<DayCell>(day => {

          const lesson = find(day, number);

          // A break has its own row, so a cell cannot go over it.
          const joins = (a?: DraftLesson, b?: DraftLesson, gap = 0) =>
            !!a && !!b && gap === 0 && this.isSameDouble(a, b);

          return {
            day,
            lesson: lesson ? this.toBox(lesson) : null,
            empty: this.getEmptyReason(lessons, day, number),
            rowSpan: joins(lesson, find(day, number + 1), getBreakAfter(periods, index)) ? 2 : 1,
            isCovered: joins(find(day, number - 1), lesson, index > 0 ? getBreakAfter(periods, index - 1) : 0),
          };
        }),
      };
    });
  });

  // The phone: the same rows, with the cell of the chosen day.
  readonly dayRows = computed(() =>
    this.rows().map(row => ({
      ...row,
      cell: row.cells.find(cell => cell.day === this.day()) ?? null,
    }))
  );

  // The subjects of the section, or the sections of the teacher: the ones
  // with the most periods first.
  readonly legend = computed<LegendItem[]>(() => {

    const items = new Map<number, LegendItem>();

    for (const lesson of this.weekLessons()) {

      const { assignmentId, title, detail } = this.toBox(lesson);
      const item = items.get(assignmentId);

      if (item) {
        item.count++;
      } else {
        items.set(assignmentId, { assignmentId, title, detail, count: 1 });
      }
    }

    return [...items.values()].sort((a, b) => b.count - a.count);
  });

  readonly pluralKey = pluralKey;


  // =========================
  // Picking
  // =========================

  selectMode(mode: DraftViewMode): void {
    this.mode.set(mode);
    this.highlightedId.set(null);
  }

  selectChoice(value: string): void {

    const id = Number(value);

    if (this.mode() === 'section') {
      this.pickedSectionId.set(id);
    } else {
      this.pickedTeacherId.set(id);
    }

    this.highlightedId.set(null);
  }

  selectDay(day: number): void {
    this.pickedDay.set(day);
  }

  // Pressing the marked one again clears it.
  toggleHighlight(assignmentId: number): void {
    this.highlightedId.update(id => id === assignmentId ? null : assignmentId);
  }


  // =========================
  // Helpers
  // =========================

  private toBox(lesson: DraftLesson): LessonBox {

    const subject = this.isArabic() ? lesson.subjectAr : lesson.subjectEn;
    const teacher = this.getTeacherName(lesson);
    const isSection = this.mode() === 'section';

    return {
      assignmentId: lesson.teacherAssignmentId,
      title: isSection ? subject : lesson.sectionName,
      detail: isSection ? getShortName(teacher) : subject,
      fullDetail: isSection ? teacher : '',
      isDouble: lesson.doubleGroup !== null,
    };
  }

  private getTeacherName(lesson: TimetableLesson): string {
    return this.isArabic() ? lesson.teacherNameAr : lesson.teacherNameEn;
  }

  private isSameDouble(a: DraftLesson, b: DraftLesson): boolean {
    return a.doubleGroup !== null
      && a.doubleGroup === b.doubleGroup
      && a.teacherAssignmentId === b.teacherAssignmentId;
  }

  // A section has lessons from period 1 to the end of its day. A teacher can
  // be free before, between or after the lessons: between is a gap.
  private getEmptyReason(lessons: DraftLesson[], day: number, period: number): EmptyReason {

    const periods = lessons.filter(l => l.dayOfWeek === day).map(l => l.periodNumber);

    if (this.mode() === 'section') {
      return periods.length > 0 ? 'DAY_ENDED' : 'DAY_OFF';
    }

    return period > Math.min(...periods) && period < Math.max(...periods) ? 'GAP' : 'FREE';
  }

  private unique(choices: Choice[]): Choice[] {
    return [...new Map(choices.map(c => [c.id, c])).values()];
  }
}
