import { Routes } from '@angular/router';

// The roleGuard is in app.routes.ts, like the other sections.
export const RESULTS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./results-page/results-page')
        .then(m => m.ResultsPage)
  }
];
