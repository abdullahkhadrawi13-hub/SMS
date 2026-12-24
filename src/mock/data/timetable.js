// =====================================================
// Timetable inputs (kept in memory only)
// =====================================================
//
// What the Admin enters for each term (API Reference, section 16):
//   periods:   the period times of the school day
//   classDays: [ classId, dayOfWeek, lastPeriod ] (0 Sunday … 6 Saturday)
//
// Every change made through the mock API is lost when the mock server
// is restarted.
//
// Things to try:
// - Term 5 (current): filled. Class 5 has a shorter Thursday, and
//   class 6 has no days ("—" in every day).
// - Term 6: nothing entered ("How is the timetable built?").
// - Terms 1 and 2 are inactive: the page is read-only for the Admin too.
// - Log in as "assistant": the page is read-only.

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

const timetableInputs = {
  5: {
    periods: PERIODS.map(([startTime, endTime], index) => ({
      periodNumber: index + 1,
      startTime,
      endTime
    })),

    classDays: Object.entries(WEEKS).flatMap(([classId, week]) =>
      week.map((lastPeriod, dayOfWeek) => ({
        classId: Number(classId),
        dayOfWeek,
        lastPeriod
      }))
    )
  }
};

module.exports = timetableInputs;
