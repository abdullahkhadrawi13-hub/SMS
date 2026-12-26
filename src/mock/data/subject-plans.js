// =====================================================
// Subject Plans (kept in memory only)
// =====================================================
//
// One plan per (academic term, class, subject) — API Reference, section 9.
// The administration sets the components, their weights and the passing mark
// once, and every section of the class follows the plan.
//
// Every change made through the mock API (add, edit, lock, copy, delete)
// is lost when the mock server is restarted.
//
// Only the ids are kept here. The route adds the names (term, class,
// subject) and the computed fields (totalWeight, isComplete,
// assignmentCount) when it sends a plan, like SubjectPlanDto in the API.
//
// The mock has no assessments or grades. Instead:
//   - plan.hasGrades says "a mark exists in one of the sections"
//   - component.hasMarks says "this component has marks"
//     (so it cannot be deleted, and a fixed one keeps its max mark)
//
// Shape of one stored plan:
// {
//   subjectPlanId: 1,
//   academicTermId: 3,
//   classId: 1,
//   subjectId: 1,
//   passingMark: 50,
//   isLocked: true,
//   hasGrades: true,
//   components: [
//     { subjectPlanComponentId: 1, nameAr: 'كويزات', nameEn: 'Quizzes',
//       weight: 20, teacherAddsAssessments: true, maxMark: null, order: 1,
//       hasMarks: true }
//   ]
// }


// Term 5 is the current term (First Term 2026/2027, data/academic-terms.js),
// terms 3 and 4 are the two terms of the year before (2025/2026, closed).
// Term 6 (the next term) has no plans: try "Copy from an earlier term" into it.
const CURRENT_TERM = 5;
const TERM_4 = 4;
const TERM_3 = 3;


// Components: [ nameAr, nameEn, weight, teacherAddsAssessments, maxMark ]
const TEMPLATES = {

  // Quizzes 20 (open) + First exam 20 (out of 20) + Final exam 60 (out of 60)
  standard: [
    ['كويزات', 'Quizzes', 20, true, null],
    ['الامتحان الأول', 'First exam', 20, false, 20],
    ['الامتحان النهائي', 'Final exam', 60, false, 60]
  ],

  // Two open components + two exams
  math: [
    ['كويزات', 'Quizzes', 10, true, null],
    ['واجبات', 'Homework', 10, true, null],
    ['الامتحان الأول', 'First exam', 30, false, 30],
    ['الامتحان النهائي', 'Final exam', 50, false, 50]
  ],

  // Only 80 of 100: teachers cannot enter marks yet
  incomplete: [
    ['كويزات', 'Quizzes', 20, true, null],
    ['الامتحان النهائي', 'Final exam', 60, false, 60]
  ],

  // Recitation (open) + final
  recitation: [
    ['تسميع', 'Recitation', 40, true, null],
    ['الامتحان النهائي', 'Final exam', 60, false, 60]
  ]
};


// One row per plan:
// [ academicTermId, classId, subjectId, passingMark, hasGrades, template ]
// hasGrades: the sections have marks (routes/student-grades.routes.js adds
// them), and the first mark locks the plan. So hasGrades = isLocked here.
//
// Things to try (current term):
// - Class 1: Arabic is locked, with marks (unlock it, then try deleting a
//   component). Science is 80 of 100 (incomplete). Computer has no teacher.
//   Physical Education has no plan at all (dashed card + "Create plan").
// - Class 4: no marks yet, so its plans are open and can be changed.
// - Vocational Education is inactive, so it never shows.
// Last year (terms 3 and 4, closed): every class has its plans, so the results
// and the averages of the whole school show.
const rows = [

  // ===== Current term: Class 1 =====
  [CURRENT_TERM, 1, 1, 50, true, 'standard'],     // Arabic
  [CURRENT_TERM, 1, 2, 50, true, 'standard'],     // English
  [CURRENT_TERM, 1, 3, 50, true, 'math'],         // Mathematics
  [CURRENT_TERM, 1, 4, 50, false, 'incomplete'],  // Science
  [CURRENT_TERM, 1, 5, 50, true, 'recitation'],   // Islamic Education
  [CURRENT_TERM, 1, 6, 50, true, 'standard'],     // Social Studies
  [CURRENT_TERM, 1, 7, 60, true, 'standard'],     // Art
  [CURRENT_TERM, 1, 8, 50, false, 'standard'],    // Computer (no teacher)

  // ===== Current term: Class 2 =====
  [CURRENT_TERM, 2, 1, 50, true, 'standard'],
  [CURRENT_TERM, 2, 2, 50, true, 'standard'],
  [CURRENT_TERM, 2, 3, 50, true, 'math'],
  [CURRENT_TERM, 2, 4, 50, true, 'standard'],
  [CURRENT_TERM, 2, 5, 50, true, 'recitation'],
  [CURRENT_TERM, 2, 7, 50, true, 'standard'],
  [CURRENT_TERM, 2, 9, 50, true, 'standard'],     // Physical Education

  // ===== Current term: Class 3 =====
  [CURRENT_TERM, 3, 1, 50, true, 'standard'],
  [CURRENT_TERM, 3, 2, 50, true, 'standard'],
  [CURRENT_TERM, 3, 3, 55, true, 'math'],
  [CURRENT_TERM, 3, 4, 50, true, 'standard'],
  [CURRENT_TERM, 3, 5, 50, true, 'recitation'],
  [CURRENT_TERM, 3, 6, 50, true, 'standard'],
  [CURRENT_TERM, 3, 8, 50, true, 'standard'],
  [CURRENT_TERM, 3, 9, 50, true, 'standard'],

  // ===== Current term: Class 4 (no marks yet) =====
  [CURRENT_TERM, 4, 1, 50, false, 'standard'],
  [CURRENT_TERM, 4, 2, 50, false, 'standard'],
  [CURRENT_TERM, 4, 3, 50, false, 'math'],
  [CURRENT_TERM, 4, 4, 50, false, 'standard'],
  [CURRENT_TERM, 4, 5, 50, false, 'recitation'],
  [CURRENT_TERM, 4, 6, 50, false, 'standard'],
  [CURRENT_TERM, 4, 7, 50, false, 'standard'],
  [CURRENT_TERM, 4, 9, 50, false, 'standard'],

  // ===== Current term: Class 5 =====
  [CURRENT_TERM, 5, 1, 50, true, 'standard'],
  [CURRENT_TERM, 5, 2, 50, true, 'standard'],
  [CURRENT_TERM, 5, 3, 50, true, 'math'],
  [CURRENT_TERM, 5, 4, 50, true, 'standard'],
  [CURRENT_TERM, 5, 5, 50, true, 'recitation'],
  [CURRENT_TERM, 5, 6, 50, true, 'standard'],
  [CURRENT_TERM, 5, 7, 50, true, 'standard'],
  [CURRENT_TERM, 5, 8, 50, true, 'standard'],
  [CURRENT_TERM, 5, 9, 50, true, 'standard'],

  // ===== Current term: Class 6 =====
  [CURRENT_TERM, 6, 1, 50, true, 'standard'],
  [CURRENT_TERM, 6, 2, 50, true, 'standard'],
  [CURRENT_TERM, 6, 3, 50, true, 'math'],
  [CURRENT_TERM, 6, 4, 50, true, 'standard'],
  [CURRENT_TERM, 6, 5, 50, true, 'recitation'],
  [CURRENT_TERM, 6, 6, 50, true, 'standard'],
  [CURRENT_TERM, 6, 7, 50, true, 'standard'],
  [CURRENT_TERM, 6, 8, 50, true, 'standard'],
  [CURRENT_TERM, 6, 9, 50, true, 'standard'],

  // ===== Term 4: Class 1 =====
  [TERM_4, 1, 1, 50, true, 'standard'],
  [TERM_4, 1, 3, 50, true, 'math'],
  [TERM_4, 1, 4, 50, true, 'standard'],

  // ===== Term 3: Classes 1 and 2 =====
  [TERM_3, 1, 1, 50, true, 'standard'],
  [TERM_3, 1, 3, 50, true, 'math'],
  [TERM_3, 1, 4, 50, true, 'standard'],
  [TERM_3, 1, 6, 50, true, 'standard'],
  [TERM_3, 1, 7, 50, true, 'standard'],
  [TERM_3, 2, 1, 50, true, 'standard'],
  [TERM_3, 2, 2, 50, true, 'standard'],
  [TERM_3, 2, 3, 50, true, 'math'],
  [TERM_3, 2, 4, 50, true, 'standard'],
  [TERM_3, 2, 5, 50, true, 'recitation']
];

// The other classes of last year: the same plans as the current term, with
// marks (the same classes as ADD_FROM_CURRENT in data/teacher-assignments.js).
function addFromCurrent(termId, classIds) {
  rows.push(...rows
    .filter(([rowTermId, classId]) => rowTermId === CURRENT_TERM && classIds.includes(classId))
    .map(([, classId, subjectId, passingMark, , template]) =>
      [termId, classId, subjectId, passingMark, true, template])
  );
}

addFromCurrent(TERM_4, [2, 3, 4, 5, 6]);
addFromCurrent(TERM_3, [3, 4, 5, 6]);


let nextComponentId = 1;

const subjectPlans = rows.map((row, index) => {

  const [termId, classId, subjectId, passingMark, hasGrades, template] = row;

  return {
    subjectPlanId: index + 1,
    academicTermId: termId,
    classId,
    subjectId,
    passingMark,
    isLocked: hasGrades,
    hasGrades,
    components: TEMPLATES[template].map((c, i) => ({
      subjectPlanComponentId: nextComponentId++,
      nameAr: c[0],
      nameEn: c[1],
      weight: c[2],
      teacherAddsAssessments: c[3],
      maxMark: c[4],
      order: i + 1,
      // A plan with marks: every component has marks, but not the final
      // exam (the last one) in the current term.
      hasMarks: hasGrades &&
        (termId !== CURRENT_TERM || i < TEMPLATES[template].length - 1)
    }))
  };
});


module.exports = subjectPlans;
