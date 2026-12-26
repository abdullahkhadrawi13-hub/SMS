import { Component, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

import { ResultsColumn, ResultsRow } from '../results';


// The results on the phone, in place of the table: one line per student
// (the name, the term average, and the subjects under the passing mark or
// with missing marks). A tap opens the totals of the student.
@Component({
  selector: 'app-results-list',
  imports: [MatIconModule, TranslatePipe],
  templateUrl: './results-list.html',
  styleUrl: './results-list.css',
})
export class ResultsList {

  readonly columns = input.required<ResultsColumn[]>();
  readonly rows = input.required<ResultsRow[]>();

  // Staff only: the API sends a teacher no averages.
  readonly showAverage = input(false);

  // The student whose totals are open (one at a time).
  readonly openId = signal<number | null>(null);

  toggle(studentId: number): void {
    this.openId.update(id => id === studentId ? null : studentId);
  }

  names(names: string[]): string {
    return names.join(' · ');
  }
}
