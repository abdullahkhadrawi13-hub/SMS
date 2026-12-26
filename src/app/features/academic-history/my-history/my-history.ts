import { Component } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { StudentHistory } from '../student-history/student-history';


// The student's academic history. Route: /academic-history (Student).
@Component({
  selector: 'app-my-history',
  imports: [TranslatePipe, PageHeader, StudentHistory],
  template: `
    <app-page-header
      [title]="'ACADEMIC_HISTORY.TITLE' | translate"
      [subtitle]="'ACADEMIC_HISTORY.SUBTITLE' | translate"
    />

    <app-student-history />
  `,
})
export class MyHistory {}
