// =====================================================
// Login accounts of the students, teachers and parents
// =====================================================
//
// data/users.js has the main accounts (admin, assistant, teacher, officer,
// teacher2, student, parent, newuser). This file adds a login for everyone
// else in the lists, so any student, teacher or parent can be tried:
//
//   login ID: the one shown in the list, password: 123
//
// Things to try:
// - student015: class 2 / C, an inactive section. student200 and more: the
//   other classes.
// - student310: withdrawn. student330: transferred. student430: graduated.
// - student270: a deactivated account → "Invalid login ID or password.".
// - teacher002: a temporary password → the first login screen.
// - teacher009: Arabic in class 3. teacher022: a teacher with no classes.
// - rana.h: the guardian of a graduated student. ibrahim.z: deactivated.
//
// An account follows its row: deactivating a student in the Students page
// stops the login too. An account added in the app cannot log in, as before.

const users = require('./users');
const students = require('./students');
const teachers = require('./teachers');
const { parents } = require('./parents');

const PASSWORD = '123';

const NAME_FIELDS = [
  'firstNameAr', 'fatherNameAr', 'grandFatherNameAr', 'familyNameAr',
  'firstNameEn', 'fatherNameEn', 'grandFatherNameEn', 'familyNameEn'
];

// These fields are read from the row every time (and saved in it).
const SHARED_FIELDS = [...NAME_FIELDS, 'loginId', 'phoneNumber', 'isActive', 'mustChangePassword'];

function toAccount(row) {

  const account = {
    userId: row.userId,
    role: row.role,
    password: PASSWORD,
    token: `mock-${row.loginId}-token`
  };

  for (const field of SHARED_FIELDS) {
    Object.defineProperty(account, field, {
      enumerable: true,
      get: () => row[field],
      set: value => { row[field] = value; }
    });
  }

  return account;
}

const existingIds = new Set(users.map(user => user.userId));

users.push(
  ...[...teachers, ...students, ...parents]
    .filter(row => !existingIds.has(row.userId))
    .map(toAccount)
);
