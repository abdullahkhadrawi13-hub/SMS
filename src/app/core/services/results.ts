import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiResponse } from '../models/api-response';
import { SectionResults, SectionResultsQuery } from '../models/results';
import { environment } from '../../../environments/environment';


// Results API (SMS API Reference, section 10). Read only.
@Injectable({
  providedIn: 'root',
})
export class ResultsService {

  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiUrl}/results`;


  // GET /api/results/section?academicTermId=&classId=&sectionId=
  // Admin, AssistantPrincipal: any section, any term.
  // Teacher: a section they teach, their own subjects only (403 otherwise).
  getSection(query: SectionResultsQuery): Observable<ApiResponse<SectionResults>> {

    let params = new HttpParams()
      .set('classId', query.classId)
      .set('sectionId', query.sectionId);

    if (query.academicTermId !== undefined) {
      params = params.set('academicTermId', query.academicTermId);
    }

    return this.http.get<ApiResponse<SectionResults>>(
      `${this.apiUrl}/section`,
      { params }
    );
  }
}
