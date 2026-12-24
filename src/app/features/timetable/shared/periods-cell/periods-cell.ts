import { Component, computed, input, output } from '@angular/core';

import { toEnglishDigits } from '../../../../shared/utils/english-digits';


// One number of periods in a timetable input table, with the same states
// as a mark in the grade sheet:
//   saved (grey) · changed and not saved (yellow) · wrong (red)
//
// An empty cell (0) is white while the table waits to be filled. Once the
// table has numbers ([dash] = true) it is grey with a "—", so it reads as
// left empty on purpose.
//
// Only digits can be typed (Arabic digits become English ones).
@Component({
  selector: 'app-periods-cell',
  templateUrl: './periods-cell.html',
  styleUrl: './periods-cell.css',
})
export class PeriodsCell {

  // 0 = empty.
  readonly value = input.required<number>();
  readonly savedValue = input.required<number>();

  readonly label = input.required<string>();

  readonly readOnly = input(false);
  readonly disabled = input(false);
  readonly invalid = input(false);
  readonly dash = input(false);

  // The id of the line that says what is wrong.
  readonly errorId = input<string | null>(null);

  readonly valueChange = output<number>();


  readonly text = computed(() => this.value() > 0 ? String(this.value()) : '');

  readonly isChanged = computed(() => this.value() !== this.savedValue());


  onInput(event: Event): void {

    const field = event.target as HTMLInputElement;

    const value = Number(toEnglishDigits(field.value).replace(/\D/g, ''));

    // Written here too: the binding does not run when the value is the
    // same (typing a letter, or 0 in an empty cell).
    field.value = value > 0 ? String(value) : '';

    this.valueChange.emit(value);
  }
}
