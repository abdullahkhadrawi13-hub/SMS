import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiResponse } from '../models/api-response';
import {
  CreateTimetableJobRequest,
  CreateTimetableJobResponse,
  SaveTimetableClassDaysRequest,
  SaveTimetablePeriodsRequest,
  SaveTimetableRequirementsRequest,
  TimetableInputs,
  TimetableJob,
  TimetableReadiness,
  TimetableVersion,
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


  // ===== Readiness and drafts =====

  // GET /api/timetable/inputs/readiness?academicTermId=  (Admin, AssistantPrincipal)
  // What is missing or wrong in the saved inputs.
  getReadiness(academicTermId: number): Observable<ApiResponse<TimetableReadiness>> {
    return this.http.get<ApiResponse<TimetableReadiness>>(
      `${this.apiUrl}/inputs/readiness`,
      { params: { academicTermId } }
    );
  }

  // POST /api/timetable/jobs  (Admin)
  // Starts a generation. It goes on in the server: ask getJob() until it ends.
  createJob(body: CreateTimetableJobRequest): Observable<ApiResponse<CreateTimetableJobResponse>> {
    return this.http.post<ApiResponse<CreateTimetableJobResponse>>(
      `${this.apiUrl}/jobs`,
      body
    );
  }

  // GET /api/timetable/jobs/{id}  (Admin)
  getJob(jobId: number): Observable<ApiResponse<TimetableJob>> {
    return this.http.get<ApiResponse<TimetableJob>>(`${this.apiUrl}/jobs/${jobId}`);
  }

  // GET /api/timetable/jobs/latest?academicTermId=  (Admin)
  // The last generation of the term. data is null when there is none.
  getLatestJob(academicTermId: number): Observable<ApiResponse<TimetableJob | null>> {
    return this.http.get<ApiResponse<TimetableJob | null>>(
      `${this.apiUrl}/jobs/latest`,
      { params: { academicTermId } }
    );
  }

  // GET /api/timetable/versions/{id}  (Admin)
  // One full draft, with the lessons of every section.
  getVersion(versionId: number): Observable<ApiResponse<TimetableVersion>> {
    return this.http.get<ApiResponse<TimetableVersion>>(`${this.apiUrl}/versions/${versionId}`);
  }
}
