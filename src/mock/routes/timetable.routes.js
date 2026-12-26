const timetableInputs = require('../data/timetable');
const academicTerms = require('../data/academic-terms');
const schoolClasses = require('../data/school-classes');
const sections = require('../data/sections');
const schoolSettings = require('../data/school-settings');
const subjectPlans = require('../data/subject-plans');
const subjects = require('../data/subjects');
const teacherAssignments = require('../data/teacher-assignments');
const teachers = require('../data/teachers');
const users = require('../data/users');
const students = require('../data/students');
const { parents, parentStudents } = require('../data/parents');
const {
  getReadiness,
  createJob,
  getJob,
  getLatestJob,
  getVersion,
  getVersions,
  publishVersion,
  cloneVersion,
  swapLessons,
  lockLessons,
  deleteVersion,
  compareVersions,
  unpublish,
  publishAtStart,
  getPublished
} = require('./timetable-jobs');


// Delay (in milliseconds) added to every timetable response.
// 0 = no delay. Try 500 or 2000 to see the loading and saving states.
const DELAY_MS = 0;

const ADMIN = 0;
const ASSISTANT_PRINCIPAL = 1;
const TEACHER = 2;
const STUDENT = 3;
const PARENT = 4;

// The "student" account (userId 4) has no student row of its own:
// it is student 2, like in routes/dashboard.routes.js.
const MOCK_STUDENT_LINKS = { 4: 2 };


// =====================================================
// RULES (SMS API Reference - section 16)
// =====================================================
//
// 1. GET /api/timetable/inputs?academicTermId=   Admin, AssistantPrincipal
//    PUT /api/timetable/inputs/periods           Admin
//    PUT /api/timetable/inputs/class-days        Admin
//    PUT /api/timetable/inputs/requirements      Admin (one class)
//    GET /api/timetable/inputs/readiness         Admin, AssistantPrincipal
//    POST /jobs, GET /jobs/{id}, GET /jobs/latest, GET /versions/{id}: Admin
//    (the check and the generator are in timetable-jobs.js)
// 2. Every PUT sends the full list; what is not sent is removed.
//    data is null.
// 3. A PUT on an inactive term is 400.
//
// 4. Deleting a subject plan deletes its weekly periods too
//    (routes/subject-plans.routes.js).
//
// 5. GET  /versions?academicTermId=, POST /versions/{id}/publish: Admin.
//    Only a draft of the current term that is not stale can be published.
// 6. GET /published/...: one view for each role (current term only).
//    The current term starts with a published timetable, so the views of the
//    teacher, the student and the parent work at once (PUBLISH_AT_START).
//    It has one that was published before, and so does term 4.
//    To see "under review": deactivate a teacher who has lessons.
//
// 7. Editing a draft (Admin): POST /versions/{id}/clone, PUT /versions/{id}/swap,
//    PUT /versions/{id}/locks, DELETE /versions/{id}, and fromVersionId in
//    POST /jobs keeps the locked lessons of a draft.
//
// 8. GET /versions/compare?ids=31,32 (Admin): 2 or 3 drafts side by side.
//
// Not in the mock: the "locks" list of POST /jobs.
//
// ASSUMPTION: the text of the success messages is not the real text.


function sendJson(res, statusCode, body) {
  res.writeHead(statusCode);
  res.end(JSON.stringify(body));
}

function sendOk(res, messageAr, messageEn, data) {
  sendJson(res, 200, { success: true, messageAr, messageEn, data });
}

function sendError(res, statusCode, messageAr, messageEn, data = null) {
  sendJson(res, statusCode, { success: false, messageAr, messageEn, data });
}

function sendValidationError(res, message) {
  sendError(
    res,
    400,
    `فشل التحقق: ${message}`,
    `Validation failed: ${message}`,
    [message]
  );
}

function readBody(req) {

  return new Promise((resolve, reject) => {

    let body = '';

    req.on('data', chunk => {
      body += chunk;
    });

    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
  });
}

// The user is found by the token sent in the Authorization header.
function getCurrentUser(req) {

  const header = req.headers.authorization || '';

  const token = header.startsWith('Bearer ')
    ? header.slice('Bearer '.length)
    : '';

  return users.find(user => user.token === token) || null;
}

const isWholeNumber = (value, min, max) =>
  Number.isInteger(value) && value >= min && value <= max;


// The stored inputs of a term (empty until something is saved).
function getStored(termId) {
  return timetableInputs[termId] || { periods: [], classDays: [], requirements: [] };
}


// GET inputs: every active class, with every subject plan of the term
// and every active section.
function toInputsDto(termId) {

  const stored = getStored(termId);

  const classes = schoolClasses
    .filter(c => c.isActive)
    .sort((a, b) => a.level - b.level)
    .map(c => {

      const classSections = sections.filter(
        s => s.classId === c.schoolClassId && s.isActive
      );

      return {
        classId: c.schoolClassId,
        classNameAr: c.classNameAr,
        classNameEn: c.classNameEn,

        days: stored.classDays
          .filter(d => d.classId === c.schoolClassId)
          .map(({ dayOfWeek, lastPeriod }) => ({ dayOfWeek, lastPeriod })),

        sections: classSections.map(({ sectionId, sectionAr, sectionEn }) => ({
          sectionId,
          sectionAr,
          sectionEn
        })),

        subjects: subjectPlans
          .filter(p => p.academicTermId === termId && p.classId === c.schoolClassId)
          .map(plan => {

            const subject = subjects.find(s => s.subjectId === plan.subjectId) || {};

            return {
              subjectPlanId: plan.subjectPlanId,
              subjectId: plan.subjectId,
              subjectAr: subject.subjectAr,
              subjectEn: subject.subjectEn,
              sections: classSections.map(s => toSubjectSection(plan, s.sectionId, stored))
            };
          })
      };
    });

  return {
    academicTermId: termId,
    weeklyDaysOff: [...schoolSettings.school.weeklyDaysOff],
    periods: stored.periods,
    classes
  };
}

function toSubjectSection(plan, sectionId, stored) {

  const requirement = stored.requirements.find(r =>
    r.subjectPlanId === plan.subjectPlanId && r.sectionId === sectionId
  );

  const assignment = teacherAssignments.find(a =>
    a.isActive &&
    a.academicTermId === plan.academicTermId &&
    a.sectionId === sectionId &&
    a.subjectId === plan.subjectId
  );

  const teacher = assignment
    ? teachers.find(t => t.teacherId === assignment.teacherId)
    : null;

  const fullName = suffix =>
    ['firstName', 'fatherName', 'grandFatherName', 'familyName']
      .map(part => teacher[part + suffix])
      .join(' ');

  return {
    sectionId,
    weeklyPeriods: requirement ? requirement.weeklyPeriods : 0,
    doubleLessons: requirement ? requirement.doubleLessons : 0,
    teacherAssignmentId: assignment ? assignment.teacherAssignmentId : null,
    teacherId: teacher ? teacher.teacherId : null,
    teacherNameAr: teacher ? fullName('Ar') : null,
    teacherNameEn: teacher ? fullName('En') : null,
    isTeacherActive: teacher ? teacher.isActive : null
  };
}


// The first thing wrong with the periods: [ar, en], or null.
function findPeriodsError(periods) {

  if (periods.length === 0) {
    return ['أدخل حصة واحدة على الأقل.', 'Enter at least one period.'];
  }

  if (periods.some((p, index) => p.periodNumber !== index + 1)) {
    return [
      'أرقام الحصص يجب أن تبدأ من 1 بلا نقص أو تكرار.',
      'Period numbers must start at 1, with no missing or repeated number.'
    ];
  }

  for (const [index, p] of periods.entries()) {

    const n = p.periodNumber;

    if (!p.startTime.endsWith(':00') || !p.endTime.endsWith(':00')) {
      return [
        `الحصة ${n}: الوقت بالدقائق فقط، بلا ثوانٍ.`,
        `Period ${n}: times must be whole minutes, with no seconds.`
      ];
    }

    if (p.startTime >= p.endTime) {
      return [
        `الحصة ${n}: وقت البداية يجب أن يكون قبل وقت النهاية.`,
        `Period ${n}: the start time must be before the end time.`
      ];
    }

    if (index > 0 && p.startTime < periods[index - 1].endTime) {
      return [
        `الحصة ${n} تبدأ قبل نهاية الحصة ${n - 1}.`,
        `Period ${n} starts before period ${n - 1} ends.`
      ];
    }
  }

  return null;
}


// The first thing wrong with the class days: [ar, en], or null.
function findClassDaysError(days) {

  const seen = new Set();

  for (const { classId, dayOfWeek } of days) {

    const schoolClass = schoolClasses.find(c => c.schoolClassId === classId);

    if (!schoolClass) {
      return [`الصف ${classId} غير موجود.`, `School class ${classId} was not found.`];
    }

    if (!schoolClass.isActive) {
      return [`الصف ${classId} غير نشط.`, `School class ${classId} is inactive.`];
    }

    const key = `${classId}-${dayOfWeek}`;

    if (seen.has(key)) {
      return [
        `اليوم نفسه مرسل مرتين للصف ${classId}.`,
        `The same day is sent twice for class ${classId}.`
      ];
    }

    seen.add(key);
  }

  return null;
}


// The first thing wrong with the weekly periods of a class: [ar, en], or null.
function findRequirementsError(termId, classId, requirements) {

  const schoolClass = schoolClasses.find(c => c.schoolClassId === classId);

  if (!schoolClass) {
    return ['الصف غير موجود.', 'School class not found.'];
  }

  if (!schoolClass.isActive) {
    return ['الصف غير نشط.', 'The school class is inactive.'];
  }

  const seen = new Set();

  for (const { subjectPlanId, sectionId, weeklyPeriods, doubleLessons } of requirements) {

    if (doubleLessons * 2 > weeklyPeriods) {
      return [
        'الحصة المزدوجة تُحسب حصتين، فلا يمكن أن يزيد عددها على نصف الحصص الأسبوعية.',
        'A double lesson counts as two periods, so double lessons cannot be more than half of the weekly periods.'
      ];
    }

    const key = `${subjectPlanId}-${sectionId}`;

    if (seen.has(key)) {
      return [
        `المادة نفسها مرسلة مرتين للشعبة ${sectionId}.`,
        `The same subject is sent twice for section ${sectionId}.`
      ];
    }

    seen.add(key);

    const isPlanOfClass = subjectPlans.some(p =>
      p.subjectPlanId === subjectPlanId && p.academicTermId === termId && p.classId === classId
    );

    if (!isPlanOfClass) {
      return [
        `خطة المادة ${subjectPlanId} لا تتبع هذا الصف في هذا الفصل.`,
        `Subject plan ${subjectPlanId} does not belong to this class in this term.`
      ];
    }

    const section = sections.find(s => s.sectionId === sectionId && s.classId === classId);

    if (!section) {
      return [
        `الشعبة ${sectionId} لا تتبع هذا الصف.`,
        `Section ${sectionId} does not belong to this class.`
      ];
    }

    if (!section.isActive) {
      return [`الشعبة ${sectionId} غير نشطة.`, `Section ${sectionId} is inactive.`];
    }
  }

  return null;
}


// =====================================================
// Timetable Routes
// =====================================================

function timetableRoutes(req, res) {

  const url = new URL(
    req.url,
    `http://${req.headers.host || 'localhost:5253'}`
  );

  const pathname = url.pathname.toLowerCase();

  if (!pathname.startsWith('/api/timetable/')) {
    return false;
  }

  setTimeout(() => handleTimetable(req, res, url, pathname), DELAY_MS);

  return true;
}


const TERM_PATHS = [
  '/api/timetable/inputs/readiness',
  '/api/timetable/jobs/latest',
  '/api/timetable/versions'
];


// What each link of a version does: "PUT swap", "POST clone"… A change
// returns { data } or { status, error: [ar, en] } (timetable-jobs.js).
const VERSION_ACTIONS = {
  'POST publish': {
    run: (id, body, term) => publishVersion(id, body.rowVersion, term, toInputsDto),
    needsRowVersion: true,
    message: () => ['تم نشر الجدول الدراسي بنجاح.', 'The timetable was published successfully.']
  },
  'POST clone': {
    run: (id, body, term) => cloneVersion(id, term, toInputsDto),
    status: 201,
    message: () => ['تم نسخ الجدول الدراسي إلى مسودة جديدة.', 'The timetable was copied to a new draft.']
  },
  'PUT swap': {
    run: (id, body, term) => swapLessons(id, body, term, toInputsDto),
    needsRowVersion: true,
    message: () => ['تم تبديل الحصتين بنجاح.', 'The lessons were swapped successfully.']
  },
  'PUT locks': {
    run: (id, body, term) => lockLessons(id, body, term, toInputsDto),
    needsRowVersion: true,
    message: ({ isLocked }) => isLocked
      ? ['تم تثبيت الدروس بنجاح.', 'Lessons locked successfully.']
      : ['تم إلغاء تثبيت الدروس بنجاح.', 'Lessons unlocked successfully.']
  },
  'DELETE ': {
    run: id => deleteVersion(id),
    message: () => ['تم حذف المسودة بنجاح.', 'Draft deleted successfully.']
  }
};


async function handleVersionAction(req, res, versionId, action) {

  let body;

  try {
    body = await readBody(req);
  } catch {
    sendError(res, 400, 'الطلب غير صالح.', 'Invalid request body.');
    return;
  }

  if (action.needsRowVersion && !body.rowVersion) {
    sendValidationError(res, 'rowVersion is required.');
    return;
  }

  const version = getVersion(versionId, toInputsDto);

  if (!version) {
    sendError(res, 404, 'نسخة الجدول الدراسي غير موجودة.', 'Timetable version not found.');
    return;
  }

  const term = academicTerms.find(t => t.academicTermId === version.academicTermId);
  const { status, error, data } = action.run(versionId, body, term);

  if (error) {
    sendError(res, status, ...error);
    return;
  }

  const [messageAr, messageEn] = action.message(body);

  sendJson(res, action.status ?? 200, { success: true, messageAr, messageEn, data });
}


// GET /api/timetable/published/by-section/{sectionId}   Admin, AssistantPrincipal
//                             /by-teacher/{teacherId}   Admin, AssistantPrincipal
//                             /teacher/me               Teacher
//                             /student/me               Student
//                             /by-student/{studentId}   Parent
function handlePublished(req, res, pathname, user) {

  const match = pathname.match(
    /^\/api\/timetable\/published\/(?:(teacher|student)\/me|by-(section|teacher|student)\/(\d+))$/
  );

  if (req.method !== 'GET' || !match) {
    sendError(res, 404, 'المسار غير موجود.', 'Endpoint not found.');
    return;
  }

  const [, mine, by, idText] = match;
  const id = Number(idText);

  const roles = mine === 'teacher' ? [TEACHER]
    : mine === 'student' ? [STUDENT]
    : by === 'student' ? [PARENT]
    : [ADMIN, ASSISTANT_PRINCIPAL];

  if (!roles.includes(user.role)) {
    sendError(res, 403, 'غير مسموح لك بهذه العملية.', 'You are not allowed to do this.');
    return;
  }

  const term = academicTerms.find(t => t.isCurrent);

  const send = isShown => {
    const { messageAr, messageEn, data } = getPublished(term ? term.academicTermId : null, isShown);

    sendOk(res, messageAr, messageEn, data);
  };

  if (by === 'section') {

    if (!sections.some(s => s.sectionId === id)) {
      sendError(res, 404, 'الشعبة غير موجودة.', 'Section not found.');
      return;
    }

    send(l => l.sectionId === id);
    return;
  }

  if (by === 'teacher' || mine === 'teacher') {

    const teacher = teachers.find(t => mine ? t.userId === user.userId : t.teacherId === id);

    if (!teacher) {
      sendError(res, 404, 'المعلم غير موجود.', 'Teacher not found.');
      return;
    }

    send(l => l.teacherId === teacher.teacherId);
    return;
  }

  if (by === 'student') {

    const parent = parents.find(p => p.userId === user.userId);

    const isOwnChild = parent
      && parentStudents.some(p => p.parentId === parent.parentId && p.studentId === id);

    if (!isOwnChild) {
      sendError(
        res,
        403,
        'يمكنك عرض جدول أبنائك فقط.',
        'You can only view the timetable of your own children.'
      );
      return;
    }
  }

  const linkedId = MOCK_STUDENT_LINKS[user.userId];

  const student = students.find(s =>
    mine
      ? (linkedId ? s.studentId === linkedId : s.userId === user.userId)
      : s.studentId === id
  );

  if (!student) {
    sendError(res, 404, 'الطالب غير موجود.', 'Student not found.');
    return;
  }

  send(l => l.sectionId === student.sectionId);
}


async function handleTimetable(req, res, url, pathname) {

  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    sendError(res, 401, 'يجب تسجيل الدخول.', 'You must log in.');
    return;
  }

  if (pathname.startsWith('/api/timetable/published/')) {
    handlePublished(req, res, pathname, currentUser);
    return;
  }

  const allowedRoles = req.method === 'GET' && pathname.startsWith('/api/timetable/inputs')
    ? [ADMIN, ASSISTANT_PRINCIPAL]
    : [ADMIN];

  if (!allowedRoles.includes(currentUser.role)) {
    sendError(res, 403, 'غير مسموح لك بهذه العملية.', 'You are not allowed to do this.');
    return;
  }


  // GET /api/timetable/inputs?academicTermId=5
  if (req.method === 'GET' && pathname === '/api/timetable/inputs') {

    const termId = Number(url.searchParams.get('academicTermId'));

    if (!termId) {
      sendValidationError(res, 'academicTermId is required.');
      return;
    }

    if (!academicTerms.some(t => t.academicTermId === termId)) {
      sendError(res, 400, 'الفصل الأكاديمي غير موجود.', 'Academic term not found.');
      return;
    }

    sendOk(
      res,
      'تم جلب مدخلات الجدول الدراسي بنجاح.',
      'Timetable inputs retrieved successfully.',
      toInputsDto(termId)
    );
    return;
  }


  // GET /api/timetable/inputs/readiness?academicTermId=5
  // GET /api/timetable/jobs/latest?academicTermId=5
  // GET /api/timetable/versions?academicTermId=5
  if (req.method === 'GET' && TERM_PATHS.includes(pathname)) {

    const termId = Number(url.searchParams.get('academicTermId'));

    if (!termId) {
      sendValidationError(res, 'academicTermId is required.');
      return;
    }

    if (!academicTerms.some(t => t.academicTermId === termId)) {
      sendError(res, 400, 'الفصل الأكاديمي غير موجود.', 'Academic term not found.');
      return;
    }

    if (pathname.endsWith('/readiness')) {
      sendOk(res, 'تم فحص المدخلات.', 'The inputs were checked.', getReadiness(toInputsDto(termId)));
    } else if (pathname.endsWith('/versions')) {
      sendOk(res, 'تم جلب نسخ الجدول.', 'The versions were retrieved.', getVersions(termId, toInputsDto));
    } else {
      sendOk(res, 'تم جلب آخر توليد.', 'The last generation was retrieved.', getLatestJob(termId, toInputsDto));
    }
    return;
  }

  // GET /api/timetable/versions/compare?ids=31,32
  if (req.method === 'GET' && pathname === '/api/timetable/versions/compare') {

    const ids = (url.searchParams.get('ids') || '').split(',').map(Number);
    const { status, error, data } = compareVersions(ids);

    if (error) {
      sendError(res, status, ...error);
      return;
    }

    sendOk(res, 'تمت مقارنة المسودات بنجاح.', 'Drafts compared successfully.', data);
    return;
  }

  // GET /api/timetable/jobs/12
  // GET /api/timetable/versions/31
  const itemMatch = pathname.match(/^\/api\/timetable\/(jobs|versions)\/(\d+)$/);

  if (req.method === 'GET' && itemMatch) {

    const isJob = itemMatch[1] === 'jobs';
    const id = Number(itemMatch[2]);
    const item = isJob ? getJob(id, toInputsDto) : getVersion(id, toInputsDto);

    if (!item) {
      sendError(
        res,
        404,
        isJob ? 'عملية التوليد غير موجودة.' : 'نسخة الجدول الدراسي غير موجودة.',
        isJob ? 'Generation not found.' : 'Timetable version not found.'
      );
      return;
    }

    sendOk(res, 'تم بنجاح.', 'Done.', item);
    return;
  }


  // POST   /api/timetable/versions/31/publish   POST /…/31/clone
  // PUT    /api/timetable/versions/31/swap      PUT  /…/31/locks
  // DELETE /api/timetable/versions/31
  const actionMatch = pathname.match(/^\/api\/timetable\/versions\/(\d+)(?:\/(\w+))?$/);
  const action = actionMatch && VERSION_ACTIONS[`${req.method} ${actionMatch[2] ?? ''}`];

  if (action) {
    await handleVersionAction(req, res, Number(actionMatch[1]), action);
    return;
  }


  const isJobs = pathname === '/api/timetable/jobs';
  const isPeriods = pathname === '/api/timetable/inputs/periods';
  const isClassDays = pathname === '/api/timetable/inputs/class-days';
  const isRequirements = pathname === '/api/timetable/inputs/requirements';

  const isSave = req.method === 'PUT' && (isPeriods || isClassDays || isRequirements);

  if (!isSave && !(req.method === 'POST' && isJobs)) {
    sendError(res, 404, 'المسار غير موجود.', 'Endpoint not found.');
    return;
  }


  let body;

  try {
    body = await readBody(req);
  } catch {
    sendError(res, 400, 'الطلب غير صالح.', 'Invalid request body.');
    return;
  }

  const term = academicTerms.find(t => t.academicTermId === body.academicTermId);

  if (!term) {
    sendError(res, 400, 'الفصل الأكاديمي غير موجود.', 'Academic term not found.');
    return;
  }

  // POST /api/timetable/jobs
  if (isJobs) {

    const options = body.options ?? 3;

    if (!isWholeNumber(options, 1, 3)) {
      sendValidationError(res, 'options must be from 1 to 3.');
      return;
    }

    if (!term.isActive) {
      sendError(
        res,
        400,
        'الفصل الأكاديمي غير نشط، ولا يمكن توليد جدول دراسي له.',
        'This academic term is inactive, so a timetable cannot be generated for it.'
      );
      return;
    }

    const { errorCount } = getReadiness(toInputsDto(term.academicTermId));

    if (errorCount > 0) {
      sendError(
        res,
        400,
        `المدخلات غير جاهزة لتوليد الجدول. عدد المشاكل: ${errorCount}. راجع فحص الجاهزية.`,
        `The inputs are not ready to generate a timetable. Problems: ${errorCount}. Check the readiness.`
      );
      return;
    }

    if (body.fromVersionId) {

      const source = getVersion(body.fromVersionId, toInputsDto);

      if (!source) {
        sendError(res, 400, `المسودة رقم ${body.fromVersionId} غير موجودة.`, `Draft ${body.fromVersionId} was not found.`);
        return;
      }

      if (source.status !== 1) {
        sendError(res, 400, 'يمكن أخذ الدروس المثبّتة من مسودة فقط.', 'Locked lessons can only be taken from a draft.');
        return;
      }
    }

    sendJson(res, 202, {
      success: true,
      messageAr: 'بدأ التوليد.',
      messageEn: 'The generation has started.',
      data: createJob(term.academicTermId, options, toInputsDto, body.fromVersionId)
    });
    return;
  }

  if (!term.isActive) {
    sendError(
      res,
      400,
      'الفصل الأكاديمي غير نشط، ولا يمكن تعديل مدخلات الجدول الدراسي فيه.',
      'This academic term is inactive, so its timetable inputs cannot be changed.'
    );
    return;
  }


  // PUT /api/timetable/inputs/periods
  if (isPeriods) {

    if (!Array.isArray(body.periods)) {
      sendValidationError(res, 'periods is required.');
      return;
    }

    // "08:00" without seconds is not a time for the backend.
    const isTime = value => /^\d{2}:\d{2}:\d{2}$/.test(value || '');

    if (body.periods.some(p => !isWholeNumber(p.periodNumber, 1, 12))) {
      sendValidationError(res, 'periodNumber must be from 1 to 12.');
      return;
    }

    if (body.periods.some(p => !isTime(p.startTime) || !isTime(p.endTime))) {
      sendValidationError(res, 'startTime is required.');
      return;
    }

    const error = findPeriodsError(body.periods);

    if (error) {
      sendError(res, 400, error[0], error[1]);
      return;
    }

    timetableInputs[term.academicTermId] = {
      ...getStored(term.academicTermId),
      periods: body.periods
    };

    sendOk(res, 'تم حفظ أوقات الحصص بنجاح.', 'The periods were saved successfully.', null);
    return;
  }


  // PUT /api/timetable/inputs/requirements
  if (isRequirements) {

    const { classId, requirements } = body;

    if (!classId) {
      sendValidationError(res, 'classId is required.');
      return;
    }

    if (!Array.isArray(requirements)) {
      sendValidationError(res, 'requirements is required (send [] to clear the class).');
      return;
    }

    if (requirements.some(r => !isWholeNumber(r.weeklyPeriods, 1, 84))) {
      sendValidationError(res, 'weeklyPeriods must be from 1 to 84.');
      return;
    }

    if (requirements.some(r => !isWholeNumber(r.doubleLessons, 0, 42))) {
      sendValidationError(res, 'doubleLessons must be from 0 to 42.');
      return;
    }

    const error = findRequirementsError(term.academicTermId, classId, requirements);

    if (error) {
      sendError(res, 400, error[0], error[1]);
      return;
    }

    const stored = getStored(term.academicTermId);

    // Only this class is replaced.
    const otherClasses = stored.requirements.filter(r =>
      subjectPlans.find(p => p.subjectPlanId === r.subjectPlanId)?.classId !== classId
    );

    timetableInputs[term.academicTermId] = {
      ...stored,
      requirements: [...otherClasses, ...requirements]
    };

    sendOk(res, 'تم حفظ الحصص الأسبوعية بنجاح.', 'The weekly periods were saved successfully.', null);
    return;
  }


  // PUT /api/timetable/inputs/class-days
  if (!Array.isArray(body.days)) {
    sendValidationError(res, 'days is required (send [] for no classes).');
    return;
  }

  if (body.days.some(d => !isWholeNumber(d.dayOfWeek, 0, 6))) {
    sendValidationError(res, 'dayOfWeek must be from 0 (Sunday) to 6 (Saturday).');
    return;
  }

  if (body.days.some(d => !isWholeNumber(d.lastPeriod, 1, 12))) {
    sendValidationError(res, 'lastPeriod must be from 1 to 12.');
    return;
  }

  const error = findClassDaysError(body.days);

  if (error) {
    sendError(res, 400, error[0], error[1]);
    return;
  }

  timetableInputs[term.academicTermId] = {
    ...getStored(term.academicTermId),
    classDays: body.days
  };

  sendOk(res, 'تم حفظ أيام الدوام بنجاح.', 'The school days were saved successfully.', null);
}


// true = the current term has a published timetable when the mock starts.
// false = none, to see "The timetable is not available yet" in every role.
const PUBLISH_AT_START = true;

const startTerm = academicTerms.find(term => term.isCurrent);

if (PUBLISH_AT_START && startTerm) {

  // Two in the current term: the first one is "published before" now.
  publishAtStart(startTerm, toInputsDto, 40);
  publishAtStart(startTerm, toInputsDto);

  // One in the term before, as if it was the current term then.
  const lastTerm = academicTerms.find(term => term.academicTermId === 4);

  publishAtStart({ ...lastTerm, isCurrent: true }, toInputsDto, 200);
  unpublish(lastTerm.academicTermId);
}


module.exports = timetableRoutes;
