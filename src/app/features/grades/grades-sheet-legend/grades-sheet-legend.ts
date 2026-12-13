import { Component, inject, input } from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';

import { map } from 'rxjs';

import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';


// A touch screen (no hover): the history button always shows,
// and the legend says "tap" instead of "point at".
const TOUCH_SCREEN = '(hover: none)';


// The legend under the grade sheet's table: what the colours, the pin,
// the dash and the history button mean, and the keys for typing marks.
//
// editable = true (marks can be typed): also "changed", "not allowed"
// and the keys. Read-only sheets show only the rest.
@Component({
  selector: 'app-grades-sheet-legend',
  imports: [
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './grades-sheet-legend.html',
  styleUrl: './grades-sheet-legend.css',
})
export class GradesSheetLegend {

  private readonly breakpointObserver = inject(BreakpointObserver);

  readonly editable = input(false);

  // The legend line about the history button.
  readonly historyLegendKey = toSignal(
    this.breakpointObserver
      .observe(TOUCH_SCREEN)
      .pipe(map(state => state.matches
        ? 'GRADES.SHEET.LEGEND.HISTORY_TOUCH'
        : 'GRADES.SHEET.LEGEND.HISTORY')),
    { initialValue: 'GRADES.SHEET.LEGEND.HISTORY' }
  );
}
