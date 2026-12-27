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
// POST /api/studentacademicrecords
//   Body: { studentId, academicTermId, classId, sectionId, studentStatus }.
//   The mock registers in the current term only. A student who already has a
//   record in it: 400. The other rules are those of the PUT.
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
// 3. The students of LAST_TERMS have no record after that term until they
//    are registered (POST).
//
// Things to try (Students page → ⋮ → "Change student status"):
// - Any regular student: withdrawn, then regular again.
// - Student 3 is withdrawn and student 5 is transferred.
// - Close the current term's grades (Settings → academic years), then open
//   the dialog: it shows the reason instead of the options.
// - Student 11 was last registered in the year before: the dialog registers
//   them, with no class chosen.
// - Make term 6 the current term, then student 3 (last in term 5, the same
//   year): the class and the section are chosen.
// =====================================================

const ADMIN_ROLE = 0;
const GRADUATED_STATUS = 2;

// studentId → the last term the student was registered in.
const LAST_TERMS = new Map([[3, 5], [11, 4]]);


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
    academicTermId: Math.min(LAST_TERMS.get(student.studentId) ?? Infinity, term.academicTermId),
    classId: student.classId,
    sectionId: student.sectionId,
    studentStatus: student.studentStatus
  }];
}


// The rules shared by POST and PUT. false = the error is already sent.
function checkPlacement(res, { classId, sectionId, studentStatus }) {

  if (!classId || !sectionId || ![0, 1, 2, 3].includes(studentStatus)) {
    sendError(
      res,
      400,
      'فشل التحقق من صحة البيانات: الصف والشعبة ووضع الطالب مطلوبة.',
      'Validation failed: classId, sectionId and studentStatus are required.'
    );
    return false;
  }

  if (studentStatus === GRADUATED_STATUS) {
    sendError(
      res,
      400,
      'لا يمكن تخريج الطالب يدويًا. التخريج يتم من ترحيل الطلاب.',
      'A student cannot be graduated by hand. Graduation is done by the rollover.'
    );
    return false;
  }

  if (getCurrentTerm().areGradesClosed) {
    sendError(
      res,
      400,
      'علامات هذا الفصل مغلقة. لا يمكن تعديل العلامات والتقييمات وخطط المواد حتى يعيد المدير فتحها.',
      "This term's grades are closed. Grades, assessments and subject plans cannot change until an administrator reopens them."
    );
    return false;
  }

  if (!sections.some(s => s.sectionId === sectionId && s.classId === classId)) {
    sendError(
      res,
      400,
      'الشعبة غير موجودة أو لا تتبع الصف المحدد.',
      'The section was not found or does not belong to the specified class.'
    );
    return false;
  }

  return true;
}


async function createRecord(req, res) {

  const body = await readBody(req);
  const student = students.find(item => item.studentId === body.studentId);

  if (!student) {
    sendError(res, 400, 'الطالب غير موجود.', 'Student not found.');
    return;
  }

  const term = getCurrentTerm();

  if (!term || body.academicTermId !== term.academicTermId) {
    sendError(res, 400, 'الفصل الأكاديمي غير موجود.', 'Academic term not found.');
    return;
  }

  if (getRecords(student).some(record => record.academicTermId === term.academicTermId)) {
    sendError(
      res,
      400,
      'للطالب سجل أكاديمي في هذا الفصل.',
      'The student already has an academic record in this term.'
    );
    return;
  }

  if (!checkPlacement(res, body)) {
    return;
  }

  const { classId, sectionId, studentStatus } = body;

  LAST_TERMS.delete(student.studentId);
  Object.assign(student, { classId, sectionId, studentStatus });

  sendJson(res, 201, {
    success: true,
    messageAr: 'تم إنشاء السجل الأكاديمي بنجاح.',
    messageEn: 'Academic record created successfully.',
    data: getRecords(student)[0]
  });
}


async function updateRecord(req, res, recordId) {

  const student = students.find(item => toRecordId(item.studentId) === recordId);

  if (!student || getRecords(student).length === 0) {
    sendError(res, 404, 'السجل الأكاديمي غير موجود.', 'Academic record not found.');
    return;
  }

  const body = await readBody(req);

  if (!checkPlacement(res, body)) {
    return;
  }

  const { classId, sectionId, studentStatus } = body;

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

  if (req.method === 'POST' && /\/studentacademicrecords\/?$/i.test(pathname)) {
    createRecord(req, res).catch(() =>
      sendError(res, 400, 'بيانات الطلب غير صالحة', 'Invalid request body')
    );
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
