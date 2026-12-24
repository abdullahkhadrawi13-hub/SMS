import { Component, input, output } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';


// One subject of the section, or one section of the teacher.
export interface LegendItem {
  assignmentId: number;
  title: string;
  detail: string;

  // Periods in the week.
  count: number;
}


// The list beside the week of a draft: pressing an item marks its lessons.
@Component({
  selector: 'app-draft-legend',
  imports: [TranslatePipe],
  templateUrl: './draft-legend.html',
  styleUrl: './draft-legend.css',
})
export class DraftLegend {

  readonly items = input.required<LegendItem[]>();
  readonly title = input.required<string>();
  readonly selectedId = input<number | null>(null);

  readonly itemSelect = output<number>();
}
