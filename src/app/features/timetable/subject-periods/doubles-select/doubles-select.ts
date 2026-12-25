import { Component, computed, input, output } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { pluralKey } from '../../../../shared/utils/plural';


// How many times a week a subject has two periods in a row:
// None / once / twice… Never more than the weekly periods can hold.
// The same states as the number beside it (periods-cell).
@Component({
  selector: 'app-doubles-select',
  imports: [TranslatePipe],
  templateUrl: './doubles-select.html',
  styleUrl: './doubles-select.css',
})
export class DoublesSelect {

  readonly value = input.required<number>();
  readonly savedValue = input.required<number>();

  // The weekly periods of the subject: two of them for each time.
  readonly weekly = input.required<number>();

  readonly label = input.required<string>();

  readonly readOnly = input(false);
  readonly disabled = input(false);
  readonly invalid = input(false);

  // The id of the line that says what is wrong.
  readonly errorId = input<string | null>(null);

  readonly valueChange = output<number>();

  // The value stays in the list when the weekly periods went under it, so
  // the admin sees what is wrong.
  readonly options = computed(() => {

    const max = Math.max(Math.floor(this.weekly() / 2), this.value());

    return Array.from({ length: max + 1 }, (_, times) => times);
  });

  readonly pluralKey = pluralKey;
}
