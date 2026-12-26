import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiResponse } from '../models/api-response';
import {
  CopyTimetableResponse,
  CreateTimetableJobRequest,
  CreateTimetableJobResponse,
  LockLessonsRequest,
  PublishedTimetable,
  SaveTimetableClassDaysRequest,
  SaveTimetablePeriodsRequest,
  SaveTimetableRequirementsRequest,
  SwapLessonsRequest,
  TimetableComparison,
  TimetableInputs,
  TimetableJob,
  TimetableReadiness,
  TimetableVersion,
  TimetableVersionItem,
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


  // ===== Publishing =====

  // GET /api/timetable/versions?academicTermId=  (Admin)
  // Every version of the term, newest first, without the lessons.
  getVersions(academicTermId: number): Observable<ApiResponse<TimetableVersionItem[]>> {
    return this.http.get<ApiResponse<TimetableVersionItem[]>>(
      `${this.apiUrl}/versions`,
      { params: { academicTermId } }
    );
  }

  // POST /api/timetable/versions/{id}/publish  (Admin)
  // 409: the draft changed after its rowVersion was read.
  publishVersion(versionId: number, rowVersion: string): Observable<ApiResponse<TimetableVersionItem>> {
    return this.http.post<ApiResponse<TimetableVersionItem>>(
      `${this.apiUrl}/versions/${versionId}/publish`,
      { rowVersion }
    );
  }


  // GET /api/timetable/versions/compare?ids=31,32  (Admin)
  // 2 or 3 drafts of one term, made from the same inputs.
  compareVersions(versionIds: number[]): Observable<ApiResponse<TimetableComparison[]>> {
    return this.http.get<ApiResponse<TimetableComparison[]>>(
      `${this.apiUrl}/versions/compare`,
      { params: { ids: versionIds.join(',') } }
    );
  }


  // ===== Editing a draft =====

  // POST /api/timetable/versions/{id}/clone  (Admin)
  // A published timetable is never edited: its copy is a new draft.
  copyVersion(versionId: number): Observable<ApiResponse<CopyTimetableResponse>> {
    return this.http.post<ApiResponse<CopyTimetableResponse>>(
      `${this.apiUrl}/versions/${versionId}/clone`,
      null
    );
  }

  // PUT /api/timetable/versions/{id}/swap  (Admin)
  // The answer has the new numbers and rowVersion, without the lessons.
  // 409: the draft changed after its rowVersion was read.
  swapLessons(versionId: number, body: SwapLessonsRequest): Observable<ApiResponse<TimetableVersionItem>> {
    return this.http.put<ApiResponse<TimetableVersionItem>>(
      `${this.apiUrl}/versions/${versionId}/swap`,
      body
    );
  }

  // PUT /api/timetable/versions/{id}/locks  (Admin)
  // Locks lessons in their place, or unlocks them. 409 like the swap.
  lockLessons(versionId: number, body: LockLessonsRequest): Observable<ApiResponse<TimetableVersionItem>> {
    return this.http.put<ApiResponse<TimetableVersionItem>>(
      `${this.apiUrl}/versions/${versionId}/locks`,
      body
    );
  }

  // DELETE /api/timetable/versions/{id}  (Admin, drafts only). data is null.
  deleteVersion(versionId: number): Observable<ApiResponse<null>> {
    return this.http.delete<ApiResponse<null>>(`${this.apiUrl}/versions/${versionId}`);
  }


  // ===== The published timetable of the current term =====

  // GET /api/timetable/published/by-section/{sectionId}  (Admin, AssistantPrincipal)
  getPublishedBySection(sectionId: number): Observable<ApiResponse<PublishedTimetable>> {
    return this.getPublished(`by-section/${sectionId}`);
  }

  // GET /api/timetable/published/by-teacher/{teacherId}  (Admin, AssistantPrincipal)
  getPublishedByTeacher(teacherId: number): Observable<ApiResponse<PublishedTimetable>> {
    return this.getPublished(`by-teacher/${teacherId}`);
  }

  // GET /api/timetable/published/teacher/me  (Teacher)
  getMyTeacherTimetable(): Observable<ApiResponse<PublishedTimetable>> {
    return this.getPublished('teacher/me');
  }

  // GET /api/timetable/published/student/me  (Student: their section's week)
  getMyStudentTimetable(): Observable<ApiResponse<PublishedTimetable>> {
    return this.getPublished('student/me');
  }

  // GET /api/timetable/published/by-student/{studentId}  (Parent: their children only)
  getPublishedByStudent(studentId: number): Observable<ApiResponse<PublishedTimetable>> {
    return this.getPublished(`by-student/${studentId}`);
  }

  private getPublished(view: string): Observable<ApiResponse<PublishedTimetable>> {
    return this.http.get<ApiResponse<PublishedTimetable>>(`${this.apiUrl}/published/${view}`);
  }
}
