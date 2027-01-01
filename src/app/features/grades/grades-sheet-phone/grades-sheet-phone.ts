import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';

import { RouterLink } from '@angular/router';

import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import {
  PhoneAssessment,
  PhoneAssessmentGroup,
  PhoneSheetRow,
} from '../grades';


// The grade sheet on the phone: one assessment at a time.
//
// The teacher picks an assessment at the top ("Quiz 1 · out of 10"), and
// under it there is one line per student: the name, the total and result
// saved so far, and one big mark field. The picker stays at the top while
// the list scrolls, so it is always clear which assessment is being filled.
//
// Display only: grades-sheet works out the rows (the same cells as its
// table) and receives what the user does.
@Component({
  selector: 'app-grades-sheet-phone',
  imports: [
    RouterLink,
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './grades-sheet-phone.html',
  styleUrl: './grades-sheet-phone.css',
})
export class GradesSheetPhone {

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  // ===== Inputs =====

  // The plan components with their assessments (the choices of the picker).
  readonly groups = input.required<PhoneAssessmentGroup[]>();

  readonly assessmentId = input.required<number | null>();

  // One row per student, for the chosen assessment.
  readonly rows = input.required<PhoneSheetRow[]>();

  readonly editable = input(false);
  readonly saving = input(false);

  // ===== Outputs =====

  readonly assessmentChange = output<number>();
  readonly markInput = output<{ studentId: number; text: string }>();
  readonly markPaste = output<{ studentId: number; event: ClipboardEvent }>();
  readonly openHistory = output<number>();


  private readonly assessments = computed(
    () => this.groups().flatMap(group => group.assessments)
  );

  private readonly index = computed(
    () => this.assessments().findIndex(a => a.assessmentId === this.assessmentId())
  );

  readonly current = computed<PhoneAssessment | null>(() => this.assessments()[this.index()] ?? null);

  // The arrows beside the picker (null = the first / last one).
  readonly previous = computed(() => this.assessments()[this.index() - 1] ?? null);
  readonly next = computed(() => this.assessments()[this.index() + 1] ?? null);

  // Students that have a mark on the screen, saved or typed.
  readonly entered = computed(
    () => this.rows().filter(row => row.text !== '').length
  );


  // Another assessment: its list starts from the first student.
  chooseAssessment(assessmentId: number): void {

    this.assessmentChange.emit(assessmentId);

    const list = this.host.nativeElement;
    const page = list.closest('.content-area');

    // Only when the list is scrolled past its start
    if (page && list.getBoundingClientRect().top < page.getBoundingClientRect().top) {
      list.scrollIntoView({ block: 'start' });
    }
  }

  onMarkInput(studentId: number, event: Event): void {

    const field = event.target as HTMLInputElement;

    this.markInput.emit({ studentId, text: field.value });

    // The reason of a wrong mark makes the line and the save bar taller:
    // keep the line in sight.
    setTimeout(() =>
      field.closest('li')?.scrollIntoView({ block: 'nearest' })
    );
  }

  // Enter ("Next" on the phone's keyboard): the next student.
  onEnter(event: Event): void {

    event.preventDefault();

    const inputs = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLInputElement>('.mark-input')
    );

    const next = inputs[inputs.indexOf(event.target as HTMLInputElement) + 1];

    if (next) {
      next.focus();
      next.select();
    } else {
      // The last student: close the keyboard, so the save bar is in sight.
      (event.target as HTMLInputElement).blur();
    }
  }
}
