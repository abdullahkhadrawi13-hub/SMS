import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { MatIconModule } from '@angular/material/icon';

import { DashboardTerm } from '../../../../core/models/dashboard';
import { Language } from '../../../../core/services/language';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import {
  formatLongDate,
  fromApiDate,
} from '../../../settings/academic-years/academic-years';



const DAY_MS = 24 * 60 * 60 * 1000;


// "الفصل الحالي" on every role dashboard:
// the term and its dates, the week of the term, and whether its grades
// are open or closed (areGradesClosed).
//
// isAdmin: only the Admin sees the reminder to close the grades
// (closing them is an Admin action on the academic years page).
// showYearsLink: the "السنوات والفصول الدراسية" link at the bottom. Off for
// the Teacher, Student and Parent, who cannot open the Settings pages.
@Component({
  selector: 'app-current-term-card',
  imports: [
    RouterLink,
    TranslatePipe,
    MatIconModule,
    StatusBadge,
  ],
  templateUrl: './current-term-card.html',
  styleUrl: './current-term-card.css',
})
export class CurrentTermCard {

  private readonly language = inject(Language);

  // null: no term is current. One message instead of the facts.
  readonly data = input.required<DashboardTerm | null>();
  readonly isAdmin = input(false);
  readonly showYearsLink = input(true);

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  // The facts of the term, ready for the template.
  readonly facts = computed(() => {
    const term = this.data();
    const isArabic = this.isArabic();

    return term && {
      name: isArabic ? term.nameAr : term.nameEn,
      yearName: term.yearName,
      startDate: formatLongDate(term.startDate, isArabic),
      endDate: formatLongDate(term.endDate, isArabic),
      week: this.getWeek(term),
      areGradesClosed: term.areGradesClosed,
    };
  });

  // The week of the term today ("11 من 20"), kept between 1 and the last week.
  private getWeek(term: DashboardTerm) {
    const start = fromApiDate(term.startDate).getTime();
    const end = fromApiDate(term.endDate).getTime();

    const total = Math.max(1, Math.ceil((end - start + DAY_MS) / (7 * DAY_MS)));
    const passed = Math.floor((Date.now() - start) / (7 * DAY_MS)) + 1;
    const current = Math.min(total, Math.max(1, passed));

    return {
      current,
      total,
      percent: Math.round((current / total) * 100),
    };
  }
}
