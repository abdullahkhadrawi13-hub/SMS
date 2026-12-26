// =====================================================
// Student and parent home pages (API Reference, section 15)
// =====================================================
//
// The attendance of the home page cards, used only when the student has no
// record in the current term (SEED_HISTORY = false in data/attendance.js).
// Otherwise it comes from those records. The newest marks come from the grade
// sheets (routes/dashboard.routes.js), so a mark saved in a sheet shows too.
// The student's name, class, section and status come from data/students.js,
// and the current term from data/academic-terms.js.
//
// By studentId. A student that is not here gets zeros.
//
// lastAbsenceDate 'TODAY' = today's date (to try "غياب اليوم").

module.exports = {

  // The "student" account (userId 4) is student 2; the "parent" account
  // (parent 1) has students 2 and 8.
  2: { attendance: { presentCount: 40, absentCount: 3, lastAbsenceDate: 'TODAY' } },

  8: { attendance: { presentCount: 43, absentCount: 0, lastAbsenceDate: null } }
};
