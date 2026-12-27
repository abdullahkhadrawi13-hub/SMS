import { StudentStatus } from './student';


// Where a student is in one term: the class, the section and the status
// (API Reference, section 4). One record per student per term.
export interface StudentAcademicRecord {
  studentAcademicRecordId: number;
  studentId: number;
  academicTermId: number;
  classId: number;
  sectionId: number;
  studentStatus: StudentStatus;
}


// POST /api/studentacademicrecords
// Registers a student who has no record in the term. One record per student
// per term (else 400). Graduated is refused, as in the PUT.
export interface CreateStudentAcademicRecordRequest {
  studentId: number;
  academicTermId: number;
  classId: number;
  sectionId: number;
  studentStatus: StudentStatus;
}


// PUT /api/studentacademicrecords/{recordId}
// The three are always required: to change the status only, send the
// record's own class and section. Graduated is refused (400): only the
// rollover graduates a student.
export interface UpdateStudentAcademicRecordRequest {
  classId: number;
  sectionId: number;
  studentStatus: StudentStatus;
}
