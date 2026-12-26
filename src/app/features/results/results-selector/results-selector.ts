import { Component, computed, inject, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';

import { SchoolClassSimpleDto } from '../../../core/models/school-class';
import { ActiveSectionDto } from '../../../core/models/section';
import { Language } from '../../../core/services/language';
import { getTermLabel, TermOption } from '../../subjects/shared/subjects-shared';

import { ResultsMode, TeacherSectionOption } from '../results';


// The fields that choose the section, above the results.
//   staff:   term, class, section
//   teacher: one field, the sections they teach in the current term
// It only shows the lists; the page owns the choice.
// (The texts of the fields are shared with the grades page: GRADES.SELECTOR.)
@Component({
  selector: 'app-results-selector',
  imports: [MatIconModule, MatProgressSpinnerModule, TranslatePipe],
  templateUrl: './results-selector.html',
  styleUrl: './results-selector.css',
})
export class ResultsSelector {

  private readonly language = inject(Language);

  readonly mode = input.required<ResultsMode>();

  readonly terms = input<TermOption[]>([]);
  readonly classes = input<SchoolClassSimpleDto[]>([]);
  readonly sections = input<ActiveSectionDto[]>([]);
  readonly sectionsLoading = input(false);
  readonly teacherSections = input<TeacherSectionOption[]>([]);

  readonly termId = input<number | null>(null);
  readonly classId = input<number | null>(null);
  readonly sectionId = input<number | null>(null);

  readonly termChange = output<number>();
  readonly classChange = output<number>();
  readonly sectionChange = output<number>();
  readonly teacherSectionChange = output<TeacherSectionOption>();

  readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  readonly teacherKey = computed(() => `${this.classId()}-${this.sectionId()}`);


  termLabel(term: TermOption): string {
    return getTermLabel(term, this.isArabic());
  }

  onTeacherSelect(key: string): void {
    const option = this.teacherSections().find(item => item.key === key);

    if (option) {
      this.teacherSectionChange.emit(option);
    }
  }
}
