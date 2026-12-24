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
// - Term 5 (current): filled. Class 5 has a shorter Thursday, and
//   class 6 has no days ("—" in every day).
// - Subject periods: Class 1 has section A full, B missing 1 and C empty.
//   Class 2 is full. Class 3 has only section A. Class 4 has days but no
//   subject plans (data/subject-plans.js), and class 6 has neither.
// - Generating: term 5 has problems to fix. Term 4 (Second Term 2025/2026)
//   is ready: generate it, then change an input to see "the inputs changed".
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

// classId → last period on Sunday … Thursday.
const WEEKS = {
  1: [5, 5, 5, 5, 5],
  2: [5, 5, 5, 5, 5],
  3: [6, 6, 6, 6, 6],
  4: [6, 6, 6, 6, 6],
  5: [7, 7, 7, 7, 6]
};

// sectionId → [ subjectId, weeklyPeriods, doubleLessons ]
// The subject plans of the class are in data/subject-plans.js.
const REQUIREMENTS = {

  // Class 1: 25 periods a week
  1: [[1, 6, 1], [2, 5, 0], [3, 5, 0], [4, 3, 0], [5, 3, 0], [6, 1, 0], [7, 1, 0], [8, 1, 0]],
  2: [[1, 6, 1], [2, 5, 0], [3, 4, 0], [4, 3, 0], [5, 3, 0], [6, 1, 0], [7, 1, 0], [8, 1, 0]],

  // Class 2: 25 periods a week
  4: [[1, 6, 1], [2, 5, 0], [3, 5, 1], [4, 5, 0], [5, 4, 0]],
  5: [[1, 6, 1], [2, 5, 0], [3, 5, 1], [4, 5, 0], [5, 4, 0]],

  // Class 3: 30 periods a week
  7: [[1, 8, 2], [2, 7, 0], [3, 8, 1], [8, 4, 1], [9, 3, 0]]
};

const CURRENT_TERM = 5;
const PREVIOUS_TERM = 4;

// Term 4: Class 1 only, 25 periods a week, 3 subjects. Everything is ready.
const PREVIOUS_WEEKS = {
  1: [5, 5, 5, 5, 5]
};

const PREVIOUS_REQUIREMENTS = {
  1: [[1, 10, 2], [3, 8, 1], [4, 7, 1]],
  2: [[1, 10, 2], [3, 8, 1], [4, 7, 1]],
  3: [[1, 10, 2], [3, 8, 1], [4, 7, 1]]
};


function toInputs(termId, weeks, requirements) {
  return {

    periods: PERIODS.map(([startTime, endTime], index) => ({
      periodNumber: index + 1,
      startTime,
      endTime
    })),

    classDays: Object.entries(weeks).flatMap(([classId, week]) =>
      week.map((lastPeriod, dayOfWeek) => ({
        classId: Number(classId),
        dayOfWeek,
        lastPeriod
      }))
    ),

    requirements: Object.entries(requirements).flatMap(([id, rows]) => {

      const sectionId = Number(id);
      const { classId } = sections.find(s => s.sectionId === sectionId);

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
  [CURRENT_TERM]: toInputs(CURRENT_TERM, WEEKS, REQUIREMENTS),
  [PREVIOUS_TERM]: toInputs(PREVIOUS_TERM, PREVIOUS_WEEKS, PREVIOUS_REQUIREMENTS)
};

module.exports = timetableInputs;
