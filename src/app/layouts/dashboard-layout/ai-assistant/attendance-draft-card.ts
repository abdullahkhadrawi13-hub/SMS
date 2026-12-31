import { Component, computed, inject, input, output } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { AiAttendanceDraft } from '../../../core/models/ai-assistant';
import { Language } from '../../../core/services/language';
import { formatAttendanceDate } from '../../../features/attendance/shared/attendance-shared';


// The attendance the assistant prepared, for the user to check before saving.
// It only shows it: the chat (ai-assistant) saves.
@Component({
  selector: 'app-attendance-draft-card',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe
  ],
  templateUrl: './attendance-draft-card.html',
  styleUrl: './attendance-draft-card.css',
})
export class AttendanceDraftCard {

  private readonly language = inject(Language);

  readonly draft = input.required<AiAttendanceDraft>();

  // False once the conversation went on: an old draft may have been corrected
  // in a later one, so it can no longer be saved.
  readonly canSave = input(true);

  readonly save = output<void>();

  readonly view = computed(() => {
    const draft = this.draft();
    const isArabic = this.language.currentDirection() === 'rtl';

    return {
      section: {
        class: isArabic ? draft.class_ar : draft.class_en,
        section: isArabic ? draft.section_ar : draft.section_en
      },
      date: formatAttendanceDate(draft.date, isArabic),
      absent: draft.absent.map(name => (isArabic ? name.ar : name.en))
    };
  });

}
