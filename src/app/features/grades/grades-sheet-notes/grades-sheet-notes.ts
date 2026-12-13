import { Component, input } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetNote } from '../grades';


// The notes above the grade sheet's table: grades closed, no plan,
// plan not complete, read-only, open component with no assessment.
//
// The sheet (app-grades-sheet) decides which notes show:
// this component only shows them.
@Component({
  selector: 'app-grades-sheet-notes',
  imports: [
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './grades-sheet-notes.html',
  styleUrl: './grades-sheet-notes.css',
})
export class GradesSheetNotes {

  readonly notes = input.required<SheetNote[]>();
}
