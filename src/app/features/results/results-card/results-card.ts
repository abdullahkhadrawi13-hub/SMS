import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';

import { SectionResults } from '../../../core/models/results';
import { Language } from '../../../core/services/language';
import { StateCard } from '../../../shared/components/state-card/state-card';
import { StatusBadge } from '../../../shared/components/status-badge/status-badge';
import { pluralKey } from '../../../shared/utils/plural';
import { formatNumber } from '../../subjects/shared/subjects-shared';

import {
  buildColumns,
  buildRows,
  filterRows,
  ResultsFilter,
  ResultsMode,
  ResultsSort,
  sortRows,
} from '../results';
import { ResultsList } from '../results-list/results-list';
import { ResultsTable } from '../results-table/results-table';


// Under 720px a list replaces the table (like the grade sheet).
const NARROW_SCREEN = '(max-width: 719.98px)';


// The card of the results: the section, the filters, then the students as
// a table (results-table) or, on the phone, a list (results-list).
//
// Filters: all / a subject under its passing mark / missing marks.
// Order:   by name, or the highest term average first (staff only:
//          a teacher gets no averages).
@Component({
  selector: 'app-results-card',
  imports: [
    RouterLink,
    MatIconModule,
    TranslatePipe,
    StateCard,
    StatusBadge,
    ResultsList,
    ResultsTable,
  ],
  templateUrl: './results-card.html',
  styleUrl: './results-card.css',
})
export class ResultsCard {

  private readonly language = inject(Language);

  readonly results = input.required<SectionResults>();
  readonly mode = input.required<ResultsMode>();
  readonly isAdmin = input(false);

  readonly pluralKey = pluralKey;

  readonly isNarrow = toSignal(
    inject(BreakpointObserver)
      .observe(NARROW_SCREEN)
      .pipe(map(state => state.matches)),
    { initialValue: false }
  );

  readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  readonly showAverage = computed(() => this.mode() === 'staff');


  // ===== Filter and order =====

  // Another section starts from "all" again; the order stays.
  readonly filter = linkedSignal<SectionResults, ResultsFilter>({
    source: this.results,
    computation: () => 'all',
  });

  readonly sort = signal<ResultsSort>('name');

  toggleSort(): void {
    this.sort.update(sort => sort === 'name' ? 'average' : 'name');
  }


  // ===== What is shown =====

  readonly columns = computed(() => buildColumns(this.results(), this.isArabic()));

  private readonly allRows = computed(() =>
    buildRows(this.results(), this.columns(), this.isArabic())
  );

  readonly rows = computed(() => sortRows(
    filterRows(this.allRows(), this.filter()),
    this.showAverage() ? this.sort() : 'name'
  ));

  readonly filters = computed<{ value: ResultsFilter; labelKey: string; count: number }[]>(() =>
    (['all', 'below', 'missing'] as const).map(value => ({
      value,
      labelKey: `RESULTS.FILTER.${value.toUpperCase()}`,
      count: filterRows(this.allRows(), value).length,
    }))
  );

  readonly sectionAverage = computed(() => formatNumber(this.results().summary.sectionAverage));

  // Without a teacher a subject has no totals, so nobody has an average.
  readonly withoutTeacher = computed(() =>
    this.columns()
      .filter(column => !column.hasTeacher)
      .map(column => column.name)
      .join(this.isArabic() ? '، ' : ', ')
  );
}
