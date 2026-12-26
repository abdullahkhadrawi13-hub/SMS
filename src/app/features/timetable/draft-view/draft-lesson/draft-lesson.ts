import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { DraftLesson, DraftViewMode } from '../draft-shared';


// One lesson in a week (table and phone list).
// In the week of a section: the subject, then the teacher.
// In the week of a teacher: the section, then the subject.
@Component({
  selector: 'app-draft-lesson',
  imports: [
    NgTemplateOutlet,
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './draft-lesson.html',
  styleUrl: './draft-lesson.css',
  host: {
    '[style.--lesson-bg]': '"var(--subj-" + color() + "-bg)"',
    '[style.--lesson-ink]': '"var(--subj-" + color() + "-ink)"',
  },
})
export class DraftLessonBox {

  readonly lesson = input.required<DraftLesson>();
  readonly mode = input.required<DraftViewMode>();

  // true / false: a button that marks the lessons like this one.
  // null: a button that opens another week (the phone list).
  readonly pressed = input<boolean | null>(null);

  // Not a button: there is nothing to open from it.
  readonly readOnly = input(false);

  // The lesson of this moment.
  readonly isNow = input(false);

  // Another lesson is marked.
  readonly dimmed = input(false);

  // Swapping: it can be chosen, or it has just changed places.
  readonly canSwap = input(false);
  readonly hasMoved = input(false);

  readonly lessonSelect = output<DraftLesson>();

  readonly color = computed(() =>
    this.mode() === 'teacher' ? this.lesson().classColor : this.lesson().subjectColor
  );

  readonly title = computed(() =>
    this.mode() === 'teacher' ? this.lesson().sectionName : this.lesson().subject
  );

  readonly detail = computed(() =>
    this.mode() === 'teacher' ? this.lesson().subject : this.lesson().teacherShortName
  );
}
