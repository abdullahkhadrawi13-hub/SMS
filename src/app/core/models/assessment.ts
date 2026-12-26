// Assessments (SMS API Reference, section 9).
//
// Every assessment belongs to one teacher assignment (a subject in one section)
// and to one component of the subject plan. The weight lives on the component,
// not on the assessment.
//
// Two kinds:
//   - fixed (isFixed = true): created by the system from a fixed component
//     of the plan (e.g. the final exam). The teacher cannot edit or delete it.
//   - teacher-added (isFixed = false): added by the teacher under an open
//     component (e.g. quizzes), each out of a max mark they choose.


// One assessment (AssessmentDto). Every assessment endpoint returns this shape.
export interface Assessment {
  assessmentId: number;

  teacherAssignmentId: number;

  teacherId: number;
  teacherNumber: string;

  academicTermId: number;
  academicTermNameAr: string;
  academicTermNameEn: string;

  subjectAr: string;
  subjectEn: string;

  classNameAr: string;
  classNameEn: string;

  sectionAr: string;
  sectionEn: string;

  // The plan component this assessment belongs to.
  subjectPlanComponentId: number;
  componentNameAr: string;
  componentNameEn: string;

  // true = created by the system from a fixed component (read-only for the teacher).
  isFixed: boolean;

  nameAr: string;
  nameEn: string;

  // Above 0, up to 999.99. Cannot change once the assessment has marks.
  maxMark: number;

  order: number;

  // true = at least one student has a mark (PR #56): the max mark cannot
  // change and the assessment cannot be deleted.
  hasGrades: boolean;
}


// Body of POST /api/assessments.
// Only under an open component of the assignment's subject plan.
// order is optional (PR #42): left out, the backend puts the new assessment
// after the last one of its component. The frontend leaves it out, so two
// teachers adding at the same moment never ask for the same order.
export interface CreateAssessmentRequest {
  teacherAssignmentId: number;
  subjectPlanComponentId: number;
  nameAr: string;
  nameEn: string;
  maxMark: number;
  order?: number;
}


// Body of PUT /api/assessments/{assessmentId}.
// Teacher-added assessments only. The component never changes.
// order is optional (PR #42): left out, the assessment keeps its place.
export interface UpdateAssessmentRequest {
  nameAr: string;
  nameEn: string;
  maxMark: number;
  order?: number;
}
