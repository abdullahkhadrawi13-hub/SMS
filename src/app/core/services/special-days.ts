import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';

import { ApiResponse } from '../models/api-response';
import {
  AddSpecialDaysRequest,
  AddSpecialDaysResult,
  DeleteSpecialDaysResult,
  SchoolCalendar,
  SPECIAL_DAYS_MAX_RANGE,
  SpecialDayKind,
} from '../models/special-day';
import { splitPeriod } from '../../shared/utils/school-days';
import { environment } from '../../../environments/environment';


// Special days API: holidays and extra school days
// (API Reference, section 12, PR #57).
@Injectable({
  providedIn: 'root',
})
export class SpecialDaysService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiUrl}/specialdays`;


  // GET /api/specialdays?from=&to=  (any signed-in user)
  // The weekly days off and the special days of a period of any length.
  // The backend accepts 60 days at most, so a longer period is asked for in
  // pieces, together, and answered as one. If one piece fails, its answer
  // is returned (no half calendar).
  getCalendar(from: string, to: string): Observable<ApiResponse<SchoolCalendar>> {

    const requests = splitPeriod(from, to, SPECIAL_DAYS_MAX_RANGE).map(piece =>
      this.http.get<ApiResponse<SchoolCalendar>>(this.apiUrl, { params: piece })
    );

    return forkJoin(requests).pipe(
      map(responses => {

        const failed = responses.find(response => !response.success);

        if (failed) {
          return failed;
        }

        return {
          ...responses[0],
          data: {
            weeklyDaysOff: responses[0].data.weeklyDaysOff,
            days: responses.flatMap(response => response.data.days),
          },
        };
      })
    );
  }

  // POST /api/specialdays  (Admin)
  // Adds every day of the range (60 days at most).
  add(body: AddSpecialDaysRequest): Observable<ApiResponse<AddSpecialDaysResult>> {
    return this.http.post<ApiResponse<AddSpecialDaysResult>>(this.apiUrl, body);
  }

  // DELETE /api/specialdays?from=&to=&kind=  (Admin)
  // Deletes the days of this kind in the range (60 days at most).
  delete(
    from: string,
    to: string,
    kind: SpecialDayKind
  ): Observable<ApiResponse<DeleteSpecialDaysResult>> {
    return this.http.delete<ApiResponse<DeleteSpecialDaysResult>>(
      this.apiUrl,
      { params: { from, to, kind } }
    );
  }
}
