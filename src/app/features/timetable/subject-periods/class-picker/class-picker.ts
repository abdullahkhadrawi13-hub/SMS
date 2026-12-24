import { Component, input, output } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { pluralKey } from '../../../../shared/utils/plural';


// What is left to do in a class:
// - NO_SECTIONS / NO_PLANS / NO_DAYS: something must be entered elsewhere
// - INCOMPLETE: some sections do not fill their week exactly
// - COMPLETE: every section is full
export type ClassStatus = 'NO_SECTIONS' | 'NO_PLANS' | 'NO_DAYS' | 'INCOMPLETE' | 'COMPLETE';

export interface ClassOption {
  classId: number;
  name: string;
  status: ClassStatus;

  // Sections that are not full (INCOMPLETE only).
  incompleteCount: number;

  hasChanges: boolean;
}


// One button per class above the subject periods table, each with what is
// left to do in it, so the admin sees which classes still need work.
@Component({
  selector: 'app-class-picker',
  imports: [MatIconModule, TranslatePipe],
  templateUrl: './class-picker.html',
  styleUrl: './class-picker.css',
})
export class ClassPicker {

  readonly classes = input.required<ClassOption[]>();
  readonly selectedId = input.required<number | null>();

  readonly classSelect = output<number>();

  readonly pluralKey = pluralKey;
}
