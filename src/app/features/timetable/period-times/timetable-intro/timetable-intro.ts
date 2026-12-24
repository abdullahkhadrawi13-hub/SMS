import { Component, output } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';


// "How is the timetable built?": shown in the first tab while the term has
// no periods, so the admin knows what each step is for before starting.
@Component({
  selector: 'app-timetable-intro',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './timetable-intro.html',
  styleUrl: './timetable-intro.css',
})
export class TimetableIntro {

  readonly start = output<void>();

  // The steps (TIMETABLE.INTRO.STEPS.<step>.TITLE / TEXT), in order.
  readonly steps = ['PERIODS', 'DAYS', 'SUBJECTS', 'GENERATE'] as const;
}
