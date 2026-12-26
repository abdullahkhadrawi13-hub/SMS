import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { ParentChildDto } from '../../../core/models/parent';
import { StudentStatus } from '../../../core/models/student';
import { ApiMessageService } from '../../../core/services/api-message';
import { Language } from '../../../core/services/language';
import { ParentsService } from '../../../core/services/parents';
import { ChildPicker, ChildPickerCard } from '../../../shared/components/child-picker/child-picker';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import { StateCard } from '../../../shared/components/state-card/state-card';
import { getAvatarTone, getFullName, getInitials } from '../../../shared/utils/person-name';
import { getClassSectionParams } from '../../grades/student-grades/student-grades';
import { StudentHistory } from '../student-history/student-history';


// The parent's page: the academic history of one child at a time.
// Route: /academic-history?child=5&term=4 (Parent).
//
// Unlike «علامات أبنائي», a child who graduated, withdrew or moved to
// another school has their history here too.
@Component({
  selector: 'app-children-history',
  imports: [TranslatePipe, ChildPicker, PageHeader, StateCard, StudentHistory],
  templateUrl: './children-history.html',
})
export class ChildrenHistory {

  private readonly parentsService = inject(ParentsService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly language = inject(Language);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  private readonly children = signal<ParentChildDto[]>([]);

  readonly loading = signal(true);
  readonly errorMessage = signal('');

  private readonly params = toSignal(this.route.queryParamMap);

  // The child in ?child=, else the first regular one, else the first.
  readonly selectedId = computed(() => {

    const children = this.children();
    const wanted = Number(this.params()?.get('child'));

    return (
      children.find(child => child.studentId === wanted)
      ?? children.find(child => child.studentStatus === StudentStatus.Active)
      ?? children[0]
    )?.studentId ?? null;
  });

  readonly cards = computed<ChildPickerCard[]>(() => {

    const isArabic = this.language.currentDirection() === 'rtl';

    return this.children().map(child => ({
      studentId: child.studentId,
      name: getFullName(child, isArabic),
      initials: getInitials(child, isArabic),
      avatarTone: getAvatarTone(child.studentId),
      classSection: getClassSectionParams(child, isArabic),
      status: child.studentStatus,
    }));
  });


  constructor() {
    this.load();
  }


  // Another child: the open term belongs to the first one, so it closes.
  pick(studentId: number): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { child: studentId, term: null },
      queryParamsHandling: 'merge',
    });
  }


  // GET /api/parents/me
  load(): void {

    this.loading.set(true);
    this.errorMessage.set('');

    this.parentsService
      .getMe()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {

          this.loading.set(false);

          if (!response.success || !response.data) {
            this.errorMessage.set(this.apiMessageService.getMessage(response));
            return;
          }

          this.children.set(response.data.children ?? []);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the children:', error);

          this.loading.set(false);
          this.errorMessage.set(this.apiMessageService.getErrorMessage(error));
        },
      });
  }
}
