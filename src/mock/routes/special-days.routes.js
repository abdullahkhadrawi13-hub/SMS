const { specialDays, isWeeklyDayOff } = require('../data/special-days');
const schoolSettings = require('../data/school-settings');
const academicTerms = require('../data/academic-terms');
const attendanceRecords = require('../data/attendance');
const users = require('../data/users');

// RULES (SMS API Reference - section 12, "Special days")
//
// 1. GET: every signed-in user. POST and DELETE: Admin only (403).
// 2. A range is at most 60 days, and "to" is not before "from".
// 3. POST: every day must be inside an academic term and not already a
//    special day; an extra school day must be a weekly day off.
//    All or nothing.
// 4. daysWithAttendance: counted for a new holiday and for deleted extra
//    school days, otherwise null.

const ADMIN_ROLE = 0;
const MAX_DAYS = 60;

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode);
  res.end(JSON.stringify(body));
}

function sendError(res, statusCode, messageAr, messageEn) {
  sendJson(res, statusCode, { success: false, messageAr, messageEn, data: null });
}

function getCurrentUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';

  return users.find(user => user.token === token) || null;
}

// Every date from "from" to "to" (YYYY-MM-DD), both included.
function listDates(from, to) {

  const dates = [];
  const [year, month, day] = from.split('-').map(Number);

  for (let i = 0; ; i++) {

    const date = new Date(year, month - 1, day + i);

    const text = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')
    ].join('-');

    if (text > to || i > MAX_DAYS) {
      return dates;
    }

    dates.push(text);
  }
}

// Sends the error and returns null when the range is not valid.
function checkRange(res, from, to, names = ['from', 'to']) {

  const missing = !from ? names[0] : !to ? names[1] : null;

  if (missing) {
    sendError(res, 400,
      `فشل التحقق: ${missing} مطلوب.`,
      `Validation failed: ${missing} is required.`);
    return null;
  }

  if (to < from) {
    sendError(res, 400,
      'لا يمكن أن يكون تاريخ النهاية قبل تاريخ البداية.',
      'The end date cannot be before the start date.');
    return null;
  }

  const dates = listDates(from, to);

  if (dates.length > MAX_DAYS) {
    sendError(res, 400,
      'لا يمكن أن تزيد الفترة على 60 يومًا.',
      'A range cannot be longer than 60 days.');
    return null;
  }

  return dates;
}

function countDaysWithAttendance(dates) {
  return dates.filter(date => attendanceRecords.some(r => r.date === date)).length;
}

function addDays(res, body) {

  const { fromDate, toDate, kind } = body;
  const nameAr = String(body.nameAr || '').trim();
  const nameEn = String(body.nameEn || '').trim();

  const dates = checkRange(res, fromDate, toDate, ['fromDate', 'toDate']);

  if (!dates) {
    return;
  }

  if (kind !== 1 && kind !== 2) {
    sendError(res, 400, 'فشل التحقق: النوع غير صالح.', 'Validation failed: Invalid kind.');
    return;
  }

  if (!nameAr || !nameEn) {
    sendError(res, 400,
      `فشل التحقق: الاسم ${nameAr ? 'بالإنجليزية' : 'بالعربية'} مطلوب.`,
      `Validation failed: Special day name in ${nameAr ? 'English' : 'Arabic'} is required.`);
    return;
  }

  for (const date of dates) {

    const inTerm = academicTerms.some(term =>
      term.startDate.slice(0, 10) <= date && date <= term.endDate.slice(0, 10)
    );

    if (!inTerm) {
      sendError(res, 400,
        `التاريخ ${date} لا يقع ضمن أي فصل دراسي.`,
        `The date ${date} is not inside any academic term.`);
      return;
    }

    if (kind === 2 && !isWeeklyDayOff(date)) {
      sendError(res, 400,
        `التاريخ ${date} ليس عطلة أسبوعية، فلا يمكن أن يكون دوامًا تعويضيًا.`,
        `The date ${date} is not a weekly day off, so it cannot be an extra school day.`);
      return;
    }

    if (specialDays.some(item => item.date === date)) {
      sendError(res, 400,
        `التاريخ ${date} مضاف من قبل.`,
        `The date ${date} is already a special day.`);
      return;
    }
  }

  dates.forEach(date => specialDays.push({ date, kind, nameAr, nameEn }));

  const daysWithAttendance = kind === 1 ? countDaysWithAttendance(dates) : null;

  sendJson(res, 201, {
    success: true,
    messageAr: 'تمت إضافة الأيام بنجاح.'
      + (daysWithAttendance ? ` تنبيه: يوجد حضور مسجّل في ${daysWithAttendance} من هذه الأيام.` : ''),
    messageEn: 'Special days added successfully.'
      + (daysWithAttendance ? ` Warning: ${daysWithAttendance} of these days already have attendance.` : ''),
    data: { addedDays: dates.length, daysWithAttendance }
  });
}

function deleteDays(res, url) {

  const kind = Number(url.searchParams.get('kind'));
  const dates = checkRange(res, url.searchParams.get('from'), url.searchParams.get('to'));

  if (!dates) {
    return;
  }

  if (kind !== 1 && kind !== 2) {
    sendError(res, 400, 'فشل التحقق: النوع مطلوب.', 'Validation failed: kind is required.');
    return;
  }

  const deleted = dates.filter(date =>
    specialDays.some(item => item.date === date && item.kind === kind)
  );

  deleted.forEach(date =>
    specialDays.splice(specialDays.findIndex(item => item.date === date), 1)
  );

  const daysWithAttendance = kind === 2 ? countDaysWithAttendance(deleted) : null;

  sendJson(res, 200, {
    success: true,
    messageAr: 'تم حذف الأيام بنجاح.'
      + (daysWithAttendance ? ` تنبيه: يوجد حضور مسجّل في ${daysWithAttendance} من هذه الأيام.` : ''),
    messageEn: 'Special days deleted successfully.'
      + (daysWithAttendance ? ` Warning: ${daysWithAttendance} of these days already have attendance.` : ''),
    data: { deletedCount: deleted.length, daysWithAttendance }
  });
}


function specialDaysRoutes(req, res) {

  const url = new URL(req.url, `http://${req.headers.host || 'localhost:5253'}`);

  if (url.pathname.toLowerCase() !== '/api/specialdays') {
    return false;
  }

  const user = getCurrentUser(req);

  if (!user) {
    sendError(res, 401, 'يجب تسجيل الدخول.', 'You must log in.');
    return true;
  }

  if (req.method === 'GET') {

    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');

    if (checkRange(res, from, to)) {
      sendJson(res, 200, {
        success: true,
        messageAr: 'تم جلب الأيام الخاصة بنجاح.',
        messageEn: 'Special days retrieved successfully.',
        data: {
          weeklyDaysOff: schoolSettings.school.weeklyDaysOff,
          days: specialDays
            .filter(item => from <= item.date && item.date <= to)
            .sort((a, b) => a.date.localeCompare(b.date))
        }
      });
    }

    return true;
  }

  if (user.role !== ADMIN_ROLE) {
    sendError(res, 403, 'ليست لديك صلاحية.', 'You are not allowed to do this.');
    return true;
  }

  if (req.method === 'DELETE') {
    deleteDays(res, url);
    return true;
  }

  if (req.method === 'POST') {

    let text = '';

    req.on('data', chunk => { text += chunk; });
    req.on('end', () => {

      let body;

      try {
        body = JSON.parse(text || '{}');
      } catch {
        sendError(res, 400, 'بيانات الطلب غير صالحة', 'Invalid request body');
        return;
      }

      addDays(res, body);
    });

    return true;
  }

  return false;
}

module.exports = specialDaysRoutes;
