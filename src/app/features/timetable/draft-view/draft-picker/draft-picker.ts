import { afterRenderEffect, Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { pluralKey } from '../../../../shared/utils/plural';
import { toSearchText } from '../../../../shared/utils/search-text';

import { DraftViewMode } from '../draft-shared';


export interface SectionChoice {
  id: number;
  name: string;
  className: string;
  letter: string;
}

export interface TeacherChoice {
  id: number;
  name: string;
  shortName: string;

  // null: not counted (the published timetable loads one week at a time).
  gaps: number | null;
}

// The drafts and the published timetable are on the page together: each picker
// needs its own group of radio buttons.
let nextId = 0;

// From here on the gaps of a teacher are coloured.
const MANY_GAPS = 5;


// Beside a week: sections, teachers or a whole day, and which
// one. On the phone only the switch and the days show here: the page has a
// list for the rest.
@Component({
  selector: 'app-draft-picker',
  imports: [TranslatePipe],
  templateUrl: './draft-picker.html',
  styleUrl: './draft-picker.css',
  host: { '[class.is-day]': 'mode() === "day"' },
})
export class DraftPicker {

  private readonly element: ElementRef<HTMLElement> = inject(ElementRef);

  readonly modes = input.required<DraftViewMode[]>();
  readonly mode = input.required<DraftViewMode>();
  readonly sections = input.required<SectionChoice[]>();

  readonly teachers = input.required<TeacherChoice[]>();
  readonly days = input.required<number[]>();

  // The open section or teacher.
  readonly selectedId = input<number | null>(null);
  readonly day = input.required<number>();

  readonly modeSelect = output<DraftViewMode>();
  readonly choiceSelect = output<number>();
  readonly daySelect = output<number>();

  readonly radioName = `timetable-view-${nextId++}`;
  readonly manyGaps = MANY_GAPS;

  readonly search = signal('');

  readonly hasGaps = computed(() => this.teachers().some(t => t.gaps !== null));

  readonly classes = computed(() => {

    const classes = new Map<string, SectionChoice[]>();

    for (const section of this.sections()) {
      classes.set(section.className, [...classes.get(section.className) ?? [], section]);
    }

    return [...classes].map(([name, sections]) => ({ name, sections }));
  });

  readonly foundTeachers = computed(() => {

    const text = toSearchText(this.search().trim());

    return this.teachers().filter(t => toSearchText(t.name).includes(text));
  });

  readonly pluralKey = pluralKey;


  constructor() {

    // The open teacher stays in sight in the list (opened from a lesson, or
    // with the arrows). Only the list scrolls, not the page.
    afterRenderEffect(() => {

      if (this.mode() !== 'teacher') {
        return;
      }

      this.selectedId();

      const list = this.element.nativeElement.querySelector<HTMLElement>('.teachers');
      const item = list?.querySelector<HTMLElement>('[aria-pressed="true"]');

      if (!list || !item) {
        return;
      }

      const listBox = list.getBoundingClientRect();
      const itemBox = item.getBoundingClientRect();

      if (itemBox.top < listBox.top) {
        list.scrollTop -= listBox.top - itemBox.top;
      } else if (itemBox.bottom > listBox.bottom) {
        list.scrollTop += itemBox.bottom - listBox.bottom;
      }
    });
  }
}
