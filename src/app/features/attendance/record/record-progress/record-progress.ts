import { Component, computed, input, output } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { SectionName } from '../../shared/attendance-shared';
import { AttendanceDailySummary } from '../../../../core/models/attendance';

// The line above the record tab's fields: how many sections have their
// attendance recorded on this day (gold bar), and a button that opens the
// next section that is not recorded yet. When every section is recorded it
// says so, with a button to the absentees tab.
// It only shows the data; the record tab loads it and opens the sheets.
@Component({
  selector: 'app-record-progress',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './record-progress.html',
  styleUrl: './record-progress.css',
})
export class RecordProgress {

  // The summary of the selected day.
  readonly summary = input.required<AttendanceDailySummary>();

  // The next section to record (null = none left).
  readonly nextName = input<SectionName | null>(null);

  // No sheet is open yet: the button says "Start" instead of "Next".
  readonly starting = input(false);

  // The sheet has unsaved changes: the button is hidden (Save moves on).
  readonly locked = input(false);

  readonly openNext = output<void>();
  readonly showAbsentees = output<void>();

  readonly complete = computed(() =>
    this.summary().totalSections > 0
    && this.summary().completedSections === this.summary().totalSections
  );

  readonly progress = computed(() => {

    const { completedSections, totalSections } = this.summary();

    return totalSections > 0
      ? Math.round((completedSections / totalSections) * 100)
      : 0;
  });
}
