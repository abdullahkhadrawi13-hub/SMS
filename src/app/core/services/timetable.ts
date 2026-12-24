import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiResponse } from '../models/api-response';
import {
  SaveTimetableClassDaysRequest,
  SaveTimetablePeriodsRequest,
  SaveTimetableRequirementsRequest,
  TimetableInputs,
} from '../models/timetable';
import { environment } from '../../../environments/environment';

// The timetable API (API Reference, section 16).
@Injectable({
  providedIn: 'root',
})
export class TimetableService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiUrl}/timetable`;


  // GET /api/timetable/inputs?academicTermId=  (Admin, AssistantPrincipal)
  // Everything entered for the term: periods, class days, weekly periods.
  getInputs(academicTermId: number): Observable<ApiResponse<TimetableInputs>> {
    return this.http.get<ApiResponse<TimetableInputs>>(
      `${this.apiUrl}/inputs`,
      { params: { academicTermId } }
    );
  }

  // PUT /api/timetable/inputs/periods  (Admin)
  // Sends the full list. data is null.
  savePeriods(body: SaveTimetablePeriodsRequest): Observable<ApiResponse<null>> {
    return this.http.put<ApiResponse<null>>(
      `${this.apiUrl}/inputs/periods`,
      body
    );
  }

  // PUT /api/timetable/inputs/class-days  (Admin)
  // Sends the days of every class together. data is null.
  saveClassDays(body: SaveTimetableClassDaysRequest): Observable<ApiResponse<null>> {
    return this.http.put<ApiResponse<null>>(
      `${this.apiUrl}/inputs/class-days`,
      body
    );
  }

  // PUT /api/timetable/inputs/requirements  (Admin)
  // Sends the weekly periods of one class, all its sections together.
  // data is null.
  saveRequirements(body: SaveTimetableRequirementsRequest): Observable<ApiResponse<null>> {
    return this.http.put<ApiResponse<null>>(
      `${this.apiUrl}/inputs/requirements`,
      body
    );
  }
}
