const http = require('http');

// A login for every student, teacher and parent (password 123).
require('./data/login-accounts');

const authRoutes = require('./routes/auth.routes');
const usersRoutes = require('./routes/users.routes');
const studentsRoutes = require('./routes/students.routes');
const studentAcademicRecordsRoutes = require('./routes/student-academic-records.routes');
const teachersRoutes = require('./routes/teachers.routes');
const parentsRoutes = require('./routes/parents.routes');
const sectionsRoutes = require('./routes/sections.routes');
const schoolClassesRoutes = require('./routes/school-classes.routes');

const academicYearsRoutes = require('./routes/academic-years.routes');
const academicTermsRoutes = require('./routes/academic-terms.routes');

const attendanceRoutes = require('./routes/attendance.routes');
const schoolSettingsRoutes = require('./routes/school-settings.routes');

const specialDaysRoutes = require('./routes/special-days.routes');

const subjectsRoutes = require('./routes/subjects.routes');
const teacherAssignmentsRoutes = require('./routes/teacher-assignments.routes');
const subjectPlansRoutes = require('./routes/subject-plans.routes');
const assessmentsRoutes = require('./routes/assessments.routes');
const studentGradesRoutes = require('./routes/student-grades.routes');

const resultsRoutes = require('./routes/results.routes');

const rolloverRoutes = require('./routes/rollover.routes');

const timetableRoutes = require('./routes/timetable.routes');

const dashboardRoutes = require('./routes/dashboard.routes');

const PORT =3000;

const server = http.createServer((req, res) => {

  // =========================
  // Common Headers
  // =========================

  res.setHeader(
    'Content-Type',
    'application/json'
  );

  res.setHeader(
    'Access-Control-Allow-Origin',
    '*'
  );

  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization'
  );

  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET, POST, PUT, PATCH, DELETE, OPTIONS'
  );


  // =========================
  // CORS Preflight
  // =========================

  if (req.method === 'OPTIONS') {

    res.writeHead(204);

    res.end();

    return;
  }


  // =========================
  // Auth API
  // =========================

  if (authRoutes(req, res)) {
    return;
  }


  // =========================
  // Users API (accounts, reset password)
  // =========================

  if (usersRoutes(req, res)) {
    return;
  }


  // =========================
  // Students API
  // =========================

  if (studentsRoutes(req, res)) {
    return;
  }


  // =========================
  // Student Academic Records API (the student's status)
  // =========================

  if (studentAcademicRecordsRoutes(req, res)) {
    return;
  }


  // =========================
  // Teachers API
  // =========================

  if (teachersRoutes(req, res)) {
    return;
  }


  // =========================
  // Parents API
  // =========================

  if (parentsRoutes(req, res)) {
    return;
  }



// =========================
// Academic Years API
// =========================

if (academicYearsRoutes(req, res)) {
  return;
}


// =========================
// Academic Terms API
// =========================

if (academicTermsRoutes(req, res)) {
  return;
}




  // =========================
  // Sections API
  // =========================

  if (sectionsRoutes(req, res)) {
    return;
  }



    // =========================
  // School Classes API
  // =========================

  if (schoolClassesRoutes(req, res)) {
    return;
  }


  // =========================
  // Attendance API
  // =========================

  if (attendanceRoutes(req, res)) {
    return;
  }


  // =========================
  // School Settings API
  // =========================

  if (schoolSettingsRoutes(req, res)) {
    return;
  }


  // =========================
  // Special Days API
  // =========================

  if (specialDaysRoutes(req, res)) {
    return;
  }


  // =========================
  // Subjects API
  // =========================

  if (subjectsRoutes(req, res)) {
    return;
  }


  // =========================
  // Teacher Assignments API
  // =========================

  if (teacherAssignmentsRoutes(req, res)) {
    return;
  }


  // =========================
  // Subject Plans API
  // =========================

  if (subjectPlansRoutes(req, res)) {
    return;
  }


  // =========================
  // Assessments API
  // =========================

  if (assessmentsRoutes(req, res)) {
    return;
  }


  // =========================
  // Student Grades API
  // =========================

  if (studentGradesRoutes(req, res)) {
    return;
  }


  // =========================
  // Results API
  // =========================

  if (resultsRoutes(req, res)) {
    return;
  }


  // =========================
  // Rollover API
  // =========================

  if (rolloverRoutes(req, res)) {
    return;
  }


  // =========================
  // Timetable API
  // =========================

  if (timetableRoutes(req, res)) {
    return;
  }


  // =========================
  // Dashboard API (the home pages of every role)
  // =========================

  if (dashboardRoutes(req, res)) {
    return;
  }


  


  // =========================
  // Endpoint Not Found
  // =========================

  res.writeHead(404);

  res.end(
    JSON.stringify({
      success: false,
      message: 'Endpoint not found',
      data: null
    })
  );

});


server.listen(PORT, () => {

  console.log(
    `Mock API running on http://localhost:${PORT}`
  );

});