import { Component, computed, inject, input, model } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

import { StudentGradesReport, StudentGradesTerm } from '../../../core/models/student-grades-report';
import { SchoolNames } from '../../../core/models/school-settings';
import { Language } from '../../../core/services/language';
import { StateCard } from '../../../shared/components/state-card/state-card';
import { StudentStatusBadge } from '../../../shared/components/student-status/student-status';
import { formatNumber } from '../../subjects/shared/subjects-shared';
import {
  getClassSectionParams,
  getRecordStatusMessage,
  getSubjectResult,
  getTermLabelParams,
  isActiveRecord,
  StudentGradesViewer,
} from '../../grades/student-grades/student-grades';


// The marks of one term, like a school certificate: the school, the
// student, then one row per subject (passing mark and total).
//
// The components (quizzes, project, final exam...) are never columns: each
// subject has its own plan, so two subjects of the same term can have
// different ones. A subject's row opens its own components under it, and
// the table keeps the same shape for every term.
@Component({
  selector: 'app-marks-certificate',
  imports: [MatIconModule, TranslatePipe, StateCard, StudentStatusBadge],
  templateUrl: './marks-certificate.html',
  styleUrl: './marks-certificate.css',
})
export class MarksCertificate {

  private readonly language = inject(Language);

  readonly student = input.required<StudentGradesReport>();
  readonly term = input.required<StudentGradesTerm>();

  // null = nothing recorded in the term, or the attendance was not loaded.
  readonly absentDays = input.required<number | null>();

  // null = not loaded: the certificate starts with its title.
  readonly school = input<SchoolNames | null>(null);

  readonly viewer = input<StudentGradesViewer>('portal');

  // The subject whose components are shown (subjectId), one at a time.
  readonly openSubject = model<number | null>(null);

  private readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');

  readonly schoolName = computed(() => {
    const school = this.school();

    return this.isArabic()
      ? school?.schoolNameAr || school?.schoolNameEn
      : school?.schoolNameEn || school?.schoolNameAr;
  });

  readonly studentName = computed(() =>
    this.isArabic() ? this.student().studentNameAr : this.student().studentNameEn
  );

  readonly title = computed(() => getTermLabelParams(this.term(), this.isArabic()));
  readonly classSection = computed(() => getClassSectionParams(this.term(), this.isArabic()));

  readonly isActive = computed(() => isActiveRecord(this.term()));
  readonly statusMessage = computed(() =>
    getRecordStatusMessage(this.term().studentStatus, this.viewer())
  );

  readonly average = computed(() => formatNumber(this.term().termAverage));

  readonly subjects = computed(() => {

    const isArabic = this.isArabic();
    const name = (item: { nameAr: string; nameEn: string }) => isArabic ? item.nameAr : item.nameEn;

    return this.term().subjects.map(subject => ({
      id: subject.subjectId,
      name: isArabic ? subject.subjectAr : subject.subjectEn,
      hasTeacher: subject.hasTeacher,
      passingMark: formatNumber(subject.passingMark),
      total: formatNumber(subject.total),
      isBelow: getSubjectResult(subject) === 'below',

      components: subject.components.map(component => ({
        id: component.subjectPlanComponentId,
        name: name(component),
        score: formatNumber(component.score) || '—',
        weight: formatNumber(component.weight),

        // Quiz 1, quiz 2... A component with one assessment is that
        // assessment, so its own score says it all.
        assessments: component.assessments.length > 1
          ? component.assessments.map(item => ({
              id: item.assessmentId,
              name: name(item),
              mark: formatNumber(item.mark) || '—',
              max: formatNumber(item.maxMark),
            }))
          : [],
      })),
    }));
  });


  toggle(subjectId: number): void {
    this.openSubject.update(open => open === subjectId ? null : subjectId);
  }
}
