import { Component, computed, DestroyRef, effect, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { TranslatePipe } from '@ngx-translate/core';

import { ApiResponse } from '../../../../core/models/api-response';
import { StudentDashboardCard } from '../../../../core/models/dashboard';
import { StudentStatus } from '../../../../core/models/student';
import { PublishedTimetable } from '../../../../core/models/timetable';
import { ApiMessageService } from '../../../../core/services/api-message';
import { DashboardService } from '../../../../core/services/dashboard';
import { Language } from '../../../../core/services/language';
import { TimetableService } from '../../../../core/services/timetable';
import {
  ChildPicker,
  ChildPickerCard,
} from '../../../../shared/components/child-picker/child-picker';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { getAvatarTone, getInitialsFromFullName } from '../../../../shared/utils/person-name';
import { getStatusMessageIcon } from '../../../../shared/utils/student-status-icons';

import { PersonalWeek } from '../personal-week/personal-week';
import { SchoolToday } from '../school-today';


// «جدول أبنائي». Route: /timetable (Parent).
//   1. GET /api/dashboard/parent/me                     the children
//   2. GET /api/timetable/published/by-student/{id}     the picked one
//
// The picked child is in the address (?child=<studentId>), as on «حضور
// أبنائي»; with none there, the first active child. Each child is loaded
// once while the page is open. A child who left the school has no timetable:
// a message, and no request.
@Component({
  selector: 'app-children-timetable',
  imports: [
    TranslatePipe,
    ChildPicker,
    PageHeader,
    PersonalWeek,
    StateCard,
  ],
  providers: [SchoolToday],
  templateUrl: './children-timetable.html',
})
export class ChildrenTimetable implements OnInit {

  private readonly dashboardService = inject(DashboardService);
  private readonly timetableService = inject(TimetableService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly language = inject(Language);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly school = inject(SchoolToday);

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // ===== Children =====

  private readonly children = signal<StudentDashboardCard[]>([]);
  readonly childrenLoading = signal(false);
  readonly childrenError = signal('');

  readonly cards = computed<ChildPickerCard[]>(() => {

    const isArabic = this.isArabic();

    return this.children().map(child => {

      const name = isArabic ? child.studentNameAr : child.studentNameEn;

      return {
        studentId: child.studentId,
        name,
        initials: getInitialsFromFullName(name),
        avatarTone: getAvatarTone(child.studentId),
        classSection: {
          class: isArabic ? child.classNameAr : child.classNameEn,
          section: isArabic ? child.sectionAr : child.sectionEn,
        },
        status: child.studentStatus,
      };
    });
  });

  private readonly queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  // The API sends the active children first.
  readonly selected = computed(() => {

    const id = Number(this.queryParams().get('child'));

    return this.cards().find(c => c.studentId === id) ?? this.cards()[0] ?? null;
  });

  // A child who is not in the school now.
  readonly inactiveIcon = computed(() => {
    const status = this.selected()?.status;

    return status === undefined || status === StudentStatus.Active
      ? null
      : getStatusMessageIcon(status);
  });

  readonly subtitle = computed(() => {

    const term = this.children().find(c => c.currentTerm)?.currentTerm;

    return term
      ? { term: this.isArabic() ? term.termNameAr : term.termNameEn, year: term.yearName }
      : null;
  });


  // ===== The week of the picked child =====

  // By studentId.
  private readonly loaded = signal<Record<number, ApiResponse<PublishedTimetable>>>({});

  readonly week = computed(() => {

    const id = this.selected()?.studentId;
    const response = id === undefined ? undefined : this.loaded()[id];

    return response && {
      timetable: response.data,
      message: this.isArabic() ? response.messageAr : response.messageEn,
    };
  });

  readonly weekError = signal('');
  readonly canRetryWeek = signal(true);
  private readonly weekReload = signal(0);


  constructor() {

    effect((onCleanup) => {

      const id = this.selected()?.studentId;

      this.weekReload();
      this.weekError.set('');

      if (id === undefined || this.inactiveIcon() || this.week()) {
        return;
      }

      const request = this.timetableService.getPublishedByStudent(id).subscribe({
        next: (response) => {

          if (!response.success) {
            this.weekError.set(this.apiMessageService.getMessage(response));
            return;
          }

          this.loaded.update(all => ({ ...all, [id]: response }));
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the timetable of the child:', error);

          // 403: not one of this parent's children. No "Retry".
          this.weekError.set(this.apiMessageService.getErrorMessage(error));
          this.canRetryWeek.set(this.apiMessageService.canRetry(error));
        },
      });

      onCleanup(() => request.unsubscribe());
    });
  }

  ngOnInit(): void {
    this.loadChildren();
  }

  // GET /api/dashboard/parent/me
  loadChildren(): void {

    this.childrenLoading.set(true);
    this.childrenError.set('');

    this.dashboardService
      .getParentMe()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {

          this.childrenLoading.set(false);

          if (!response.success) {
            this.childrenError.set(this.apiMessageService.getMessage(response));
            return;
          }

          this.children.set(response.data.children);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the children:', error);

          this.childrenLoading.set(false);
          this.childrenError.set(this.apiMessageService.getErrorMessage(error));
        },
      });
  }

  select(studentId: number): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { child: studentId },
      queryParamsHandling: 'merge',
    });
  }

  retryWeek(): void {
    this.weekReload.update(count => count + 1);
  }
}
