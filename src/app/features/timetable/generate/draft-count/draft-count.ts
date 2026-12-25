import { Component, input, model } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';


// How many drafts to ask for: 1 to 3 (the API takes no more).
@Component({
  selector: 'app-draft-count',
  imports: [TranslatePipe],
  templateUrl: './draft-count.html',
  styleUrl: './draft-count.css',
})
export class DraftCount {

  readonly count = model.required<number>();

  // Of the radio buttons: different in every place that uses this one.
  readonly name = input.required<string>();

  readonly disabled = input(false);

  readonly counts = [1, 2, 3] as const;
}
