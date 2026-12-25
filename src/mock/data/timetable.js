// =====================================================
// Timetable inputs (kept in memory only)
// =====================================================
//
// What the Admin enters for each term (API Reference, section 16):
//   periods:   the period times of the school day
//   classDays: [ classId, dayOfWeek, lastPeriod ] (0 Sunday … 6 Saturday)
//   requirements: the weekly periods of a subject in a section
//
// Every change made through the mock API is lost when the mock server
// is restarted.
//
// Things to try:
// - Term 5 (current): the whole school, 6 classes and 14 sections, ready to
//   generate. Class 5 has a shorter Thursday. In class 1, Computer has no
//   teacher and no periods.
// - Term 4 (Second Term 2025/2026): Class 1 only, ready too. A small
//   timetable that is easy to read. Generate it, then change an input to
//   see "the inputs changed".
// - Term 3 (First Term 2025/2026): the timetable with problems. The
//   readiness check shows 8 kinds of errors and 2 kinds of warnings:
//     Class 1 / A: the Social Studies teacher is inactive.
//     Class 1 / B: 1 period missing, and Art has a teacher but no periods.
//     Class 1 / C: 1 period too many, and Art has periods but no teacher.
//     Class 2: Sunday ends at period 8 (there are 7), and it has lessons
//       on Friday, a day off.
//     Class 2 / A: more double lessons than the week can hold.
//     Teacher 1: 43 periods, and the week has 35.
//     Classes 3 to 6: no school days, so they are not in the timetable.
// - Term 6: nothing entered ("How is the timetable built?").
// - Terms 1 and 2 are inactive: the page is read-only for the Admin too.
// - Log in as "assistant": the page is read-only.

const sections = require('./sections');
const subjectPlans = require('./subject-plans');


const PERIODS = [
  ['08:00:00', '08:45:00'],
  ['08:45:00', '09:30:00'],
  ['09:30:00', '10:15:00'],
  // Break: 20 minutes
  ['10:35:00', '11:20:00'],
  ['11:20:00', '12:05:00'],
  ['12:05:00', '12:50:00'],
  ['12:50:00', '13:35:00']
];

const CURRENT_TERM = 5;
const TERM_4 = 4;
const TERM_3 = 3;

// Each term:
//   weeks:        classId → last period on Sunday … Thursday (… Friday)
//   requirements: classId → [ subjectId, weeklyPeriods, doubleLessons ],
//                 the same for every active section of the class
//   sections:     sectionId → the same rows, for a section that differs
// The subject plans of the class are in data/subject-plans.js.
const TERMS = {

  [CURRENT_TERM]: {
    weeks: {
      1: [5, 5, 5, 5, 5],
      2: [5, 5, 5, 5, 5],
      3: [6, 6, 6, 6, 6],
      4: [6, 6, 6, 6, 6],
      5: [7, 7, 7, 7, 6],
      6: [7, 7, 7, 7, 7]
    },
    requirements: {
      // 25 periods a week
      1: [[1, 7, 1], [2, 5, 0], [3, 5, 0], [4, 3, 0], [5, 3, 0], [6, 1, 0], [7, 1, 0]],
      2: [[1, 6, 1], [2, 5, 0], [3, 5, 1], [4, 3, 0], [5, 3, 0], [7, 1, 0], [9, 2, 0]],
      // 30 periods a week
      3: [[1, 7, 1], [2, 5, 0], [3, 6, 1], [4, 4, 0], [5, 3, 0], [6, 1, 0], [8, 2, 0], [9, 2, 0]],
      4: [[1, 7, 1], [2, 5, 0], [3, 6, 1], [4, 4, 0], [5, 3, 0], [6, 2, 0], [7, 1, 0], [9, 2, 0]],
      // 34 periods a week
      5: [[1, 7, 1], [2, 6, 0], [3, 6, 1], [4, 5, 1], [5, 3, 0], [6, 3, 0], [7, 1, 0], [8, 1, 0], [9, 2, 0]],
      // 35 periods a week
      6: [[1, 7, 1], [2, 6, 0], [3, 6, 1], [4, 5, 1], [5, 3, 0], [6, 3, 0], [7, 1, 0], [8, 2, 1], [9, 2, 0]]
    },
    sections: {}
  },

  [TERM_4]: {
    weeks: {
      1: [5, 5, 5, 5, 5]
    },
    requirements: {
      1: [[1, 10, 2], [3, 8, 1], [4, 7, 1]]
    },
    sections: {}
  },

  [TERM_3]: {
    weeks: {
      1: [5, 5, 5, 5, 5],
      2: [8, 5, 5, 5, 5, 4]
    },
    requirements: {
      1: [[1, 9, 1], [3, 6, 1], [4, 5, 0], [6, 4, 0], [7, 1, 0]],
      2: [[1, 8, 1], [2, 6, 0], [3, 6, 1], [4, 5, 0], [5, 3, 0]]
    },
    sections: {
      2: [[1, 9, 1], [3, 6, 1], [4, 5, 0], [6, 4, 0]],
      3: [[1, 9, 1], [3, 6, 1], [4, 5, 0], [6, 4, 0], [7, 2, 0]],
      4: [[1, 8, 4], [2, 6, 3], [3, 6, 3], [4, 5, 2], [5, 3, 0]]
    }
  }
};


function toInputs(termId) {

  const term = TERMS[termId];

  return {

    periods: PERIODS.map(([startTime, endTime], index) => ({
      periodNumber: index + 1,
      startTime,
      endTime
    })),

    classDays: Object.entries(term.weeks).flatMap(([classId, week]) =>
      week.map((lastPeriod, dayOfWeek) => ({
        classId: Number(classId),
        dayOfWeek,
        lastPeriod
      }))
    ),

    requirements: sections.filter(s => s.isActive).flatMap(({ sectionId, classId }) => {

      const rows = term.sections[sectionId] || term.requirements[classId] || [];

      return rows.map(([subjectId, weeklyPeriods, doubleLessons]) => {

        const plan = subjectPlans.find(p =>
          p.academicTermId === termId && p.classId === classId && p.subjectId === subjectId
        );

        return {
          subjectPlanId: plan.subjectPlanId,
          sectionId,
          weeklyPeriods,
          doubleLessons
        };
      });
    })
  };
}


const timetableInputs = {
  [CURRENT_TERM]: toInputs(CURRENT_TERM),
  [TERM_4]: toInputs(TERM_4),
  [TERM_3]: toInputs(TERM_3)
};

module.exports = timetableInputs;
