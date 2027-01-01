import { Component, input, output } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { SchoolClassSimpleDto } from '../../../core/models/school-class';


// One button of the board.
export interface PickItem {
  id: number;
  label: string;

  // The small line under the label: a text (a name), or a translation key.
  note?: string;
  noteKey?: string;
  noteParams?: Record<string, number | undefined>;

  // 'ok' = finished, 'warn' = started and not finished.
  tone?: 'ok' | 'warn';
}

// A line of the board. No label: only the buttons (subjects, classes).
export interface PickGroup {
  id: number;
  label: string;
  items: PickItem[];
}

// What every list with sections has (assignments, sections, daily summary).
export interface SectionRow {
  classId: number;
  classNameAr: string;
  classNameEn: string;
  sectionId: number;
  sectionAr: string;
  sectionEn: string;
}


// The sections of the school in one place, to open one with one click,
// instead of an empty card that asks to fill the lists above it one by one.
// Used where nothing is chosen yet (attendance, grades, results, subjects,
// the attendance report). The lists above it stay, to change the choice.
@Component({
  selector: 'app-pick-board',
  imports: [TranslatePipe],
  templateUrl: './pick-board.html',
  styleUrl: './pick-board.css',
})
export class PickBoard {

  readonly title = input.required<string>();
  readonly groups = input.required<PickGroup[]>();

  readonly pick = output<number>();
}


// A line for every class, each section once.
// classOrder: the ids of the classes in their order (none: as they come).
export function toSectionGroups<T extends SectionRow>(
  rows: T[],
  isArabic: boolean,
  classOrder: number[] = [],
  more: (row: T) => Partial<PickItem> = () => ({}),
): PickGroup[] {

  const groups = new Map<number, PickGroup>();

  for (const row of rows) {

    const group = groups.get(row.classId) ?? {
      id: row.classId,
      label: isArabic ? row.classNameAr : row.classNameEn,
      items: [],
    };

    groups.set(row.classId, group);

    if (!group.items.some(item => item.id === row.sectionId)) {
      group.items.push({
        id: row.sectionId,
        label: isArabic ? row.sectionAr : row.sectionEn,
        ...more(row),
      });
    }
  }

  if (classOrder.length === 0) {
    return [...groups.values()];
  }

  for (const group of groups.values()) {
    group.items.sort((a, b) => a.label.localeCompare(b.label));
  }

  return classOrder.flatMap(id => groups.get(id) ?? []);
}

// Only the classes, one button each.
export function toClassGroups(classes: SchoolClassSimpleDto[], isArabic: boolean): PickGroup[] {
  return classes.length === 0 ? [] : [{
    id: 0,
    label: '',
    items: classes.map(c => ({ id: c.schoolClassId, label: isArabic ? c.classNameAr : c.classNameEn })),
  }];
}
