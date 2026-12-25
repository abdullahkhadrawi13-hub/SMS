import { Component } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';


// What "periods in a row" means, drawn: the same 7 weekly periods with
// none, one and two pairs. Opens from the link above the table.
@Component({
  selector: 'app-doubles-help',
  imports: [TranslatePipe],
  templateUrl: './doubles-help.html',
  styleUrl: './doubles-help.css',
})
export class DoublesHelp {

  readonly examples = ['NONE', 'ONCE', 'TWICE'].map((key, pairs) => ({
    key,

    // true: two periods in a row, false: a single one.
    blocks: [
      ...Array<boolean>(pairs).fill(true),
      ...Array<boolean>(7 - pairs * 2).fill(false),
    ],
  }));
}
