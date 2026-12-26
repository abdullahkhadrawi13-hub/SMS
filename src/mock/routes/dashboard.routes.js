const students = require('../data/students');
const users = require('../data/users');
const schoolClasses = require('../data/school-classes');
const sections = require('../data/sections');
const academicTerms = require('../data/academic-terms');
const academicYears = require('../data/academic-years');
const { parents, parentStudents } = require('../data/parents');
const dashboardData = require('../data/dashboard');
const attendanceRecords = require('../data/attendance');
const teachers = require('../data/teachers');
const teacherAssignments = require('../data/teacher-assignments');
const subjectPlans = require('../data/subject-plans');
const schoolSettings = require('../data/school-settings');
const { getDayOff } = require('../data/special-days');
const studentGrades = require('../data/student-grades');
const { getAssignmentSheet, getStudentTerm } = require('./student-grades.routes');


// =====================================================
// Settings
// =====================================================

// Delay (in milliseconds) added to every response.
// 0 = no delay. Try 2000 to see the loading state.
const DELAY_MS = 0;

// true = answer as if no term is current (currentTerm: null,
// attendance: null, latestMarks: []), to see the "no current term" message.
const NO_CURRENT_TERM = false;

// Extra children shown on the "parent" account's home page, only to try
// the "الأبناء السابقون" button: student 7 is graduated (studentStatus 2).
// The real links stay in data/parents.js. [] = none.
const EXTRA_CHILDREN_OF_PARENT_1 = [7];

// The staff home pages: the date shown as "today". null = the real today.
// On a day off, write a school day ('2026-12-24') to see the sections map.
const STAFF_TODAY = null;

const SCHOOL_ROLES = [0, 1];   // Admin, AssistantPrincipal
const TEACHER_ROLE = 2;
const STUDENT_ROLE = 3;
const PARENT_ROLE = 4;

// The "student" account (userId 4) has no student row of its own:
// it is student 2, like in routes/student-grades.routes.js.
const MOCK_STUDENT_LINKS = { 4: 2 };


// =====================================================
// Helpers
// =====================================================

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode);
  res.end(JSON.stringify(body));
}

function sendError(res, statusCode, messageAr, messageEn) {
  sendJson(res, statusCode, { success: false, messageAr, messageEn, data: null });
}

function sendOk(res, messageAr, messageEn, data) {
  sendJson(res, 200, { success: true, messageAr, messageEn, data });
}

// The user is found by the token sent in the Authorization header.
function getCurrentUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  return users.find(user => user.token === token) || null;
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getCurrentTerm() {
  if (NO_CURRENT_TERM) {
    return null;
  }

  const term = academicTerms.find(t => t.isCurrent);

  if (!term) {
    return null;
  }

  const year = academicYears.find(y => y.academicYearId === term.academicYearId);

  return {
    academicTermId: term.academicTermId,
    termNameAr: term.nameAr,
    termNameEn: term.nameEn,
    yearName: year ? year.yearName : ''
  };
}


// The student's newest marks in a term, from the grade sheets, so a mark saved
// in a sheet shows here too.
const LATEST_MARKS_COUNT = 5;

function getLatestMarks(student, term) {

  return getStudentTerm(student, term).subjects
    .flatMap(subject => subject.components
      .flatMap(component => component.assessments)
      .filter(assessment => assessment.mark !== null)
      .map(assessment => {
        const grade = studentGrades.find(g => g.studentGradeId === assessment.studentGradeId);

        return {
          subjectAr: subject.subjectAr,
          subjectEn: subject.subjectEn,
          assessmentNameAr: assessment.nameAr,
          assessmentNameEn: assessment.nameEn,
          mark: assessment.mark,
          maxMark: assessment.maxMark,
          savedAt: grade.editedAt || grade.recordedAt,
          isEdited: assessment.isEdited
        };
      })
    )
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
    .slice(0, LATEST_MARKS_COUNT);
}


// One student's card (StudentDashboardCard).
// Name = first + father + family name, like the real API.
function buildCard(student) {

  const schoolClass = schoolClasses.find(c => c.schoolClassId === student.classId);
  const section = sections.find(s => s.sectionId === student.sectionId);
  const currentTerm = getCurrentTerm();

  // A graduated, inactive or transferred student has no records
  // in the current term.
  const isActive = student.studentStatus === 0;
  const data = (isActive && dashboardData[student.studentId]) || null;

  let attendance = null;
  let latestMarks = [];

  if (currentTerm) {

    // The student's records in the current term (data/attendance.js),
    // so the home page and «حضوري» agree. Without records: data/dashboard.js.
    const records = isActive
      ? attendanceRecords.filter(r =>
          r.studentId === student.studentId &&
          r.academicTermId === currentTerm.academicTermId)
      : [];

    const absences = records.filter(r => r.status === 1).map(r => r.date).sort();

    const present = records.length > 0
      ? records.length - absences.length
      : (data ? data.attendance.presentCount : 0);

    const absent = records.length > 0
      ? absences.length
      : (data ? data.attendance.absentCount : 0);

    const last = records.length > 0
      ? (absences[absences.length - 1] ?? null)
      : (data ? data.attendance.lastAbsenceDate : null);

    attendance = {
      presentCount: present,
      absentCount: absent,
      totalRecorded: present + absent,
      lastAbsenceDate: last === 'TODAY' ? today() : last
    };

    latestMarks = isActive
      ? getLatestMarks(student, academicTerms.find(t => t.isCurrent))
      : [];
  }

  return {
    studentId: student.studentId,
    studentNumber: student.studentNumber,
    studentNameAr: `${student.firstNameAr} ${student.fatherNameAr} ${student.familyNameAr}`,
    studentNameEn: `${student.firstNameEn} ${student.fatherNameEn} ${student.familyNameEn}`,
    classNameAr: schoolClass ? schoolClass.classNameAr : '',
    classNameEn: schoolClass ? schoolClass.classNameEn : '',
    sectionAr: section ? section.sectionAr : '',
    sectionEn: section ? section.sectionEn : '',
    studentStatus: student.studentStatus,
    currentTerm,
    attendance,
    latestMarks
  };
}


// =====================================================
// The staff home pages (Admin, AssistantPrincipal, Teacher)
// =====================================================

const isActiveStudent = student => student.studentStatus !== 2 && student.isActive;

const weightOf = plan => plan.components.reduce((sum, c) => sum + c.weight, 0);

function getTermCard() {

  const term = NO_CURRENT_TERM ? null : academicTerms.find(t => t.isCurrent);

  if (!term) {
    return null;
  }

  const year = academicYears.find(y => y.academicYearId === term.academicYearId);

  return {
    nameAr: term.nameAr,
    nameEn: term.nameEn,
    yearName: year ? year.yearName : '',
    startDate: term.startDate.slice(0, 10),
    endDate: term.endDate.slice(0, 10),
    areGradesClosed: term.areGradesClosed
  };
}

// The active classes with their active sections that have students,
// like GET /api/attendance/daily-summary. null: no term covers the day.
function buildToday() {

  const date = STAFF_TODAY || today();

  if (!academicTerms.some(t => t.startDate.slice(0, 10) <= date && date <= t.endDate.slice(0, 10))) {
    return null;
  }

  const classes = schoolClasses
    .filter(c => c.isActive)
    .sort((a, b) => a.level - b.level)
    .map(c => ({
      classId: c.schoolClassId,
      nameAr: c.classNameAr,
      nameEn: c.classNameEn,
      sections: sections
        .filter(s => s.classId === c.schoolClassId && s.isActive)
        .map(s => {
          const ids = students
            .filter(student => student.sectionId === s.sectionId && isActiveStudent(student))
            .map(student => student.studentId);

          const records = attendanceRecords.filter(r => r.date === date && ids.includes(r.studentId));

          return {
            sectionId: s.sectionId,
            nameAr: s.sectionAr,
            nameEn: s.sectionEn,
            state: records.length === 0
              ? 'notStarted'
              : records.length < ids.length ? 'partial' : 'complete',
            studentCount: ids.length,
            recordedCount: records.length,
            absentCount: records.filter(r => r.status === 1).length
          };
        })
        .filter(s => s.studentCount > 0)
    }))
    .filter(c => c.sections.length > 0);

  const all = classes.flatMap(c => c.sections);
  const count = state => all.filter(s => s.state === state).length;
  const recordedCount = all.reduce((sum, s) => sum + s.recordedCount, 0);
  const absentCount = all.reduce((sum, s) => sum + s.absentCount, 0);

  return {
    updatedAt: new Date().toISOString(),
    ...getDayOff(date),
    sectionsTotal: all.length,
    sectionsComplete: count('complete'),
    sectionsPartial: count('partial'),
    sectionsNotStarted: count('notStarted'),
    recordedCount,
    presentCount: recordedCount - absentCount,
    absentCount,
    classes
  };
}

function buildSchoolDashboard() {

  const todayCard = buildToday();
  const term = NO_CURRENT_TERM ? null : academicTerms.find(t => t.isCurrent);
  const officer = teachers.find(t => t.teacherId === schoolSettings.attendanceOfficerTeacherId);

  const activeClasses = schoolClasses.filter(c => c.isActive).sort((a, b) => a.level - b.level);
  const className = c => c ? { nameAr: c.classNameAr, nameEn: c.classNameEn } : null;

  // On a day off nobody has to record: the two lists are empty.
  const sectionsIn = state => !todayCard || todayCard.isDayOff
    ? []
    : todayCard.classes.flatMap(c => c.sections
        .filter(s => s.state === state)
        .map(s => ({
          classNameAr: c.nameAr,
          classNameEn: c.nameEn,
          sectionNameAr: s.nameAr,
          sectionNameEn: s.nameEn,
          ...(state === 'partial'
            ? { recordedCount: s.recordedCount, studentCount: s.studentCount }
            : {})
        })));

  return {
    today: todayCard,
    stats: {
      activeStudents: students.filter(s => s.studentStatus === 0).length,
      activeSections: sections.filter(s => s.isActive).length,
      activeTeachers: teachers.filter(t => t.isActive).length,
      linkedParents: parents.filter(p =>
        p.isActive && parentStudents.some(link => link.parentId === p.parentId)).length,
      activeClasses: activeClasses.length,
      firstClass: className(activeClasses[0]),
      lastClass: className(activeClasses[activeClasses.length - 1])
    },
    attention: {
      notStartedSections: sectionsIn('notStarted'),
      partialSections: sectionsIn('partial'),
      incompletePlansCount: term
        ? subjectPlans.filter(p => p.academicTermId === term.academicTermId && weightOf(p) !== 100).length
        : 0,
      attendanceOfficer: officer
        ? {
            nameAr: `${officer.firstNameAr} ${officer.fatherNameAr} ${officer.familyNameAr}`,
            nameEn: `${officer.firstNameEn} ${officer.fatherNameEn} ${officer.familyNameEn}`
          }
        : null
    },
    term: getTermCard()
  };
}

function buildTeacherDashboard(teacher) {

  const term = NO_CURRENT_TERM ? null : academicTerms.find(t => t.isCurrent);

  const assignments = term
    ? teacherAssignments.filter(a =>
        a.isActive && a.teacherId === teacher.teacherId && a.academicTermId === term.academicTermId)
    : [];

  return {
    rows: assignments.map(assignment => {
      const sheet = getAssignmentSheet(assignment);

      return {
        teacherAssignmentId: assignment.teacherAssignmentId,
        classNameAr: sheet.classNameAr,
        classNameEn: sheet.classNameEn,
        sectionNameAr: sheet.sectionAr,
        sectionNameEn: sheet.sectionEn,
        subjectNameAr: sheet.subjectAr,
        subjectNameEn: sheet.subjectEn,
        isPlanComplete: sheet.totalWeight === 100,
        studentCount: sheet.students.length,
        completeCount: sheet.students.filter(s => s.total !== null).length,
        assessmentCount: sheet.assessments.length
      };
    }),
    classCount: new Set(assignments.map(a => a.classId)).size,
    term: getTermCard(),
    today: teacher.teacherId === schoolSettings.attendanceOfficerTeacherId ? buildToday() : null
  };
}


// =====================================================
// Routes
//   GET /api/dashboard/school     (Admin, AssistantPrincipal)
//   GET /api/dashboard/teacher/me (Teacher)
//   GET /api/dashboard/student/me (Student)
//   GET /api/dashboard/parent/me  (Parent)
// =====================================================

function handleDashboard(req, res, pathname) {

  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    sendError(res, 401, 'يجب تسجيل الدخول.', 'You must log in.');
    return;
  }

  if (pathname === '/api/dashboard/school') {

    if (!SCHOOL_ROLES.includes(currentUser.role)) {
      sendError(res, 403, 'ليس لديك صلاحية لتنفيذ هذا الإجراء.', 'You do not have permission to do this.');
      return;
    }

    sendOk(res, 'تم جلب لوحة التحكم بنجاح.', 'Dashboard retrieved successfully.', buildSchoolDashboard());
    return;
  }

  if (pathname === '/api/dashboard/teacher/me') {

    const teacher = teachers.find(t => t.userId === currentUser.userId);

    if (currentUser.role !== TEACHER_ROLE || !teacher) {
      sendError(res, 403, 'ليس لديك صلاحية لتنفيذ هذا الإجراء.', 'You do not have permission to do this.');
      return;
    }

    sendOk(res, 'تم جلب لوحة التحكم بنجاح.', 'Dashboard retrieved successfully.', buildTeacherDashboard(teacher));
    return;
  }

  if (pathname === '/api/dashboard/student/me') {

    if (currentUser.role !== STUDENT_ROLE) {
      sendError(res, 403, 'ليس لديك صلاحية لتنفيذ هذا الإجراء.', 'You do not have permission to do this.');
      return;
    }

    const linkedId = MOCK_STUDENT_LINKS[currentUser.userId];
    const student = students.find(s =>
      linkedId !== undefined ? s.studentId === linkedId : s.userId === currentUser.userId
    );

    if (!student) {
      sendError(res, 404, 'الطالب غير موجود.', 'Student not found.');
      return;
    }

    sendOk(res, 'تم جلب لوحة الطالب بنجاح.', 'Student dashboard retrieved successfully.', buildCard(student));
    return;
  }

  if (pathname === '/api/dashboard/parent/me') {

    if (currentUser.role !== PARENT_ROLE) {
      sendError(res, 403, 'ليس لديك صلاحية لتنفيذ هذا الإجراء.', 'You do not have permission to do this.');
      return;
    }

    const parent = parents.find(p => p.userId === currentUser.userId);

    if (!parent) {
      sendError(res, 404, 'ولي الأمر غير موجود.', 'Parent not found.');
      return;
    }

    const ids = parentStudents
      .filter(link => link.parentId === parent.parentId)
      .map(link => link.studentId);

    if (parent.parentId === 1) {
      ids.push(...EXTRA_CHILDREN_OF_PARENT_1.filter(id => !ids.includes(id)));
    }

    // Active children first, then by studentId (like the real API).
    const children = students
      .filter(s => ids.includes(s.studentId))
      .sort((a, b) =>
        (a.studentStatus === 0 ? 0 : 1) - (b.studentStatus === 0 ? 0 : 1)
        || a.studentId - b.studentId
      )
      .map(buildCard);

    sendOk(res, 'تم جلب لوحة ولي الأمر بنجاح.', 'Parent dashboard retrieved successfully.', { children });
    return;
  }

  sendError(res, 404, 'غير موجود.', 'Not found.');
}


function dashboardRoutes(req, res) {

  const url = new URL(req.url, `http://${req.headers.host || 'localhost:3000'}`);
  const pathname = url.pathname.toLowerCase();

  if (!pathname.startsWith('/api/dashboard/')) {
    return false;
  }

  if (req.method !== 'GET') {
    sendError(res, 405, 'الطريقة غير مسموحة.', 'Method not allowed.');
    return true;
  }

  if (DELAY_MS > 0) {
    setTimeout(() => handleDashboard(req, res, pathname), DELAY_MS);
  } else {
    handleDashboard(req, res, pathname);
  }

  return true;
}

module.exports = dashboardRoutes;
