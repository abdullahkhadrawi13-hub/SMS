// =====================================================
// Teacher Assignments (kept in memory only)
// =====================================================
//
// An assignment = a subject taught in one section of a class,
// in one academic term, by one teacher (API Reference, section 8).
// In the Subjects page each assignment is "a subject of the section".
//
// Every change made through the mock API (add, edit,
// activate / deactivate) is lost when the mock server
// is restarted.
//
// Only the ids are kept here. The route adds the names
// (term, class, section, subject, teacher number, teacher name
// and teacher status) and the subjectPlanId (the plan with the same
// term, class and subject, data/subject-plans.js) when it
// sends an assignment, like TeacherAssignmentDto in the API.
//
// The passing mark and the lock are not on the assignment any more:
// they live on the subject plan (API Reference, section 9, 2026-10-16).
//
// Shape of one stored assignment:
// {
//   teacherAssignmentId: 1,
//   teacherId: 19,
//   academicTermId: 3,
//   classId: 1,
//   sectionId: 1,
//   subjectId: 1,
//   isActive: true
// }

const sections = require('./sections');
const teachers = require('./teachers');


// teacherId of a teacher who can log in (see data/teachers.js and data/users.js),
// so you can log in as "teacher", "teacher2" or "officer" and see "My classes".
function loginTeacherId(loginId) {
  const teacher = teachers.find(t => t.loginId === loginId);
  return teacher ? teacher.teacherId : 1;
}

const TEACHER = loginTeacherId('teacher');     // 19
const OFFICER = loginTeacherId('officer');     // 20
const TEACHER2 = loginTeacherId('teacher2');   // 21

// Term 5 is the current term (First Term 2026/2027, data/academic-terms.js),
// terms 3 and 4 are the two terms of the year before (2025/2026).
const CURRENT_TERM = 5;
const TERM_4 = 4;
const TERM_3 = 3;


// The teachers of each term: subjectId → { sectionId: teacherId }.
// Every (term, class, subject) here has a plan in data/subject-plans.js.
//
// Things to try:
// - Term 5: every section has a teacher for every subject of its timetable
//   (data/timetable.js), and no teacher has more than 30 periods a week.
// - Class 1 / Section A: Computer is an inactive assignment (INACTIVE).
//   Sections B and C have no Computer teacher at all.
// - To see a section with no subjects ("Add the first subject"), add a new
//   section from the Classes page.
// - Term 3: Social Studies in Class 1 / A has teacher 4, whose account is
//   inactive (the warning in the table and the edit dialog), and Art in
//   Class 1 / C has no teacher.
// - Terms 3 and 4: classes 3 to 6 (and class 2 in term 4) have the same
//   subjects and teachers as term 5, so the whole school has the results of
//   last year (see ADD_FROM_CURRENT).
// - Log in as "teacher": Arabic in 3 sections + Islamic Education.
// - Log in as "teacher2": Islamic Education in 6 sections.
// - Log in as "officer": Social Studies, and the attendance.
const TEACHERS = {

  [CURRENT_TERM]: {
    // Arabic
    1: {
      1: TEACHER, 2: TEACHER, 3: 1, 4: TEACHER, 5: 1, 7: 9, 8: 9, 9: 9,
      10: 1, 11: 1, 13: 6, 14: 6, 15: 6, 16: 6
    },
    // English
    2: {
      1: 2, 2: 2, 3: 2, 4: 10, 5: 10, 7: 10, 8: 10, 9: 10,
      10: 2, 11: 2, 13: 7, 14: 7, 15: 7, 16: 7
    },
    // Mathematics
    3: {
      1: 5, 2: 5, 3: 5, 4: 11, 5: 11, 7: 11, 8: 11, 9: 11,
      10: 5, 11: 5, 13: 17, 14: 17, 15: 17, 16: 17
    },
    // Science
    4: {
      1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 7: 3, 8: 3, 9: 3,
      10: 12, 11: 12, 13: 12, 14: 12, 15: 12, 16: 12
    },
    // Islamic Education
    5: {
      1: TEACHER, 2: 18, 3: 18, 4: TEACHER2, 5: TEACHER2, 7: TEACHER2, 8: TEACHER2, 9: TEACHER2,
      10: 18, 11: 18, 13: 18, 14: 18, 15: 18, 16: TEACHER2
    },
    // Social Studies
    6: {
      1: OFFICER, 2: OFFICER, 3: OFFICER, 7: OFFICER, 8: OFFICER, 9: OFFICER,
      10: OFFICER, 11: OFFICER, 13: OFFICER, 14: OFFICER, 15: OFFICER, 16: OFFICER
    },
    // Art
    7: { 1: 16, 2: 16, 3: 16, 4: 16, 5: 16, 10: 16, 11: 16, 13: 16, 14: 16, 15: 16, 16: 16 },
    // Computer
    8: { 1: 14, 7: 14, 8: 14, 9: 14, 13: 14, 14: 14, 15: 14, 16: 14 },
    // Physical Education
    9: { 4: 15, 5: 15, 7: 15, 8: 15, 9: 15, 10: 15, 11: 15, 13: 15, 14: 15, 15: 15, 16: 15 }
  },

  // Class 1 (classes 2 to 6: ADD_FROM_CURRENT). Everything is ready for a
  // small, fast timetable of class 1.
  [TERM_4]: {
    1: { 1: 1, 2: 1, 3: 9 },
    3: { 1: 5, 2: 5, 3: 5 },
    4: { 1: 3, 2: 3, 3: 12 }
  },

  // The timetable with problems (data/timetable.js).
  [TERM_3]: {
    1: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 },  // too many periods for teacher 1
    2: { 4: 10, 5: 10 },
    3: { 1: 5, 2: 5, 3: 5, 4: 11, 5: 11 },
    4: { 1: 3, 2: 3, 3: 3, 4: 12, 5: 12 },
    5: { 4: TEACHER2, 5: TEACHER2 },
    6: { 1: 4, 2: OFFICER, 3: OFFICER },  // teacher 4 is inactive
    7: { 1: 16, 2: 16 }                   // section 3 has no teacher
  }
};

// The classes of last year that have the same subjects and teachers as the
// current term: termId → classIds. They have no school days in
// data/timetable.js, so the timetables of terms 3 and 4 stay as they are.
const ADD_FROM_CURRENT = {
  [TERM_4]: [2, 3, 4, 5, 6],
  [TERM_3]: [3, 4, 5, 6]
};

for (const [termId, classIds] of Object.entries(ADD_FROM_CURRENT)) {

  for (const { sectionId } of sections.filter(s => classIds.includes(s.classId))) {

    for (const [subjectId, bySection] of Object.entries(TEACHERS[CURRENT_TERM])) {

      if (bySection[sectionId]) {
        TEACHERS[termId][subjectId] = {
          ...TEACHERS[termId][subjectId],
          [sectionId]: bySection[sectionId]
        };
      }
    }
  }
}

// Assignments that are not active: "termId-sectionId-subjectId".
const INACTIVE = [`${CURRENT_TERM}-1-8`];


const teacherAssignments = [];

for (const [termId, bySubject] of Object.entries(TEACHERS)) {

  // Section by section, like the Subjects page.
  for (const { sectionId, classId } of sections) {

    for (const [subjectId, bySection] of Object.entries(bySubject)) {

      if (!bySection[sectionId]) {
        continue;
      }

      teacherAssignments.push({
        teacherAssignmentId: teacherAssignments.length + 1,
        teacherId: bySection[sectionId],
        academicTermId: Number(termId),
        classId,
        sectionId,
        subjectId: Number(subjectId),
        isActive: !INACTIVE.includes(`${termId}-${sectionId}-${subjectId}`)
      });
    }
  }
}

module.exports = teacherAssignments;
