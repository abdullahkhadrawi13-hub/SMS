const users = require('../data/users');
const students = require('../data/students');
const teachers = require('../data/teachers');
const { parents } = require('../data/parents');


// =====================================================
// Settings
// =====================================================

// The real request takes about a second (password hashing is slow on purpose).
// 1000 shows the loading state on the button; 0 = no delay.
const DELAY_MS = 1000;

// 5 wrong admin passwords -> 429 for 5 minutes.
const MAX_WRONG_PASSWORDS = 5;
const LOCK_MINUTES = 5;

const ADMIN_ROLE = 0;


// =====================================================
// RULES (SMS API Reference - section 3)
// =====================================================
//
// POST /api/users/{userId}/reset-password
//   Body: { "adminPassword": "...", "temporaryPassword": "..." }
//
// 1. Admin only. No token: 401. Any other role: 403.
// 2. temporaryPassword must be 8 to 100 characters: 400 (validation).
// 3. adminPassword missing: 400 "Admin password is required.".
//    Wrong: 400 "Admin password is incorrect." (never 401), nothing changes.
//    5 wrong: 429 "Too many failed login attempts. Try again in 5 minutes.".
// 4. Unknown user: 404.
// 5. Success: 200 with data: null. The user's mustChangePassword becomes
//    true, and their old token stops working (they must log in again).
//
// =====================================================
// ASSUMPTIONS
// These rules are not taken from the real backend.
// =====================================================
//
// 1. The real backend shares the wrong-password counter between the login,
//    the rollover and this endpoint. The mock keeps its own counter here
//    (per Admin), reset when the mock restarts.
// 2. The users of data/users.js and data/login-accounts.js can log in to the
//    mock, so they get the new password and a new token. For someone added in
//    the app after the start, only mustChangePassword is updated.
// 3. Order of the checks: the body first (temporary password length, like
//    the real API's validation), then the Admin password, then the user.
//
// =====================================================


// { adminUserId: { wrong: 2, lockedUntil: 0 } } — in memory only.
const wrongAttempts = new Map();


function sendJson(res, statusCode, body) {

  setTimeout(() => {
    res.writeHead(statusCode);
    res.end(JSON.stringify(body));
  }, DELAY_MS);
}

function sendError(res, statusCode, messageAr, messageEn, data = null) {
  sendJson(res, statusCode, {
    success: false,
    messageAr,
    messageEn,
    data
  });
}

function getCurrentUser(req) {

  const header = req.headers.authorization || '';

  const token = header.startsWith('Bearer ')
    ? header.slice('Bearer '.length)
    : '';

  return users.find(user => user.token === token) || null;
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

    req.on('error', reject);
  });
}


// Every record that belongs to this account
// (the login user, and the student / teacher / parent row).
function findAccountRecords(userId) {

  return [
    ...users,
    ...students,
    ...teachers,
    ...parents
  ].filter(record => record.userId === userId);
}


// =====================================================
// POST /api/users/{userId}/reset-password
// =====================================================

async function resetPassword(req, res, userId) {

  const currentUser = getCurrentUser(req);

  if (!currentUser || !currentUser.isActive) {
    sendError(res, 401, 'يجب تسجيل الدخول.', 'You must log in.');
    return;
  }

  if (currentUser.role !== ADMIN_ROLE) {
    sendError(res, 403, 'ليس لديك صلاحية.', 'You do not have permission.');
    return;
  }

  let body;

  try {
    body = await readBody(req);
  } catch {
    sendError(res, 400, 'الطلب غير صالح.', 'Invalid request body.');
    return;
  }

  // ----- The temporary password -----

  const temporaryPassword = String(body.temporaryPassword ?? '').trim();

  if (temporaryPassword.length < 8 || temporaryPassword.length > 100) {
    sendError(
      res, 400,
      'فشل التحقق: يجب أن تكون كلمة المرور المؤقتة من 8 إلى 100 حرف.',
      'Validation failed: Temporary password must be between 8 and 100 characters.',
      ['Temporary password must be between 8 and 100 characters.']
    );
    return;
  }

  // ----- The Admin's password -----

  const attempts =
    wrongAttempts.get(currentUser.userId) ?? { wrong: 0, lockedUntil: 0 };

  if (attempts.lockedUntil > Date.now()) {
    sendError(
      res, 429,
      'محاولات تسجيل دخول فاشلة كثيرة. حاول مرة أخرى بعد 5 دقائق.',
      'Too many failed login attempts. Try again in 5 minutes.'
    );
    return;
  }

  // The lock is over: count again from zero.
  if (attempts.lockedUntil) {
    attempts.wrong = 0;
    attempts.lockedUntil = 0;
  }

  const adminPassword = String(body.adminPassword ?? '');

  if (!adminPassword) {
    sendError(res, 400, 'كلمة مرور المسؤول مطلوبة.', 'Admin password is required.');
    return;
  }

  if (adminPassword !== currentUser.password) {

    attempts.wrong += 1;

    if (attempts.wrong >= MAX_WRONG_PASSWORDS) {
      attempts.lockedUntil = Date.now() + LOCK_MINUTES * 60 * 1000;
      wrongAttempts.set(currentUser.userId, attempts);

      sendError(
        res, 429,
        'محاولات تسجيل دخول فاشلة كثيرة. حاول مرة أخرى بعد 5 دقائق.',
        'Too many failed login attempts. Try again in 5 minutes.'
      );
      return;
    }

    wrongAttempts.set(currentUser.userId, attempts);

    sendError(res, 400, 'كلمة مرور المسؤول غير صحيحة.', 'Admin password is incorrect.');
    return;
  }

  wrongAttempts.delete(currentUser.userId);

  // ----- The user -----

  const records = findAccountRecords(userId);

  if (records.length === 0) {
    sendError(res, 404, 'المستخدم غير موجود.', 'User not found.');
    return;
  }

  for (const record of records) {

    record.mustChangePassword = true;

    // Only the login users have a password and a token in the mock.
    if (users.includes(record)) {
      record.password = temporaryPassword;

      // A new token: the old one stops working, like the real API.
      record.token = `mock-${record.loginId}-token-${Date.now()}`;
    }
  }

  sendJson(res, 200, {
    success: true,
    messageAr: 'تمت إعادة تعيين كلمة المرور.',
    messageEn: 'The password was reset.',
    data: null
  });
}


// =====================================================
// The accounts (SMS API Reference - section 3). Admin only.
//
// GET  /api/users?pageNumber=&pageSize=&search=&role=&isActive=
// GET  /api/users/{userId}
// PUT  /api/users/{userId}
// PUT  /api/users/{userId}/status?isActive=   (400 on your own account)
// POST /api/auth/createUser                   (role 0 or 1 only)
//
// Things to try (Settings > Admin accounts):
// - Add an account, then sign in with it: it asks for a new password.
// - Use the login ID "assistant" again: the field turns red.
// - Deactivate "assistant": they cannot sign in any more.
// =====================================================

const ASSISTANT_ROLE = 1;

const NAME_FIELDS = [
  'firstNameAr', 'fatherNameAr', 'grandFatherNameAr', 'familyNameAr',
  'firstNameEn', 'fatherNameEn', 'grandFatherNameEn', 'familyNameEn'
];

const EDITABLE_FIELDS = [...NAME_FIELDS, 'loginId', 'phoneNumber'];

// Without the reset password's delay.
function answer(res, statusCode, messageAr, messageEn, data = null) {
  res.writeHead(statusCode);
  res.end(JSON.stringify({ success: statusCode < 400, messageAr, messageEn, data }));
}

// The user as the real API returns it (no password and no token).
function toUserDto(user) {

  const dto = {};

  for (const field of ['userId', ...EDITABLE_FIELDS, 'role', 'isActive', 'mustChangePassword']) {
    dto[field] = user[field];
  }

  return dto;
}

function getUsers(res, params) {

  const pageNumber = Number(params.get('pageNumber') ?? 1);
  const pageSize = Number(params.get('pageSize') ?? 10);

  // Unlike the other lists, this one refuses wrong values.
  if (!(pageNumber >= 1) || !(pageSize >= 1 && pageSize <= 100)) {
    answer(res, 400, 'رقم الصفحة أو حجمها غير صالح.', 'Invalid page number or page size.');
    return;
  }

  const role = params.get('role');
  const isActive = params.get('isActive');
  const words = (params.get('search') ?? '').toLowerCase().split(/\s+/).filter(Boolean);

  const found = users.filter(user =>
    (role === null || user.role === Number(role)) &&
    (isActive === null || String(user.isActive) === isActive) &&
    words.every(word =>
      [user.loginId, ...NAME_FIELDS.map(field => user[field])]
        .some(value => String(value).toLowerCase().includes(word))
    )
  );

  answer(res, 200, 'تم جلب المستخدمين بنجاح.', 'Users retrieved successfully.', {
    items: found.slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map(toUserDto),
    totalCount: found.length,
    pageNumber,
    pageSize,
    totalPages: Math.ceil(found.length / pageSize)
  });
}

const isMissing = (body, fields) =>
  fields.some(field => !String(body[field] ?? '').trim());

function sendMissing(res) {
  answer(
    res, 400,
    'فشل التحقق من صحة البيانات: جميع الحقول مطلوبة.',
    'Validation failed: every field is required.'
  );
}

async function createUser(req, res) {

  const body = await readBody(req);

  if (isMissing(body, [...EDITABLE_FIELDS, 'temporaryPassword'])) {
    sendMissing(res);
    return;
  }

  if (body.role !== ADMIN_ROLE && body.role !== ASSISTANT_ROLE) {
    answer(
      res, 400,
      'هذا الرابط ينشئ حساب مدير أو مساعد مدير فقط.',
      'Only an Admin or an AssistantPrincipal can be created here. Use /api/teachers or /api/students.'
    );
    return;
  }

  if (users.some(user => user.loginId === body.loginId)) {
    answer(res, 400, 'اسم المستخدم موجود بالفعل.', 'Login ID already exists.');
    return;
  }

  const user = {
    userId: Math.max(...users.map(item => item.userId)) + 1,
    role: body.role,
    password: body.temporaryPassword,
    mustChangePassword: true,
    isActive: true,
    token: `mock-${body.loginId}-token`
  };

  for (const field of EDITABLE_FIELDS) {
    user[field] = body[field];
  }

  users.push(user);

  answer(res, 200, 'تم إنشاء المستخدم بنجاح.', 'User created successfully.');
}

async function updateUser(req, res, user) {

  const body = await readBody(req);

  if (isMissing(body, EDITABLE_FIELDS)) {
    sendMissing(res);
    return;
  }

  if (users.some(item => item !== user && item.loginId === body.loginId)) {
    answer(
      res, 400,
      'اسم المستخدم هذا مستخدم من قبل مستخدم آخر.',
      'This login ID is already used by another user.'
    );
    return;
  }

  for (const field of EDITABLE_FIELDS) {
    user[field] = body[field];
  }

  answer(res, 200, 'تم تعديل المستخدم بنجاح.', 'User updated successfully.', toUserDto(user));
}

function updateStatus(res, user, currentUser, isActive) {

  if (user === currentUser && !isActive) {
    answer(res, 400, 'لا يمكنك تعطيل حسابك.', 'You cannot deactivate your own account.');
    return;
  }

  user.isActive = isActive;

  answer(
    res, 200,
    isActive ? 'تم تفعيل المستخدم بنجاح.' : 'تم تعطيل المستخدم بنجاح.',
    isActive ? 'User activated successfully.' : 'User deactivated successfully.',
    toUserDto(user)
  );
}

function accountRoutes(req, res, url) {

  const pathname = url.pathname.toLowerCase();
  const isCreate = req.method === 'POST' && pathname === '/api/auth/createuser';
  const match = pathname.match(/^\/api\/users(?:\/(\d+)(\/status)?)?$/);

  if (!isCreate && !(match && (req.method === 'GET' || req.method === 'PUT'))) {
    return false;
  }

  const currentUser = getCurrentUser(req);

  if (!currentUser || !currentUser.isActive) {
    answer(res, 401, 'يجب تسجيل الدخول.', 'You must log in.');
    return true;
  }

  if (currentUser.role !== ADMIN_ROLE) {
    answer(res, 403, 'ليس لديك صلاحية.', 'You do not have permission.');
    return true;
  }

  const invalidBody = () =>
    answer(res, 400, 'الطلب غير صالح.', 'Invalid request body.');

  if (isCreate) {
    createUser(req, res).catch(invalidBody);
    return true;
  }

  const [, userId, status] = match;

  if (!userId) {
    getUsers(res, url.searchParams);
    return true;
  }

  const user = users.find(item => item.userId === Number(userId));

  if (!user) {
    answer(res, 404, 'المستخدم غير موجود.', 'User not found.');
  } else if (req.method === 'GET') {
    answer(res, 200, 'تم جلب المستخدم بنجاح.', 'User retrieved successfully.', toUserDto(user));
  } else if (status) {
    updateStatus(res, user, currentUser, url.searchParams.get('isActive') === 'true');
  } else {
    updateUser(req, res, user).catch(invalidBody);
  }

  return true;
}


// =====================================================
// Router
// =====================================================

function usersRoutes(req, res) {

  const url = new URL(req.url, 'http://localhost');

  const match = url.pathname
    .toLowerCase()
    .match(/^\/api\/users\/(\d+)\/reset-password$/);

  if (req.method === 'POST' && match) {
    resetPassword(req, res, Number(match[1]));
    return true;
  }

  return accountRoutes(req, res, url);
}

module.exports = usersRoutes;
