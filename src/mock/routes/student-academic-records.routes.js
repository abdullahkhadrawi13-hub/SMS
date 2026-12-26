const users = require('../data/users');
const students = require('../data/students');
const sections = require('../data/sections');
const academicTerms = require('../data/academic-terms');


// =====================================================
// RULES (SMS API Reference - section 4)
// =====================================================
//
// GET /api/studentacademicrecords/student/{studentId}
//   Every record of the student. Unknown student: 404.
//
// PUT /api/studentacademicrecords/{recordId}
//   Body: { classId, sectionId, studentStatus }, all three required.
//   - studentStatus 2 (graduated): 400, only the rollover does it.
//   - the term's grades are closed: 400.
//   - on the current term, the student's own status changes too.
//
// Admin only.
//
// =====================================================
// ASSUMPTIONS
// =====================================================
//
// 1. The mock keeps only the current term's record, read from the student
//    itself, so its status is always the one in the students list.
// 2. A graduated student has no record in the current term.
//
// Things to try (Students page → ⋮ → "Change student status"):
// - Any regular student: withdrawn, then regular again.
// - Student 3 is withdrawn and student 5 is transferred.
// - Close the current term's grades (Settings → academic years), then open
//   the dialog: it shows the reason instead of the options.
// =====================================================

const ADMIN_ROLE = 0;
const GRADUATED_STATUS = 2;


function sendJson(res, statusCode, body) {
  res.writeHead(statusCode);
  res.end(JSON.stringify(body));
}

function sendError(res, statusCode, messageAr, messageEn) {
  sendJson(res, statusCode, { success: false, messageAr, messageEn, data: null });
}

function readBody(req) {
  return new Promise((resolve, reject) => {

    let body = '';

    req.on('data', chunk => { body += chunk; });
    req.on('error', reject);
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
  });
}

const getCurrentTerm = () => academicTerms.find(term => term.isCurrent);

// One record per student, so the student's id is the record's id too
// (+ 1000, so the two are not mixed up by mistake).
const toRecordId = studentId => studentId + 1000;

function getRecords(student) {

  const term = getCurrentTerm();

  if (!term || student.studentStatus === GRADUATED_STATUS) {
    return [];
  }

  return [{
    studentAcademicRecordId: toRecordId(student.studentId),
    studentId: student.studentId,
    academicTermId: term.academicTermId,
    classId: student.classId,
    sectionId: student.sectionId,
    studentStatus: student.studentStatus
  }];
}


async function updateRecord(req, res, recordId) {

  const student = students.find(item => toRecordId(item.studentId) === recordId);

  if (!student || getRecords(student).length === 0) {
    sendError(res, 404, 'السجل الأكاديمي غير موجود.', 'Academic record not found.');
    return;
  }

  const { classId, sectionId, studentStatus } = await readBody(req);

  if (!classId || !sectionId || ![0, 1, 2, 3].includes(studentStatus)) {
    sendError(
      res,
      400,
      'فشل التحقق من صحة البيانات: الصف والشعبة ووضع الطالب مطلوبة.',
      'Validation failed: classId, sectionId and studentStatus are required.'
    );
    return;
  }

  if (studentStatus === GRADUATED_STATUS) {
    sendError(
      res,
      400,
      'لا يمكن تخريج الطالب يدويًا. التخريج يتم من ترحيل الطلاب.',
      'A student cannot be graduated by hand. Graduation is done by the rollover.'
    );
    return;
  }

  if (getCurrentTerm().areGradesClosed) {
    sendError(
      res,
      400,
      'علامات هذا الفصل مغلقة. لا يمكن تعديل العلامات والتقييمات وخطط المواد حتى يعيد المدير فتحها.',
      "This term's grades are closed. Grades, assessments and subject plans cannot change until an administrator reopens them."
    );
    return;
  }

  if (!sections.some(s => s.sectionId === sectionId && s.classId === classId)) {
    sendError(
      res,
      400,
      'الشعبة غير موجودة أو لا تتبع الصف المحدد.',
      'The section was not found or does not belong to the specified class.'
    );
    return;
  }

  Object.assign(student, { classId, sectionId, studentStatus });

  sendJson(res, 200, {
    success: true,
    messageAr: 'تم تعديل السجل الأكاديمي بنجاح.',
    messageEn: 'Academic record updated successfully.',
    data: getRecords(student)[0]
  });
}


function studentAcademicRecordsRoutes(req, res) {

  const { pathname } = new URL(req.url, 'http://localhost');

  if (!/^\/api\/studentacademicrecords(\/|$)/i.test(pathname)) {
    return false;
  }

  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const user = users.find(item => item.token === token);

  if (!user) {
    sendError(res, 401, 'يجب تسجيل الدخول.', 'You must log in.');
    return true;
  }

  if (user.role !== ADMIN_ROLE) {
    sendError(res, 403, 'ليس لديك صلاحية للوصول.', 'You do not have permission to access this.');
    return true;
  }

  const byStudent = pathname.match(/\/student\/(\d+)$/i);

  if (req.method === 'GET' && byStudent) {

    const student = students.find(item => item.studentId === Number(byStudent[1]));

    if (!student) {
      sendError(res, 404, 'الطالب غير موجود.', 'Student not found.');
      return true;
    }

    sendJson(res, 200, {
      success: true,
      messageAr: 'تم جلب السجل الأكاديمي للطالب بنجاح.',
      messageEn: 'Student academic records retrieved successfully.',
      data: getRecords(student)
    });
    return true;
  }

  const byId = pathname.match(/\/(\d+)$/);

  if (req.method === 'PUT' && byId) {
    updateRecord(req, res, Number(byId[1])).catch(() =>
      sendError(res, 400, 'بيانات الطلب غير صالحة', 'Invalid request body')
    );
    return true;
  }

  return false;
}


module.exports = studentAcademicRecordsRoutes;
