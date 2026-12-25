// =====================================================
// Student and parent home pages (API Reference, section 15)
// =====================================================
//
// The home page cards take their newest marks from here. They are the same
// marks as in the grade sheets at start (routes/student-grades.routes.js);
// a mark saved later in a sheet does not show here. The current-term attendance comes from the
// records in data/attendance.js when the student has some in the current
// term (students 2 and 8 do); the attendance here is used otherwise.
// The student's name, class, section and status come from data/students.js,
// and the current term from data/academic-terms.js (routes/dashboard.routes.js).
//
// By studentId. A student that is not here gets no attendance yet
// (zeros) and no marks.
//
// lastAbsenceDate 'TODAY' = today's date (to try "غياب اليوم").
// savedAt is UTC without "Z", like the real API.

module.exports = {

  // The "student" account (userId 4) is student 2; the "parent" account
  // (parent 1) has students 2 and 8.
  2: {
    attendance: { presentCount: 40, absentCount: 3, lastAbsenceDate: 'TODAY' },
    latestMarks: [
      { subjectId: 6, assessmentNameAr: 'الامتحان الأول', assessmentNameEn: 'First exam', mark: 15.5, maxMark: 20, savedAt: '2026-12-10T08:30:00', isEdited: false },
      { subjectId: 7, assessmentNameAr: 'الامتحان الأول', assessmentNameEn: 'First exam', mark: 13.5, maxMark: 20, savedAt: '2026-12-10T08:30:00', isEdited: false },
      { subjectId: 3, assessmentNameAr: 'واجب 2', assessmentNameEn: 'Homework 2', mark: 8, maxMark: 10, savedAt: '2026-12-10T08:30:00', isEdited: false },
      { subjectId: 5, assessmentNameAr: 'تسميع سورة الفاتحة', assessmentNameEn: 'Recitation: Al-Fatiha', mark: 9, maxMark: 10, savedAt: '2026-10-19T10:15:00', isEdited: true },
      { subjectId: 1, assessmentNameAr: 'الامتحان الأول', assessmentNameEn: 'First exam', mark: 16, maxMark: 20, savedAt: '2026-10-15T08:30:00', isEdited: false }
    ]
  },

  8: {
    attendance: { presentCount: 43, absentCount: 0, lastAbsenceDate: null },
    latestMarks: [
      { subjectId: 3, assessmentNameAr: 'الامتحان الأول', assessmentNameEn: 'First exam', mark: 29, maxMark: 30, savedAt: '2026-12-10T08:30:00', isEdited: false },
      { subjectId: 2, assessmentNameAr: 'الامتحان الأول', assessmentNameEn: 'First exam', mark: 17.5, maxMark: 20, savedAt: '2026-12-10T08:30:00', isEdited: false }
    ]
  }
};
