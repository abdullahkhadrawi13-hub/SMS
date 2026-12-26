import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { MatIconModule } from '@angular/material/icon';

import { DashboardNotice } from '../dashboard.models';


// "يحتاج انتباهك" on the Teacher and Parent dashboards: a list the
// dashboard builds itself (DashboardNotice), with the same look as
// app-attention-card on the Admin dashboard.
// An empty list shows "لا شيء يحتاج انتباهك الآن".
@Component({
  selector: 'app-notices-card',
  imports: [
    RouterLink,
    TranslatePipe,
    MatIconModule,
  ],
  templateUrl: './notices-card.html',
  styleUrl: './notices-card.css',
})
export class NoticesCard {

  readonly notices = input.required<DashboardNotice[]>();

  readonly icons: Record<DashboardNotice['tone'], string> = {
    warn: 'warning_amber',
    info: 'info',
    bad: 'cancel',
  };
}
