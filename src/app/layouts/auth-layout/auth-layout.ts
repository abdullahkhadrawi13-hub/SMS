import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { MatIconModule } from '@angular/material/icon';

import { SchoolNames } from '../../core/models/school-settings';
import { Language } from '../../core/services/language';
import { SchoolSettingsService } from '../../core/services/school-settings';
import { LanguageSwitcher } from '../../shared/components/language-switcher/language-switcher';

@Component({
  selector: 'app-auth-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    TranslatePipe,
    MatIconModule,
    LanguageSwitcher
  ],
  templateUrl: './auth-layout.html',
  styleUrl: './auth-layout.css'
})
export class AuthLayout {

  private readonly language = inject(Language);

  // '' until it arrives, when it cannot be read, or when the Admin has not
  // saved it yet: the page is then the same as without it.
  private readonly names = signal<SchoolNames | null>(null);

  // Until the answer (or the error): no headline is shown.
  readonly isLoadingName = signal(true);

  readonly schoolName = computed(() => {
    const names = this.names();

    if (!names) {
      return '';
    }

    return this.language.currentDirection() === 'rtl'
      ? names.schoolNameAr || names.schoolNameEn
      : names.schoolNameEn || names.schoolNameAr;
  });


  constructor() {

    // GET /api/schoolsettings/school/public (no login)
    inject(SchoolSettingsService)
      .getPublicSchoolNames()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: response => {
          this.names.set(response.success ? response.data : null);
          this.isLoadingName.set(false);
        },
        error: error => {
          console.error('Failed to load the school name:', error);
          this.isLoadingName.set(false);
        }
      });
  }
}
