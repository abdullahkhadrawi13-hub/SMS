import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';

import { Theme } from '../../../core/services/theme';


// The light / dark switch in the navbar: a sun in the light theme, a moon in
// the dark. A real switch (role="switch"): its label stays "الوضع الداكن"
// and aria-checked says whether it is on.
@Component({
  selector: 'app-theme-switcher',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  templateUrl: './theme-switcher.html',
  styleUrl: './theme-switcher.css'
})
export class ThemeSwitcher {

  private readonly themeService = inject(Theme);

  readonly isDark = computed(() => this.themeService.currentTheme() === 'dark');

  switchTheme(): void {
    this.themeService.toggleTheme();
  }
}
