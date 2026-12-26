import { Component, computed, effect, inject, input, model, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { TimetableVersion } from '../../../../core/models/timetable';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { TimetableService } from '../../../../core/services/timetable';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import {
  formatApiDateTimeAsDate,
  formatApiDateTimeAsTime,
} from '../../../../shared/utils/date-time';

import { DraftViewMode, toDraftLessons, toSortedIds } from '../../draft-view/draft-shared';
import { DraftView, WeekChoices } from '../../draft-view/draft-view/draft-view';


// A timetable that was published before.
export interface PreviousTimetableItem {
  timetableVersionId: number;
  publishedAt: string;

  // When the next one took its place (null: not known).
  until: string | null;
}


// One timetable that was published before (Admin): when it was used, and the
// week of any section or teacher in it.
//   GET /api/timetable/versions/{id}
// In the current term it can be copied, to publish it again.
//
// The choice of another timetable is the content (timetable-choice).
@Component({
  selector: 'app-previous-timetable',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    DraftView,
    StateCard,
  ],
  templateUrl: './previous-timetable.html',
  styleUrls: ['../published-tab/published-tab.css', './previous-timetable.css'],
})
export class PreviousTimetable {

  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly language = inject(Language);
  private readonly translate = inject(TranslateService);

  readonly item = input.required<PreviousTimetableItem>();

  readonly isCurrentTerm = input.required<boolean>();

  // "Copy this timetable" shows, and can be pressed.
  readonly showCopy = input(false);
  readonly canCopy = input(false);

  readonly copy = output<void>();

  // Shared with the current timetable, so the same week stays open.
  readonly mode = model.required<DraftViewMode>();
  readonly sectionId = model.required<number | null>();
  readonly teacherId = model.required<number | null>();

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  // "Published from 9 November 2026 to 26 December 2026."
  usedText(): string {

    const { publishedAt, until } = this.item();
    const isArabic = this.isArabic();
    const from = formatApiDateTimeAsDate(publishedAt, isArabic);

    if (!until) {
      return this.translate.instant('TIMETABLE.HISTORY.WAS_PUBLISHED_ON', { from });
    }

    const to = formatApiDateTimeAsDate(until, isArabic);

    // Replaced on the same day.
    if (from === to) {
      return this.translate.instant('TIMETABLE.HISTORY.WAS_ON_DAY', {
        day: from,
        from: formatApiDateTimeAsTime(publishedAt, isArabic),
        to: formatApiDateTimeAsTime(until, isArabic),
      });
    }

    return this.translate.instant('TIMETABLE.HISTORY.WAS_FROM_TO', { from, to });
  }


  // ===== The lessons =====

  // The list can be read again: only another timetable is loaded.
  private readonly versionId = computed(() => this.item().timetableVersionId);

  readonly version = signal<TimetableVersion | null>(null);
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');

  private readonly reloads = signal(0);

  readonly lessons = computed(() => {
    const version = this.version();

    return version ? toDraftLessons(version, this.isArabic()) : [];
  });

  // The sections and teachers of that time: they may not be the ones of today.
  readonly choices = computed<WeekChoices>(() => {

    const lessons = this.lessons();
    const sections = new Map(lessons.map(l => [l.sectionId, l]));
    const teachers = new Map(lessons.map(l => [l.teacherId, l]));

    return {
      sections: [...sections.values()].map(l => ({
        id: l.sectionId,
        name: l.sectionName,
        className: l.className,
        letter: l.sectionLetter,
      })),

      teachers: [...teachers.values()]
        .map(l => ({ id: l.teacherId, name: l.teacherName, shortName: l.teacherShortName, gaps: null }))
        .sort((a, b) => a.name.localeCompare(b.name, this.isArabic() ? 'ar' : 'en')),

      days: toSortedIds(lessons.map(l => l.day)),
    };
  });


  constructor() {

    effect((onCleanup) => {

      const id = this.versionId();

      this.reloads();

      this.isLoading.set(true);
      this.errorMessage.set('');

      const request = this.timetableService.getVersion(id).subscribe({
        next: (response) => {

          this.isLoading.set(false);

          if (!response.success) {
            this.showError(this.apiMessageService.getMessage(response));
            return;
          }

          this.version.set(response.data);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the previous timetable:', error);

          this.isLoading.set(false);
          this.showError(this.apiMessageService.getErrorMessage(error));
        },
      });

      onCleanup(() => request.unsubscribe());
    });
  }

  private showError(message: string): void {
    this.version.set(null);
    this.errorMessage.set(message);
  }

  retry(): void {
    this.reloads.update(count => count + 1);
  }
}
