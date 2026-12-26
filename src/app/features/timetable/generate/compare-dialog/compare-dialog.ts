import { Component, computed, effect, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { TimetableComparison } from '../../../../core/models/timetable';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { TimetableService } from '../../../../core/services/timetable';
import { StateCard } from '../../../../shared/components/state-card/state-card';

import { getShortName } from '../../shared/timetable-shared';
import { DraftRow } from '../drafts-bar/drafts-bar';


// The API compares 2 or 3 drafts.
const MIN_DRAFTS = 2;
const MAX_DRAFTS = 3;

export interface CompareDialogData {

  // The proposals, and the copy of the current timetable. 2 or more.
  drafts: DraftRow[];
}

interface CompareRow {
  label: string;
  values: (number | null)[];

  // The lowest value, when they are not all the same (null: none is marked).
  best: number | null;
}


// "Compare the proposals" (GET versions/compare): a column for every draft,
// with its two numbers and the free periods of every teacher. The teachers
// with the biggest difference between the drafts come first.
//
// With more than 3 drafts the user picks which ones.
//
// Closes with the id of the draft to open ("Open" under its name).
// Opened with panelClass 'form-dialog' (full screen on the phone).
@Component({
  selector: 'app-compare-dialog',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    TranslatePipe,
    StateCard,
  ],
  templateUrl: './compare-dialog.html',
  styleUrl: './compare-dialog.css',
  host: { class: 'fd' },
})
export class CompareDialog {

  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly language = inject(Language);
  private readonly dialogRef = inject(MatDialogRef<CompareDialog, number>);

  readonly drafts = inject<CompareDialogData>(MAT_DIALOG_DATA).drafts;

  readonly canPick = this.drafts.length > MAX_DRAFTS;

  // The last one is the copy of the current timetable, if there is one.
  readonly pickedIds = signal(
    (this.canPick
      ? [...this.drafts.slice(0, MAX_DRAFTS - 1), this.drafts.at(-1)!]
      : this.drafts
    ).map(d => d.timetableVersionId)
  );

  private readonly comparison = signal<TimetableComparison[] | null>(null);
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');

  // Not when the API refuses these drafts (made from different inputs).
  readonly canRetry = signal(true);

  private readonly reloads = signal(0);

  // The compared drafts, in the order of the answer.
  readonly columns = computed(() =>
    this.comparison()?.map(item => ({
      ...item,
      draft: this.drafts.find(d => d.timetableVersionId === item.timetableVersionId)!,
    })) ?? null
  );

  readonly totals = computed(() => {

    const columns = this.columns() ?? [];

    return {
      gaps: this.toRow('', columns.map(c => c.teacherGaps)),
      repeats: this.toRow('', columns.map(c => c.repeatedSubjects)),
    };
  });

  // Only with the copy: a new generation moves nearly every lesson, so this
  // number says nothing about a proposal alone.
  readonly changes = computed(() => {

    const columns = this.columns() ?? [];
    const hasCopy = columns.some(c => c.draft.kind === 'COPY');

    return hasCopy && columns.every(c => c.differentFromPublished !== null)
      ? columns.map(c => c.differentFromPublished)
      : null;
  });

  readonly teachers = computed<CompareRow[]>(() => {

    const columns = this.columns() ?? [];
    const isArabic = this.language.currentDirection() === 'rtl';
    const all = new Map(columns.flatMap(c => c.teachers).map(t => [t.teacherId, t]));

    return [...all.values()]
      .map(teacher => this.toRow(
        getShortName(isArabic ? teacher.teacherNameAr : teacher.teacherNameEn),
        columns.map(c => c.teachers.find(t => t.teacherId === teacher.teacherId)?.gaps ?? null)
      ))
      .sort((a, b) =>
        getSpread(b) - getSpread(a) || a.label.localeCompare(b.label, isArabic ? 'ar' : 'en')
      );
  });


  constructor() {

    effect((onCleanup) => {

      const ids = this.pickedIds();

      this.reloads();

      this.isLoading.set(true);
      this.errorMessage.set('');

      const request = this.timetableService.compareVersions(ids).subscribe({
        next: (response) => {

          this.isLoading.set(false);

          if (!response.success) {
            this.showError(this.apiMessageService.getMessage(response));
            return;
          }

          this.comparison.set(response.data);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to compare the drafts:', error);

          this.isLoading.set(false);
          this.canRetry.set(error.status !== 400 && this.apiMessageService.canRetry(error));
          this.showError(this.apiMessageService.getErrorMessage(error));
        },
      });

      onCleanup(() => request.unsubscribe());
    });
  }

  private showError(message: string): void {
    this.comparison.set(null);
    this.errorMessage.set(message);
  }

  private toRow(label: string, values: (number | null)[]): CompareRow {

    const numbers = values.filter(v => v !== null);
    const lowest = Math.min(...numbers);

    return {
      label,
      values,
      best: numbers.some(v => v !== lowest) ? lowest : null,
    };
  }

  retry(): void {
    this.reloads.update(count => count + 1);
  }


  // ===== Which drafts (more than 3) =====

  isPicked(draft: DraftRow): boolean {
    return this.pickedIds().includes(draft.timetableVersionId);
  }

  // 3 are picked already, or this is one of the last 2.
  isPickLocked(draft: DraftRow): boolean {
    return this.pickedIds().length === (this.isPicked(draft) ? MIN_DRAFTS : MAX_DRAFTS);
  }

  togglePick(draft: DraftRow): void {

    const isPicked = this.isPicked(draft);

    // In the order of the bar.
    this.pickedIds.set(
      this.drafts
        .filter(d => d === draft ? !isPicked : this.isPicked(d))
        .map(d => d.timetableVersionId)
    );
  }


  open(versionId: number): void {
    this.dialogRef.close(versionId);
  }

  close(): void {
    this.dialogRef.close();
  }
}


// How far the drafts are from each other for one teacher.
function getSpread({ values }: CompareRow): number {
  const numbers = values.filter(v => v !== null);

  return Math.max(...numbers) - Math.min(...numbers);
}
