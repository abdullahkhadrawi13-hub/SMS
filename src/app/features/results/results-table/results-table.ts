import { Component, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { ResultsColumn, ResultsRow, ResultsSort } from '../results';


// The results on the computer: the students × the subjects.
// The student stays at the start and the term average at the end while the
// subjects scroll sideways. The last line is the average of the section.
// The student's name opens their page (staff: on the "Grades" tab).
@Component({
  selector: 'app-results-table',
  imports: [MatIconModule, RouterLink, TranslatePipe],
  templateUrl: './results-table.html',
  styleUrl: './results-table.css',
})
export class ResultsTable {

  readonly columns = input.required<ResultsColumn[]>();
  readonly rows = input.required<ResultsRow[]>();

  // Staff only: the API sends a teacher no averages.
  readonly showAverage = input(false);
  readonly sectionAverage = input('');

  readonly sort = input<ResultsSort>('name');
  readonly sortToggle = output<void>();
}
