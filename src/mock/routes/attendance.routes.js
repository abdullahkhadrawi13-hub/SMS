const attendanceRecords = require('../data/attendance');
const students = require('../data/students');
const sections = require('../data/sections');
const schoolClasses = require('../data/school-classes');
const academicTerms = require('../data/academic-terms');
const users = require('../data/users');
const teachers = require('../data/teachers');
const schoolSettings = require('../data/school-settings');
const { parents, parentStudents } = require('../data/parents');
const academicYears = require('../data/academic-years');
const { getDayOff } = require('../data/special-days');


// =====================================================
// Settings
// =====================================================

// Delay (in milliseconds) added to every attendance response.
// 0 = no delay. Try 500 or 2000 to see the loading states.
const DELAY_MS = 0;

// Staff roles: 0 = Admin, 1 = Assistant Principal, 2 = Teacher.
// Student (3) and Parent (4) only reach the student endpoints
// (PR #48): me, summary/me (Student), and by-student / summary/by-student
// for their own children (Parent). Anything else: 403.
const STAFF_ROLES = [0, 1, 2];
const STUDENT_ROLE = 3;
const PARENT_ROLE = 4;

// The "student" account (userId 4) has no student row of its own:
// it is student 2, like in routes/dashboard.routes.js.
const MOCK_STUDENT_LINKS = { 4: 2 };

// Like routes/dashboard.routes.js: the "parent" account also sees
// student 7 (graduated), only to try the "not active" message.
const EXTRA_CHILDREN_OF_PARENT_1 = [7];

// Admin and Assistant Principal: any past day or today,
// plus by-student and by-date.
const FULL_ACCESS_ROLES = [0, 1];

// The school's attendance officer is kept in data/school-settings.js
// (a teacherId, like SchoolSettings in the real backend) and is changed by
// PUT /api/schoolsettings/attendance-officer/{teacherId}.
// When the mock starts, it is the user "officer".
// See isAttendanceOfficer() below.

const STATUS_PRESENT = 0;
const STATUS_ABSENT = 1;


// =====================================================
// RULES (SMS API Reference - section 11)
// =====================================================
//
// 1. my-access (roles 0, 1, 2):
//      Admin / Assistant Principal -> canRecord: true,  todayOnly: false
//      The attendance officer      -> canRecord: true,  todayOnly: true
//      Any other teacher           -> canRecord: false, todayOnly: false
// 2. sheet / POST / PUT: Admin, Assistant Principal, the attendance officer.
//    A teacher who is not the officer gets 403 (backend #43, before: 400),
//    checked BEFORE the date: a future date from them is 403 too.
//    The officer gets 400 for any day other than today.
// 3. by-student / by-date: Admin and Assistant Principal only.
//    A teacher (the officer included) gets 403.
//    by-student and summary/by-student: also a Parent, for their own
//    children (403 for any other student, existing or not).
//    me and summary/me: the Student.
//    daily-summary: Admin and Assistant Principal only
//    (a teacher gets 403, the attendance officer included).
// 4. A future date is rejected with 400, for everyone.
// 5. A date that no academic term covers is rejected with 400.
// 6. Recording a student twice on the same day is rejected with 400,
//    and so is the same studentId twice in one request.
//    All or nothing: the whole batch fails.
// 7. daily-summary: the date is optional (without it, today is used).
// 8. recordedAt / editedAt are UTC without a trailing "Z".
// 9. absentees: Admin and Assistant Principal any day up to today,
//    the attendance officer today only (another day: 400).
//    A teacher who is not the officer gets 403 (backend #43, before: 400).
//    The date is optional (without it, today is used).
// 10. A day off (a weekly day off or a holiday, PR #58): POST is 400 for
//    everyone, PUT still works. sheet, daily-summary and absentees say so
//    with isDayOff, dayOffNameAr and dayOffNameEn.
//
// ASSUMPTIONS (not taken from the real backend):
// - The sheet shows the ACTIVE students of the section (the real backend
//   reads them from StudentAcademicRecord in the term that covers the date).
// - The daily summary shows only ACTIVE sections of ACTIVE classes
//   that have at least one active student.


// =====================================================
// Helpers
// =====================================================

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode);
  res.end(JSON.stringify(body));
}


// 401 / 403 have no body in the real backend.
function sendEmpty(res, statusCode) {
  res.writeHead(statusCode);
  res.end();
}


function sendError(res, statusCode, messageAr, messageEn) {
  sendJson(res, statusCode, {
    success: false,
    messageAr,
    messageEn,
    data: null
  });
}


function getRequestBody(req) {
  return new Promise((resolve, reject) => {

    let body = '';

    req.on('data', chunk => {
      body += chunk;
    });

    req.on('end', () => {

      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }

    });

    req.on('error', reject);
  });
}


// The user is found by the token sent in the Authorization header.
// (Tokens are in data/users.js, for example: mock-admin-token)
function getCurrentUser(req) {

  const header = req.headers.authorization || '';

  const token = header.startsWith('Bearer ')
    ? header.slice('Bearer '.length)
    : '';

  return users.find(user => user.token === token) || null;
}


// Today as YYYY-MM-DD using the LOCAL date (same as the frontend).
function getToday() {

  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}


// True only for a real date written as YYYY-MM-DD.
function isValidDate(value) {

  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);

  const date = new Date(year, month - 1, day);

  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}


function isValidStatus(status) {
  return (
    status === STATUS_PRESENT ||
    status === STATUS_ABSENT
  );
}


// The academic term that contains the date (or undefined).
function getTermByDate(date) {
  return academicTerms.find(
    term =>
      term.startDate.slice(0, 10) <= date &&
      date <= term.endDate.slice(0, 10)
  );
}


// Checks the date. Sends the error and returns null when it is not valid.
// Returns the academic term when the date is valid.
function validateDate(res, date) {

  if (!isValidDate(date)) {

    sendError(
      res,
      400,
      'التاريخ غير صالح',
      'Invalid date'
    );

    return null;
  }

  if (date > getToday()) {

    sendError(
      res,
      400,
      'لا يمكن تسجيل الحضور لتاريخ مستقبلي',
      'Attendance cannot be recorded for a future date'
    );

    return null;
  }

  const term = getTermByDate(date);

  if (!term) {

    sendError(
      res,
      400,
      'التاريخ المحدد لا يقع ضمن أي فصل دراسي',
      'The selected date is not inside any academic term'
    );

    return null;
  }

  return term;
}


// Only regular students (studentStatus 0) are on the sheet, like the real API.
function getSectionStudents(sectionId) {
  return students.filter(
    student =>
      student.sectionId === sectionId &&
      student.studentStatus === 0 &&
      student.isActive === true
  );
}


// GET /api/attendance/report (SMS API Reference, section 11).
function sendReport(res, url) {

  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const classId = Number(url.searchParams.get('classId'));
  const sectionId = Number(url.searchParams.get('sectionId')) || null;

  if (!isValidDate(from) || !isValidDate(to)) {
    sendError(res, 400, 'تاريخ البداية (from) مطلوب. / تاريخ النهاية (to) مطلوب.', 'from is required. / to is required.');
    return;
  }

  if (to < from) {
    sendError(res, 400, 'تاريخ النهاية يجب ألا يكون قبل تاريخ البداية.', 'The end date cannot be before the start date.');
    return;
  }

  if (to > getToday()) {
    sendError(res, 400, 'لا يمكن عرض تقرير الحضور لتاريخ في المستقبل.', 'The attendance report cannot be shown for a future date.');
    return;
  }

  const schoolClass = schoolClasses.find(c => c.schoolClassId === classId);

  if (!schoolClass) {
    sendError(res, 400, 'الصف الدراسي غير موجود.', 'School class not found.');
    return;
  }

  const section = sections.find(s => s.sectionId === sectionId && s.classId === classId);

  if (sectionId && !section) {
    sendError(res, 400, 'الشعبة غير موجودة أو لا تتبع الصف المحدد.', 'The section was not found or does not belong to the specified class.');
    return;
  }

  const term = getTermByDate(from);

  if (!term || getTermByDate(to) !== term) {
    sendError(res, 400, 'يجب أن تقع الفترة كلها ضمن فصل أكاديمي واحد.', 'The whole range must be inside one academic term.');
    return;
  }

  let schoolDays = 0;

  for (const day = new Date(`${from}T12:00:00Z`); day.toISOString().slice(0, 10) <= to; day.setUTCDate(day.getUTCDate() + 1)) {
    if (!getDayOff(day.toISOString().slice(0, 10)).isDayOff) {
      schoolDays++;
    }
  }

  const count = rows => {
    const presentCount = rows.reduce((sum, row) => sum + row.presentCount, 0);
    const absentCount = rows.reduce((sum, row) => sum + row.absentCount, 0);
    const total = presentCount + absentCount;

    return {
      studentCount: rows.length,
      presentCount,
      absentCount,
      attendanceRate: total ? Math.round(presentCount / total * 10000) / 100 : null
    };
  };

  const shownSections = section
    ? [section]
    : sections.filter(s => s.classId === classId && s.isActive);

  const rows = shownSections.flatMap(s => getSectionStudents(s.sectionId).map(student => {

    const records = attendanceRecords.filter(r =>
      r.studentId === student.studentId && r.date >= from && r.date <= to);

    const absences = records.filter(r => r.status === STATUS_ABSENT).map(r => r.date).sort();
    const presentCount = records.length - absences.length;

    return {
      studentId: student.studentId,
      studentNumber: student.studentNumber,
      nameAr: `${student.firstNameAr} ${student.fatherNameAr} ${student.familyNameAr}`,
      nameEn: `${student.firstNameEn} ${student.fatherNameEn} ${student.familyNameEn}`,
      sectionId: s.sectionId,
      sectionAr: s.sectionAr,
      sectionEn: s.sectionEn,
      presentCount,
      absentCount: absences.length,
      attendanceRate: records.length ? Math.round(presentCount / records.length * 10000) / 100 : null,
      lastAbsentDate: absences[absences.length - 1] ?? null
    };
  }));

  sendJson(res, 200, {
    success: true,
    messageAr: 'تم جلب تقرير الحضور بنجاح.',
    messageEn: 'Attendance report retrieved successfully.',
    data: {
      from,
      to,
      academicTermId: term.academicTermId,
      classId,
      classNameAr: schoolClass.classNameAr,
      classNameEn: schoolClass.classNameEn,
      sectionId: section ? section.sectionId : null,
      sectionAr: section ? section.sectionAr : null,
      sectionEn: section ? section.sectionEn : null,
      schoolDays,
      summary: count(rows),
      sections: shownSections.map(s => ({
        sectionId: s.sectionId,
        sectionAr: s.sectionAr,
        sectionEn: s.sectionEn,
        ...count(rows.filter(row => row.sectionId === s.sectionId))
      })),
      students: rows.sort((a, b) =>
        b.absentCount - a.absentCount || a.nameAr.localeCompare(b.nameAr, 'ar'))
    }
  });
}


function getStudentNameAr(student) {
  return [
    student.firstNameAr,
    student.fatherNameAr,
    student.grandFatherNameAr,
    student.familyNameAr
  ]
    .filter(Boolean)
    .join(' ');
}


function getStudentNameEn(student) {
  return [
    student.firstNameEn,
    student.fatherNameEn,
    student.grandFatherNameEn,
    student.familyNameEn
  ]
    .filter(Boolean)
    .join(' ');
}


function findRecord(studentId, date) {
  return attendanceRecords.find(
    record =>
      record.studentId === studentId &&
      record.date === date
  );
}


// True when the user is the teacher saved as the attendance officer.
// The officer is a teacherId: the teacher and the login user
// are linked by the same userId (see data/teachers.js).
function isAttendanceOfficer(user) {

  const officer = teachers.find(
    teacher =>
      teacher.teacherId === schoolSettings.attendanceOfficerTeacherId
  );

  return Boolean(officer) && officer.userId === user.userId;
}


// The answer of GET /api/attendance/my-access for one user.
function getAccess(user) {

  if (FULL_ACCESS_ROLES.includes(user.role)) {
    return { canRecord: true, todayOnly: false };
  }

  if (
    user.role === 2 &&
    isAttendanceOfficer(user)
  ) {
    return { canRecord: true, todayOnly: true };
  }

  return { canRecord: false, todayOnly: false };
}


// Used by sheet / POST / PUT / absentees, BEFORE the date is checked.
// Sends 403 and returns false when the user is not allowed at all
// (a teacher who is not the attendance officer). Backend #43: "who are
// you" comes first, so a future date from them is 403, not 400.
function checkIsRecorder(res, user) {

  if (!getAccess(user).canRecord) {

    sendError(
      res,
      403,
      'أنت لست مسؤول الحضور والغياب الحالي.',
      'You are not the currently assigned attendance officer.'
    );

    return false;
  }

  return true;
}


// Used by sheet / POST / PUT, after checkIsRecorder.
// Sends 400 and returns false when the officer works on another day.
function checkCanRecord(res, user, date) {

  const access = getAccess(user);

  if (access.todayOnly && date !== getToday()) {

    sendError(
      res,
      400,
      'مسؤول الحضور يستطيع تسجيل وتعديل حضور اليوم الحالي فقط',
      'The attendance officer can record and edit attendance for today only'
    );

    return false;
  }

  return true;
}


// Now in UTC without a trailing "Z" (like the real backend).
// Example: "2026-10-08T19:18:38.803"
function getUtcNow() {
  return new Date().toISOString().replace('Z', '');
}


// One saved record in the shape the API returns (AttendanceDto).
function toAttendanceDto(record) {

  const student = students.find(
    item => item.studentId === record.studentId
  );

  return {
    attendanceId: record.attendanceId,
    studentId: record.studentId,
    studentNumber: student ? student.studentNumber : '',
    studentFirstNameAr: student ? student.firstNameAr : '',
    studentFirstNameEn: student ? student.firstNameEn : '',
    academicTermId: record.academicTermId,
    date: record.date,
    status: record.status,
    recordedByUserId: record.recordedByUserId,
    recordedAt: record.recordedAt,
    editedByUserId: record.editedByUserId,
    editedAt: record.editedAt
  };
}


// =====================================================
// Student and parent (PR #48)
// =====================================================

// The student row of a Student account (or undefined).
function getStudentOfUser(user) {

  const linkedId = MOCK_STUDENT_LINKS[user.userId];

  return students.find(student =>
    linkedId !== undefined
      ? student.studentId === linkedId
      : student.userId === user.userId
  );
}

// The studentIds of a Parent account's children.
function getChildrenOfUser(user) {

  const parent = parents.find(item => item.userId === user.userId);

  if (!parent) {
    return [];
  }

  const ids = parentStudents
    .filter(link => link.parentId === parent.parentId)
    .map(link => link.studentId);

  if (parent.parentId === 1) {
    ids.push(...EXTRA_CHILDREN_OF_PARENT_1.filter(id => !ids.includes(id)));
  }

  return ids;
}

// One student's records, oldest first (AttendanceDto).
function getHistory(studentId) {
  return attendanceRecords
    .filter(record => record.studentId === studentId)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(toAttendanceDto);
}

// GET .../summary/...: present / absent per term, newest term first.
// A term with no record is not in the list.
function getSummary(studentId, academicTermId) {

  const terms = [];

  for (const record of attendanceRecords) {

    if (
      record.studentId !== studentId ||
      (academicTermId && record.academicTermId !== academicTermId)
    ) {
      continue;
    }

    let item = terms.find(t => t.academicTermId === record.academicTermId);

    if (!item) {

      const term = academicTerms.find(t => t.academicTermId === record.academicTermId);
      const year = term && academicYears.find(y => y.academicYearId === term.academicYearId);

      item = {
        academicTermId: record.academicTermId,
        termNameAr: term ? term.nameAr : '',
        termNameEn: term ? term.nameEn : '',
        yearName: year ? year.yearName : '',
        isCurrent: !!(term && term.isCurrent),
        startDate: term ? term.startDate : '',
        presentCount: 0,
        absentCount: 0,
        totalRecorded: 0
      };

      terms.push(item);
    }

    if (record.status === STATUS_ABSENT) {
      item.absentCount++;
    } else {
      item.presentCount++;
    }

    item.totalRecorded++;
  }

  return {
    studentId,
    terms: terms
      .sort((a, b) => b.startDate.localeCompare(a.startDate))
      .map(({ startDate, ...term }) => term)
  };
}

// The student and parent endpoints. Returns true when the request was
// one of them (answered here), false otherwise.
function handleStudentEndpoints(req, res, url, pathname, currentUser) {

  if (req.method !== 'GET') {
    return false;
  }

  const termParam = Number(url.searchParams.get('academicTermId')) || null;


  // GET /api/attendance/me, GET /api/attendance/summary/me (Student)
  if (
    pathname === '/api/attendance/me' ||
    pathname === '/api/attendance/summary/me'
  ) {

    if (currentUser.role !== STUDENT_ROLE) {
      sendEmpty(res, 403);
      return true;
    }

    const student = getStudentOfUser(currentUser);

    if (!student) {
      sendError(res, 404, 'الطالب غير موجود.', 'Student not found.');
      return true;
    }

    sendJson(res, 200, pathname === '/api/attendance/me'
      ? {
          success: true,
          messageAr: 'تم جلب سجل الحضور بنجاح',
          messageEn: 'Attendance retrieved successfully',
          data: getHistory(student.studentId)
        }
      : {
          success: true,
          messageAr: 'تم جلب ملخص الحضور بنجاح',
          messageEn: 'Attendance summary retrieved successfully',
          data: getSummary(student.studentId, termParam)
        });

    return true;
  }


  // GET /api/attendance/by-student/{id}, GET /api/attendance/summary/by-student/{id}
  // (Admin, Assistant Principal; Parent for their own children)
  const match = pathname.match(
    /^\/api\/attendance\/(summary\/)?by-student\/(\d+)$/
  );

  if (!match) {
    return false;
  }

  const isSummary = !!match[1];
  const studentId = Number(match[2]);

  if (currentUser.role === PARENT_ROLE) {

    // One answer for "not yours" and "does not exist".
    if (!getChildrenOfUser(currentUser).includes(studentId)) {
      sendError(
        res,
        403,
        'يمكنك عرض حضور أبنائك فقط.',
        'You can only view the attendance of your own children.'
      );
      return true;
    }

  } else if (!FULL_ACCESS_ROLES.includes(currentUser.role)) {

    sendEmpty(res, 403);
    return true;

  } else if (!students.some(student => student.studentId === studentId)) {

    sendError(res, 404, 'الطالب غير موجود', 'Student not found');
    return true;
  }

  sendJson(res, 200, isSummary
    ? {
        success: true,
        messageAr: 'تم جلب ملخص الحضور بنجاح',
        messageEn: 'Attendance summary retrieved successfully',
        data: getSummary(studentId, termParam)
      }
    : {
        success: true,
        messageAr: 'تم جلب سجل حضور الطالب بنجاح',
        messageEn: 'Student attendance retrieved successfully',
        data: getHistory(studentId)
      });

  return true;
}


// =====================================================
// Attendance Routes
// =====================================================

function attendanceRoutes(req, res) {

  const url = new URL(
    req.url,
    `http://${req.headers.host || 'localhost:5253'}`
  );

  // The frontend calls /api/attendance (small letters).
  // The path is compared in small letters so both forms work.
  const pathname = url.pathname.toLowerCase();


  // =====================================================
  // Only handle Attendance API
  // =====================================================

  if (
    pathname !== '/api/attendance' &&
    !pathname.startsWith('/api/attendance/')
  ) {
    return false;
  }


  if (DELAY_MS > 0) {

    setTimeout(
      () => handleAttendance(req, res, url, pathname),
      DELAY_MS
    );

  } else {

    handleAttendance(req, res, url, pathname);
  }

  return true;
}


function handleAttendance(req, res, url, pathname) {

  // =====================================================
  // Current user (from the token)
  // =====================================================

  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    sendEmpty(res, 401);
    return;
  }

  // The student endpoints (Student, Parent, and the staff's by-student
  // and summary/by-student) are answered here.
  if (handleStudentEndpoints(req, res, url, pathname, currentUser)) {
    return;
  }

  // Everything else is for the staff only.
  if (!STAFF_ROLES.includes(currentUser.role)) {
    sendEmpty(res, 403);
    return;
  }

  const hasFullAccess =
    FULL_ACCESS_ROLES.includes(currentUser.role);


  // =====================================================
  // GET /api/attendance/my-access
  // (Admin, Assistant Principal, Teacher)
  // =====================================================

  if (
    req.method === 'GET' &&
    pathname === '/api/attendance/my-access'
  ) {

    sendJson(res, 200, {
      success: true,
      messageAr: 'تم جلب صلاحيات الحضور بنجاح',
      messageEn: 'Attendance access retrieved successfully',
      data: getAccess(currentUser)
    });

    return;
  }


  // =====================================================
  // GET /api/attendance/by-date/{date}
  // (Admin, Assistant Principal)
  // Every student's record on one day.
  // =====================================================

  const byDateMatch = pathname.match(
    /^\/api\/attendance\/by-date\/([^/]+)$/
  );

  if (
    req.method === 'GET' &&
    byDateMatch
  ) {

    if (!hasFullAccess) {
      sendEmpty(res, 403);
      return;
    }

    const date = byDateMatch[1];

    if (!isValidDate(date)) {

      sendError(
        res,
        400,
        'التاريخ غير صالح',
        'Invalid date'
      );

      return;
    }

    const dayRecords = attendanceRecords
      .filter(record => record.date === date)
      .map(toAttendanceDto);

    sendJson(res, 200, {
      success: true,
      messageAr: 'تم جلب حضور اليوم بنجاح',
      messageEn: 'Attendance retrieved successfully',
      data: dayRecords
    });

    return;
  }


  // =====================================================
  // GET /api/attendance/sheet?date=..&classId=..&sectionId=..
  // (Admin, Assistant Principal, the attendance officer)
  // =====================================================

  if (
    req.method === 'GET' &&
    pathname === '/api/attendance/sheet'
  ) {

    const date = url.searchParams.get('date');

    const classId = Number(
      url.searchParams.get('classId')
    );

    const sectionId = Number(
      url.searchParams.get('sectionId')
    );


    if (!checkIsRecorder(res, currentUser)) {
      return;
    }


    const term = validateDate(res, date);

    if (!term) {
      return;
    }


    if (!checkCanRecord(res, currentUser, date)) {
      return;
    }


    const classExists = schoolClasses.some(
      schoolClass =>
        schoolClass.schoolClassId === classId
    );

    if (!classExists) {

      sendError(
        res,
        404,
        'الصف غير موجود',
        'School class not found'
      );

      return;
    }


    const section = sections.find(
      item => item.sectionId === sectionId
    );

    if (!section) {

      sendError(
        res,
        404,
        'الشعبة غير موجودة',
        'Section not found'
      );

      return;
    }


    if (section.classId !== classId) {

      sendError(
        res,
        400,
        'الشعبة لا تتبع الصف المحدد',
        'The selected section does not belong to the selected class'
      );

      return;
    }


    const sheetStudents = getSectionStudents(sectionId)
      .map(student => {

        const record = findRecord(student.studentId, date);

        return {
          studentId: student.studentId,
          studentNumber: student.studentNumber,
          studentNameAr: getStudentNameAr(student),
          studentNameEn: getStudentNameEn(student),

          // IMPORTANT: a student that is not recorded yet must have
          // null here (not a missing field). The frontend compares
          // the values with null.
          attendanceId: record ? record.attendanceId : null,
          status: record ? record.status : null
        };
      });


    sendJson(res, 200, {
      success: true,
      messageAr: 'تم جلب كشف الحضور بنجاح',
      messageEn: 'Attendance sheet retrieved successfully',
      data: {
        date,
        ...getDayOff(date),
        academicTermId: term.academicTermId,
        classId,
        sectionId,
        students: sheetStudents
      }
    });

    return;
  }


  // =====================================================
  // GET /api/attendance/report?from=&to=&classId=&sectionId=
  // (Admin, Assistant Principal). sectionId is optional.
  // The whole range must be inside one term, today at the latest.
  // =====================================================

  if (
    req.method === 'GET' &&
    pathname === '/api/attendance/report'
  ) {

    if (!FULL_ACCESS_ROLES.includes(currentUser.role)) {
      sendEmpty(res, 403);
      return;
    }

    sendReport(res, url);
    return;
  }


  // =====================================================
  // GET /api/attendance/daily-summary?date=..
  // (Admin, Assistant Principal)
  // date is optional: without it, today is used.
  // =====================================================

  if (
    req.method === 'GET' &&
    pathname === '/api/attendance/daily-summary'
  ) {

    if (!FULL_ACCESS_ROLES.includes(currentUser.role)) {
      sendEmpty(res, 403);
      return;
    }

    const date =
      url.searchParams.get('date') || getToday();

    const term = validateDate(res, date);

    if (!term) {
      return;
    }

    const summarySections = sections
      .filter(section => {

        const schoolClass = schoolClasses.find(
          item => item.schoolClassId === section.classId
        );

        return (
          section.isActive === true &&
          schoolClass !== undefined &&
          schoolClass.isActive === true
        );
      })
      .map(section => {

        // The counts come from the real students list,
        // not from section.studentCount.
        const sectionStudents =
          getSectionStudents(section.sectionId);

        const records = sectionStudents
          .map(student => findRecord(student.studentId, date))
          .filter(Boolean);

        return {
          classId: section.classId,
          classNameAr: section.classNameAr,
          classNameEn: section.classNameEn,
          sectionId: section.sectionId,
          sectionAr: section.sectionAr,
          sectionEn: section.sectionEn,
          studentCount: sectionStudents.length,
          recordedCount: records.length,
          absentCount: records.filter(
            record => record.status === STATUS_ABSENT
          ).length,
          isComplete:
            sectionStudents.length > 0 &&
            records.length === sectionStudents.length
        };
      })
      .filter(section => section.studentCount > 0);


    sendJson(res, 200, {
      success: true,
      messageAr: 'تم جلب ملخص الحضور بنجاح',
      messageEn: 'Attendance summary retrieved successfully',
      data: {
        date,
        ...getDayOff(date),
        academicTermId: term.academicTermId,
        totalSections: summarySections.length,
        completedSections: summarySections.filter(
          section => section.isComplete
        ).length,
        totalAbsent: summarySections.reduce(
          (total, section) => total + section.absentCount,
          0
        ),
        sections: summarySections
      }
    });

    return;
  }


  // =====================================================
  // GET /api/attendance/absentees?date=..
  // (Admin, Assistant Principal: any day up to today;
  //  the attendance officer: today only)
  // The students marked absent on one day, with their parents' phones.
  // date is optional: without it, today is used.
  // =====================================================

  if (
    req.method === 'GET' &&
    pathname === '/api/attendance/absentees'
  ) {

    const access = getAccess(currentUser);

    // A teacher who is not the attendance officer: 403, before the date.
    if (!checkIsRecorder(res, currentUser)) {
      return;
    }

    const date =
      url.searchParams.get('date') || getToday();

    const term = validateDate(res, date);

    if (!term) {
      return;
    }

    if (access.todayOnly && date !== getToday()) {

      sendError(
        res,
        400,
        'مسؤول الحضور يستطيع عرض غائبي اليوم الحالي فقط',
        'The attendance officer can view today\'s absent students only'
      );

      return;
    }


    const absentStudents = attendanceRecords
      .filter(record =>
        record.date === date &&
        record.status === STATUS_ABSENT
      )
      .map(record => {

        const student = students.find(
          item => item.studentId === record.studentId
        );

        if (!student) {
          return null;
        }

        const section = sections.find(
          item => item.sectionId === student.sectionId
        );

        const schoolClass = schoolClasses.find(
          item => item.schoolClassId === student.classId
        );

        // Parents sorted by father, mother, guardian.
        const studentParents = parentStudents
          .filter(link => link.studentId === student.studentId)
          .map(link => {

            const parent = parents.find(
              item => item.parentId === link.parentId
            );

            return parent
              ? {
                  parentId: parent.parentId,
                  studentId: student.studentId,
                  firstNameAr: parent.firstNameAr,
                  familyNameAr: parent.familyNameAr,
                  firstNameEn: parent.firstNameEn,
                  familyNameEn: parent.familyNameEn,
                  relationship: link.relationship,
                  phoneNumber: parent.phoneNumber,
                  isActive: parent.isActive
                }
              : null;
          })
          .filter(Boolean)
          .sort((a, b) => a.relationship - b.relationship);

        return {
          attendanceId: record.attendanceId,
          studentId: student.studentId,
          studentNumber: student.studentNumber,

          firstNameAr: student.firstNameAr,
          fatherNameAr: student.fatherNameAr,
          grandFatherNameAr: student.grandFatherNameAr,
          familyNameAr: student.familyNameAr,

          firstNameEn: student.firstNameEn,
          fatherNameEn: student.fatherNameEn,
          grandFatherNameEn: student.grandFatherNameEn,
          familyNameEn: student.familyNameEn,

          classId: student.classId,
          classNameAr: schoolClass ? schoolClass.classNameAr : '',
          classNameEn: schoolClass ? schoolClass.classNameEn : '',

          sectionId: student.sectionId,
          sectionAr: section ? section.sectionAr : '',
          sectionEn: section ? section.sectionEn : '',

          studentPhoneNumber: student.phoneNumber,

          parents: studentParents,

          // Used for sorting only (removed below).
          _level: schoolClass ? schoolClass.level : 0,
          _nameAr: getStudentNameAr(student)
        };
      })
      .filter(Boolean)

      // Sorted by class, then section, then name.
      .sort((a, b) =>
        a._level - b._level ||
        a.sectionAr.localeCompare(b.sectionAr, 'ar') ||
        a._nameAr.localeCompare(b._nameAr, 'ar')
      )
      .map(({ _level, _nameAr, ...student }) => student);


    sendJson(res, 200, {
      success: true,
      messageAr: 'تم جلب قائمة الغائبين بنجاح',
      messageEn: 'Absent students retrieved successfully',
      data: {
        date,
        ...getDayOff(date),
        academicTermId: term.academicTermId,
        totalAbsent: absentStudents.length,
        students: absentStudents
      }
    });

    return;
  }


  // =====================================================
  // POST /api/attendance
  // (Admin, Assistant Principal, the attendance officer for today only)
  // Body: { date, entries: [{ studentId, status }] }
  // All or nothing: one rejected student fails the whole batch.
  // =====================================================

  if (
    req.method === 'POST' &&
    pathname === '/api/attendance'
  ) {

    if (!checkIsRecorder(res, currentUser)) {
      return;
    }


    getRequestBody(req)
      .then(body => {

        const { date, entries } = body;


        if (
          !Array.isArray(entries) ||
          entries.length === 0
        ) {

          sendError(
            res,
            400,
            'يجب إرسال طالب واحد على الأقل',
            'At least one student must be sent'
          );

          return;
        }


        const term = validateDate(res, date);

        if (!term) {
          return;
        }


        if (!checkCanRecord(res, currentUser, date)) {
          return;
        }


        // Nothing new is recorded on a day off, Admin included.
        const dayOff = getDayOff(date);

        if (dayOff.isDayOff) {

          sendError(
            res,
            400,
            dayOff.dayOffNameAr
              ? `لا يمكن تسجيل الحضور في ${date} لأنه يوم عطلة: ${dayOff.dayOffNameAr}.`
              : `لا يمكن تسجيل الحضور في ${date} لأنه يوم عطلة أسبوعية.`,
            dayOff.dayOffNameEn
              ? `Attendance cannot be recorded on ${date}: it is a holiday (${dayOff.dayOffNameEn}).`
              : `Attendance cannot be recorded on ${date}: it is a weekly day off.`
          );

          return;
        }


        // -------------------------------------------------
        // The same studentId twice in one request: 400,
        // and the message lists the duplicated IDs.
        // -------------------------------------------------

        const duplicatedIds = [];

        entries.forEach((entry, index) => {

          const firstIndex = entries.findIndex(
            item => item.studentId === entry.studentId
          );

          if (
            firstIndex !== index &&
            !duplicatedIds.includes(entry.studentId)
          ) {
            duplicatedIds.push(entry.studentId);
          }
        });

        if (duplicatedIds.length > 0) {

          const ids = duplicatedIds.join(', ');

          sendError(
            res,
            400,
            `تم إرسال الطالب أكثر من مرة في نفس الطلب: ${ids}`,
            `The same student was sent more than once: ${ids}`
          );

          return;
        }


        // -------------------------------------------------
        // Check every entry BEFORE saving anything
        // -------------------------------------------------

        for (const entry of entries) {

          const student = students.find(
            item => item.studentId === entry.studentId
          );

          if (!student) {

            sendError(
              res,
              404,
              'الطالب غير موجود',
              'Student not found'
            );

            return;
          }


          if (!isValidStatus(entry.status)) {

            sendError(
              res,
              400,
              'حالة الحضور غير صالحة',
              'Invalid attendance status'
            );

            return;
          }


          if (findRecord(entry.studentId, date)) {

            sendError(
              res,
              400,
              'تم تسجيل حضور الطالب مسبقًا في هذا اليوم',
              'Attendance is already recorded for this student on this day'
            );

            return;
          }
        }


        // -------------------------------------------------
        // Save
        // -------------------------------------------------

        let nextId =
          attendanceRecords.length > 0
            ? Math.max(
                ...attendanceRecords.map(
                  record => record.attendanceId
                )
              ) + 1
            : 1;

        const recordedAt = getUtcNow();

        const createdRecords = [];

        for (const entry of entries) {

          const record = {
            attendanceId: nextId,
            studentId: entry.studentId,
            academicTermId: term.academicTermId,
            date,
            status: entry.status,
            recordedByUserId: currentUser.userId,
            recordedAt,
            editedByUserId: null,
            editedAt: null
          };

          attendanceRecords.push(record);
          createdRecords.push(record);

          nextId++;
        }


        // data = the records that were created (AttendanceDto[])
        sendJson(res, 201, {
          success: true,
          messageAr: 'تم تسجيل الحضور بنجاح',
          messageEn: 'Attendance recorded successfully',
          data: createdRecords.map(toAttendanceDto)
        });

      })
      .catch(() => {

        sendError(
          res,
          400,
          'بيانات الطلب غير صالحة',
          'Invalid request body'
        );

      });

    return;
  }


  // =====================================================
  // PUT /api/attendance/{attendanceId}
  // (Admin, Assistant Principal; the attendance officer
  //  for today's records only)
  // Body: { status }
  // =====================================================

  const attendanceIdMatch = pathname.match(
    /^\/api\/attendance\/(\d+)$/
  );

  if (
    req.method === 'PUT' &&
    attendanceIdMatch
  ) {

    const attendanceId =
      Number(attendanceIdMatch[1]);


    if (!checkIsRecorder(res, currentUser)) {
      return;
    }


    getRequestBody(req)
      .then(body => {

        const record = attendanceRecords.find(
          item => item.attendanceId === attendanceId
        );

        if (!record) {

          sendError(
            res,
            404,
            'سجل الحضور غير موجود',
            'Attendance record not found'
          );

          return;
        }


        // The officer cannot edit a record after its day ends.
        if (!checkCanRecord(res, currentUser, record.date)) {
          return;
        }


        if (!isValidStatus(body.status)) {

          sendError(
            res,
            400,
            'حالة الحضور غير صالحة',
            'Invalid attendance status'
          );

          return;
        }


        record.status = body.status;
        record.editedByUserId = currentUser.userId;
        record.editedAt = getUtcNow();


        sendJson(res, 200, {
          success: true,
          messageAr: 'تم تعديل الحضور بنجاح',
          messageEn: 'Attendance updated successfully',
          data: null
        });

      })
      .catch(() => {

        sendError(
          res,
          400,
          'بيانات الطلب غير صالحة',
          'Invalid request body'
        );

      });

    return;
  }


  // =====================================================
  // Unknown Attendance endpoint
  // =====================================================

  sendError(
    res,
    404,
    'نقطة النهاية غير موجودة',
    'Attendance endpoint not found'
  );
}


module.exports = attendanceRoutes;