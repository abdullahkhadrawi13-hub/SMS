import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { TranslatePipe } from '@ngx-translate/core';

import { catchError, debounceTime, map, of, Subject, switchMap } from 'rxjs';

import { ParentDto, ParentRelationship } from '../../../core/models/parent';
import { ApiMessageService } from '../../../core/services/api-message';
import { Language } from '../../../core/services/language';
import { ParentsService } from '../../../core/services/parents';
import { ActionResult } from '../../../shared/services/action-result';
import { getAvatarTone, getFullName, getInitials } from '../../../shared/utils/person-name';

import { findTakenRelationships, isRelationshipTaken } from '../parents';
import { RelationshipToggle } from '../relationship-toggle/relationship-toggle';


// The same numbers as the student picker.
const SEARCH_MIN_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_PAGE_SIZE = 20;


export interface StudentLinkParentData {
  studentId: number;
  studentName: string;

  // The parents the student already has.
  parents: ParentDto[];
}


// "Link a parent", from the student's page: the other side of
// parent-link-child (the same request: POST /api/parents/{id}/students).
// Closes with true once the parent is linked.
@Component({
  selector: 'app-student-link-parent',
  imports: [
    RouterLink,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    RelationshipToggle,
  ],
  templateUrl: './student-link-parent.html',
  // The chosen person looks the same in the two dialogs.
  styleUrls: ['../parent-link-child/parent-link-child.css', './student-link-parent.css'],
  host: { class: 'fd' }
})
export class StudentLinkParent {

  private readonly parentsService = inject(ParentsService);
  private readonly apiMessageService = inject(ApiMessageService);
  private readonly actionResult = inject(ActionResult);
  private readonly language = inject(Language);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(MatDialogRef<StudentLinkParent, boolean>);

  readonly data = inject<StudentLinkParentData>(MAT_DIALOG_DATA);

  readonly minLength = SEARCH_MIN_LENGTH;

  private readonly isArabic = computed(() => this.language.currentDirection() === 'rtl');


  // ===== Search =====

  readonly search = signal('');
  private readonly typed = new Subject<string>();

  // null: no search yet, or it is on its way.
  private readonly results = signal<ParentDto[] | null>(null);
  readonly hasError = signal(false);

  readonly rows = computed(() => {

    const linked = new Set(this.data.parents.map(parent => parent.parentId));

    return this.results()?.map(parent => ({
      ...this.toView(parent),
      isLinked: linked.has(parent.parentId),
    })) ?? null;
  });


  // ===== The chosen parent =====

  private readonly parent = signal<ParentDto | null>(null);
  readonly chosen = computed(() => {
    const parent = this.parent();
    return parent && this.toView(parent);
  });

  readonly relationship = signal<ParentRelationship | null>(null);
  readonly isSubmitting = signal(false);

  // The father / mother the student already has.
  readonly taken = computed(() =>
    findTakenRelationships(this.data.parents, this.data.studentId, this.isArabic())
  );


  constructor() {

    // A newer search cancels the older one.
    this.typed
      .pipe(
        debounceTime(SEARCH_DEBOUNCE_MS),
        switchMap(text => text.length < SEARCH_MIN_LENGTH
          ? of(null)
          : this.parentsService.getParents({ search: text, pageSize: SEARCH_PAGE_SIZE }).pipe(
            map(response => response.success ? response.data.items : 'error' as const),
            catchError((error: HttpErrorResponse) => {
              console.error('Failed to search parents:', error);
              return of('error' as const);
            })
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe(found => {
        this.hasError.set(found === 'error');
        this.results.set(found === 'error' ? null : found);
      });
  }


  onSearch(text: string): void {
    this.search.set(text.trim());
    this.results.set(null);
    this.hasError.set(false);
    this.typed.next(text.trim());
  }

  choose(parent: ParentDto): void {
    this.parent.set(parent);
    this.relationship.set(null);
  }

  // "Change": back to the results.
  change(): void {
    this.parent.set(null);
  }

  setRelationship(relationship: ParentRelationship): void {
    if (!isRelationshipTaken(this.taken(), relationship)) {
      this.relationship.set(relationship);
    }
  }


  link(): void {

    const parent = this.parent();
    const relationship = this.relationship();

    if (!parent || relationship === null || this.isSubmitting()) {
      return;
    }

    this.isSubmitting.set(true);

    this.parentsService
      .linkChild(parent.parentId, { studentId: this.data.studentId, relationship })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {

          this.isSubmitting.set(false);

          if (response.success) {
            this.dialogRef.close(true);
          }

          this.actionResult.show(
            response.success ? 'success' : 'error',
            this.apiMessageService.getMessage(response)
          );
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to link the parent:', error);
          this.isSubmitting.set(false);
          this.actionResult.show('error', this.apiMessageService.getErrorMessage(error));
        },
      });
  }


  private toView(parent: ParentDto) {
    return {
      parent,
      name: getFullName(parent, this.isArabic()),
      initials: getInitials(parent, this.isArabic()),
      avatarTone: getAvatarTone(parent.parentId),
    };
  }
}
