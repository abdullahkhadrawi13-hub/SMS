const students = require('../data/students');
const users = require('../data/users');
const teachers = require('../data/teachers');
const teacherAssignments = require('../data/teacher-assignments');
const sections = require('../data/sections');
const schoolClasses = require('../data/school-classes');
const academicTerms = require('../data/academic-terms');
const academicYears = require('../data/academic-years');
const { getStudentTerm } = require('./student-grades.routes');

// GET /api/results/section?academicTermId=&classId=&sectionId=
// (SMS API Reference, section 10): the totals of one section in one term.
//
// Things to try:
// - Term 4 (closed) · Class 1 / A: every total and average.
// - The current term: the final exam is missing, so there are no averages.
//   Class 1 / B has no Computer teacher (the yellow note).
// - "teacher": their own subjects only, no averages.

// Delay (in milliseconds) added to every response.
const DELAY_MS = 0;

const READ_ROLES = [0, 1, 2];
const TEACHER_ROLE = 2;

const round2 = value => Math.round(value * 100) / 100;

const average = values => values.length > 0
  ? round2(values.reduce((sum, value) => sum + value, 0) / values.length)
  : null;

function send(res, statusCode, messageAr, messageEn, data = null) {
  res.writeHead(statusCode);
  res.end(JSON.stringify({ success: statusCode < 400, messageAr, messageEn, data }));
}

function getCurrentUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  return users.find(user => user.token === token) || null;
}


function handleSectionResults(req, res, url) {

  const user = getCurrentUser(req);

  if (!user) {
    send(res, 401, 'يجب تسجيل الدخول.', 'You must log in.');
    return;
  }

  if (!READ_ROLES.includes(user.role)) {
    send(res, 403, 'ليس لديك صلاحية لتنفيذ هذا الإجراء.', 'You do not have permission to do this.');
    return;
  }

  const classId = Number(url.searchParams.get('classId'));
  const sectionId = Number(url.searchParams.get('sectionId'));
  const termParam = url.searchParams.get('academicTermId');

  const term = termParam === null
    ? academicTerms.find(t => t.isCurrent)
    : academicTerms.find(t => t.academicTermId === Number(termParam));

  if (!term) {
    send(res, 400,
      termParam === null ? 'لا يوجد فصل أكاديمي حالي مهيأ.' : 'الفصل الأكاديمي غير موجود.',
      termParam === null ? 'No current academic term is configured.' : 'Academic term not found.');
    return;
  }

  const section = sections.find(s => s.sectionId === sectionId && s.classId === classId);

  if (!section) {
    send(res, 400, 'الشعبة غير موجودة أو لا تتبع الصف المحدد.', 'The section was not found or does not belong to the specified class.');
    return;
  }

  // A teacher: their own subjects in this section.
  const isTeacher = user.role === TEACHER_ROLE;
  const teacher = isTeacher ? teachers.find(t => t.userId === user.userId) : null;

  const ownSubjects = teacherAssignments
    .filter(a => a.isActive && teacher && a.teacherId === teacher.teacherId
      && a.academicTermId === term.academicTermId && a.sectionId === sectionId)
    .map(a => a.subjectId);

  if (isTeacher && ownSubjects.length === 0) {
    send(res, 403, 'لا يمكنك عرض نتائج شعبة لا تدرّسها في هذا الفصل.', 'You can only view the results of a section you teach in this term.');
    return;
  }

  const rows = students
    .filter(s => s.isActive && s.studentStatus !== 2 && s.sectionId === sectionId)
    .map(student => ({ student, term: getStudentTerm(student, term) }))
    .filter(row => row.term.studentStatus === 0);

  const subjects = (rows[0] ? rows[0].term.subjects : [])
    .filter(s => !isTeacher || ownSubjects.includes(s.subjectId));

  const name = (s, lang) => `${s[`firstName${lang}`]} ${s[`fatherName${lang}`]} ${s[`familyName${lang}`]}`;

  const list = rows
    .map(row => ({
      studentId: row.student.studentId,
      studentNumber: row.student.studentNumber,
      nameAr: name(row.student, 'Ar'),
      nameEn: name(row.student, 'En'),
      totals: subjects.map(({ subjectId }) => {
        const subject = row.term.subjects.find(s => s.subjectId === subjectId);
        return {
          subjectId,
          total: subject.total,
          isBelowPassing: subject.total === null ? null : subject.total < subject.passingMark
        };
      }),
      termAverage: isTeacher ? null : row.term.termAverage
    }))
    .sort((a, b) => a.nameAr.localeCompare(b.nameAr, 'ar'));

  const averages = list.map(s => s.termAverage).filter(value => value !== null);
  const schoolClass = schoolClasses.find(c => c.schoolClassId === classId);
  const year = academicYears.find(y => y.academicYearId === term.academicYearId);

  send(res, 200, 'تم جلب نتائج الشعبة بنجاح.', 'Section results retrieved successfully.', {
    academicTermId: term.academicTermId,
    termNameAr: term.nameAr,
    termNameEn: term.nameEn,
    yearName: year ? year.yearName : '',
    classId,
    classNameAr: schoolClass ? schoolClass.classNameAr : '',
    classNameEn: schoolClass ? schoolClass.classNameEn : '',
    sectionId,
    sectionAr: section.sectionAr,
    sectionEn: section.sectionEn,
    areGradesClosed: term.areGradesClosed === true,
    subjects: subjects.map((s, i) => ({
      subjectId: s.subjectId,
      nameAr: s.subjectAr,
      nameEn: s.subjectEn,
      passingMark: s.passingMark,
      hasTeacher: s.hasTeacher,
      average: average(list.map(row => row.totals[i].total).filter(value => value !== null))
    })),
    students: list,
    summary: {
      studentCount: list.length,
      completeCount: isTeacher ? null : averages.length,
      sectionAverage: isTeacher ? null : average(averages),
      belowPassingCount: isTeacher ? null : list.filter(s => s.totals.some(t => t.isBelowPassing)).length
    }
  });
}


function resultsRoutes(req, res) {

  const url = new URL(req.url, `http://${req.headers.host || 'localhost:3000'}`);

  if (req.method !== 'GET' || url.pathname.toLowerCase() !== '/api/results/section') {
    return false;
  }

  setTimeout(() => handleSectionResults(req, res, url), DELAY_MS);

  return true;
}

module.exports = resultsRoutes;
