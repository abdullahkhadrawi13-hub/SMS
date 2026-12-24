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
const { getReadiness, createJob, getJob, getLatestJob, getVersion } = require('./timetable-jobs');


// Delay (in milliseconds) added to every timetable response.
// 0 = no delay. Try 500 or 2000 to see the loading and saving states.
const DELAY_MS = 0;

const ADMIN = 0;
const ASSISTANT_PRINCIPAL = 1;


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
// Not in the mock: locks.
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


async function handleTimetable(req, res, url, pathname) {

  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    sendError(res, 401, 'يجب تسجيل الدخول.', 'You must log in.');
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
  if (req.method === 'GET' && ['/api/timetable/inputs/readiness', '/api/timetable/jobs/latest'].includes(pathname)) {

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
    } else {
      sendOk(res, 'تم جلب آخر توليد.', 'The last generation was retrieved.', getLatestJob(termId, toInputsDto));
    }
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

    sendJson(res, 202, {
      success: true,
      messageAr: 'بدأ التوليد.',
      messageEn: 'The generation has started.',
      data: createJob(term.academicTermId, options, toInputsDto)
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


module.exports = timetableRoutes;
