import { DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';

import { ApiResponse } from '../../../core/models/api-response';
import { ApiMessageService } from '../../../core/services/api-message';


// Loads the one request of a staff dashboard (Admin, AssistantPrincipal,
// Teacher) and keeps its states.
//
//   load()      first load and "Retry": the loading card
//   refresh()   the refresh button of "حضور اليوم": the numbers stay on the
//               screen until the new ones arrive
export class DashboardLoader<T> {

  private readonly apiMessageService = inject(ApiMessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly data = signal<T | null>(null);
  readonly isRefreshing = signal(false);
  readonly errorMessage = signal('');

  // false after a 403: the error card shows no "Retry".
  readonly errorRetryable = signal(true);


  constructor(private readonly request: () => Observable<ApiResponse<T>>) {}


  load(): void {
    this.data.set(null);
    this.send();
  }

  refresh(): void {
    if (!this.isRefreshing()) {
      this.isRefreshing.set(true);
      this.send();
    }
  }


  private send(): void {

    this.errorMessage.set('');
    this.errorRetryable.set(true);

    this.request()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.isRefreshing.set(false);

          if (!response.success || !response.data) {
            this.errorMessage.set(this.apiMessageService.getMessage(response));
            return;
          }

          this.data.set(response.data);
        },

        error: (error: HttpErrorResponse) => {
          console.error('Failed to load the dashboard:', error);

          this.isRefreshing.set(false);
          this.errorRetryable.set(error.status !== 403);
          this.errorMessage.set(this.apiMessageService.getErrorMessage(error));
        },
      });
  }
}


// Call it in a field of the page (its injection context).
export function dashboardLoader<T>(
  request: () => Observable<ApiResponse<T>>
): DashboardLoader<T> {
  return new DashboardLoader(request);
}
