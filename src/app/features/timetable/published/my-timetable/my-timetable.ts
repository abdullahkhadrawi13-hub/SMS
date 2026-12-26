import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { TranslatePipe } from '@ngx-translate/core';

import { PublishedTimetable } from '../../../../core/models/timetable';
import { ApiMessageService } from '../../../../core/services/api-message';
import { Language } from '../../../../core/services/language';
import { Permissions } from '../../../../core/services/permissions';
import { TimetableService } from '../../../../core/services/timetable';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { StateCard } from '../../../../shared/components/state-card/state-card';

import { PersonalWeek } from '../personal-week/personal-week';
import { SchoolToday } from '../school-today';


// «جدولي». Route: /timetable (Teacher and Student).
//   Teacher: GET /api/timetable/published/teacher/me   their own lessons
//   Student: GET /api/timetable/published/student/me   the week of the section
@Component({
  selector: 'app-my-timetable',
  imports: [
    TranslatePipe,
    PageHeader,
    PersonalWeek,
    StateCard,
  ],
  providers: [SchoolToday],
  templateUrl: './my-timetable.html',
})
export class MyTimetable implements OnInit {

  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly language = inject(Language);
  private readonly destroyRef = inject(DestroyRef);

  readonly isTeacher = inject(Permissions).isTeacher;
  readonly school = inject(SchoolToday);

  readonly timetable = signal<PublishedTimetable | null>(null);

  // The message of the response, in both languages (the page can switch).
  private readonly messages = signal({ ar: '', en: '' });

  readonly errorMessage = signal('');
  readonly canRetry = signal(true);

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );

  readonly message = computed(() => this.isArabic() ? this.messages().ar : this.messages().en);

  readonly termName = computed(() => {
    const term = this.school.term();

    return term ? (this.isArabic() ? term.nameAr : term.nameEn) : '';
  });


  ngOnInit(): void {
    this.load();
  }

  load(): void {

    this.timetable.set(null);
    this.errorMessage.set('');

    (this.isTeacher()
      ? this.timetableService.getMyTeacherTimetable()
      : this.timetableService.getMyStudentTimetable()
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          if (!response.success) {
            this.errorMessage.set(this.apiMessageService.getMessage(response));
            return;
          }

          this.messages.set({ ar: response.messageAr, en: response.messageEn });
          this.timetable.set(response.data);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the timetable:', error);

          this.errorMessage.set(this.apiMessageService.getErrorMessage(error));
          this.canRetry.set(this.apiMessageService.canRetry(error));
        },
      });
  }
}
