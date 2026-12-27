import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';

import { Observable } from 'rxjs';

import { ApiResponse } from '../models/api-response';
import {
  CreateStudentAcademicRecordRequest,
  StudentAcademicRecord,
  UpdateStudentAcademicRecordRequest
} from '../models/student-academic-record';
import { environment } from '../../../environments/environment';


// The student's record in every term (API Reference, section 4). Admin only.
@Injectable({
  providedIn: 'root'
})
export class StudentAcademicRecordsService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiUrl}/studentacademicrecords`;


  // GET /api/studentacademicrecords/student/{studentId}
  // Every record of the student, one per term.
  getByStudent(
    studentId: number
  ): Observable<ApiResponse<StudentAcademicRecord[]>> {

    return this.http.get<ApiResponse<StudentAcademicRecord[]>>(
      `${this.apiUrl}/student/${studentId}`
    );
  }


  // POST /api/studentacademicrecords
  // Registers the student in a term they have no record in.
  // 400 when the term's grades are closed.
  createRecord(
    request: CreateStudentAcademicRecordRequest
  ): Observable<ApiResponse<StudentAcademicRecord>> {

    return this.http.post<ApiResponse<StudentAcademicRecord>>(
      this.apiUrl,
      request
    );
  }


  // PUT /api/studentacademicrecords/{recordId}
  // On the current term's record, the status is also saved on the student
  // (the students list). 400 when the term's grades are closed.
  updateRecord(
    recordId: number,
    request: UpdateStudentAcademicRecordRequest
  ): Observable<ApiResponse<unknown>> {

    return this.http.put<ApiResponse<unknown>>(
      `${this.apiUrl}/${recordId}`,
      request
    );
  }
}
