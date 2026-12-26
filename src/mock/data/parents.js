// Parents (API Reference, section 14).
//
// A parent account is a user with role 4 (Parent).
// The links between parents and students are kept in "parentStudents"
// (one row per link), like the ParentStudents table in the backend.
//
// relationship: 0 Father, 1 Mother, 2 Guardian.
// A student has at most one father and one mother; guardians have no limit.
//
// Things to try (Parents page):
// - Parent 1 is the "parent" login of data/users.js (mock-parent-token).
// - Phone 0792222333 (parent 2): type it in the add form to see
//   the "a parent is already registered with this number" notice.
// - Student 2 already has a father (parent 2) and a mother (parent 1):
//   both buttons are disabled when you link him to someone else.
// - Student 7 is graduated (studentStatus 2), student 13 is graduated
//   and deactivated.
// - Parent 5 is deactivated and has no children.
// - Parents 15 and more: made from the students' names (end of the file).
//   Some have two children, and about 1 student in 6 has no parent at all
//   (to see "no linked parent" in the absentees tab).
// - The families of students 200 and more: some have three children, some
//   have a guardian only, and about 1 family in 15 has a deactivated account.

const { exampleNumber, examplePick } = require('./example-values');
const students = require('./students');

const NAME_PARTS = {
  ar: ['محمود', 'سامر', 'وليد', 'عمر', 'باسل', 'زياد', 'فادي', 'رامي'],
  en: ['Mahmoud', 'Samer', 'Waleed', 'Omar', 'Basel', 'Ziad', 'Fadi', 'Rami']
};


const parents = [
  {
    parentId: 1,
    userId: 5,

    firstNameAr: 'سارة',
    fatherNameAr: 'خالد',
    grandFatherNameAr: 'محمود',
    familyNameAr: 'علي',

    firstNameEn: 'Sarah',
    fatherNameEn: 'Khaled',
    grandFatherNameEn: 'Mahmoud',
    familyNameEn: 'Ali',

    loginId: 'parent',
    phoneNumber: '0790000004',

    isActive: true,
    mustChangePassword: false,

    role: 4
  },

  {
    parentId: 2,
    userId: 201,

    firstNameAr: 'خالد',
    fatherNameAr: 'محمود',
    grandFatherNameAr: 'سعيد',
    familyNameAr: 'علي',

    firstNameEn: 'Khaled',
    fatherNameEn: 'Mahmoud',
    grandFatherNameEn: 'Saeed',
    familyNameEn: 'Ali',

    loginId: 'khaled.k',
    phoneNumber: '0792222333',

    isActive: true,
    mustChangePassword: false,

    role: 4
  },

  {
    parentId: 3,
    userId: 202,

    firstNameAr: 'منى',
    fatherNameAr: 'يوسف',
    grandFatherNameAr: 'حسن',
    familyNameAr: 'العمري',

    firstNameEn: 'Mona',
    fatherNameEn: 'Yousef',
    grandFatherNameEn: 'Hasan',
    familyNameEn: 'Al-Omari',

    loginId: 'mona.o',
    phoneNumber: '0785550147',

    isActive: true,
    mustChangePassword: true,

    role: 4
  },

  {
    parentId: 4,
    userId: 203,

    firstNameAr: 'رنا',
    fatherNameAr: 'سامي',
    grandFatherNameAr: 'فؤاد',
    familyNameAr: 'الحوراني',

    firstNameEn: 'Rana',
    fatherNameEn: 'Sami',
    grandFatherNameEn: 'Fouad',
    familyNameEn: 'Al-Hourani',

    loginId: 'rana.h',
    phoneNumber: '0779023118',

    isActive: true,
    mustChangePassword: false,

    role: 4
  },

  {
    parentId: 5,
    userId: 204,

    firstNameAr: 'إبراهيم',
    fatherNameAr: 'سالم',
    grandFatherNameAr: 'عيد',
    familyNameAr: 'الزعبي',

    firstNameEn: 'Ibrahim',
    fatherNameEn: 'Salem',
    grandFatherNameEn: 'Eid',
    familyNameEn: 'Al-Zoubi',

    loginId: 'ibrahim.z',
    phoneNumber: '0776601239',

    isActive: false,
    mustChangePassword: true,

    role: 4
  },

  {
    parentId: 6,
    userId: 205,

    firstNameAr: 'محمد',
    fatherNameAr: 'يوسف',
    grandFatherNameAr: 'حسن',
    familyNameAr: 'العمري',

    firstNameEn: 'Mohammad',
    fatherNameEn: 'Yousef',
    grandFatherNameEn: 'Hasan',
    familyNameEn: 'Al-Omari',

    loginId: 'mohammad.o',
    phoneNumber: '0795512870',

    isActive: true,
    mustChangePassword: false,

    role: 4
  }
];


// More parents (7 to 14), so the list has a second page.
// Each one is the father of one student (students 20 to 27).
for (let i = 0; i < NAME_PARTS.ar.length; i++) {

  const parentId = 7 + i;

  parents.push({
    parentId,
    userId: 200 + parentId,

    firstNameAr: NAME_PARTS.ar[i],
    fatherNameAr: 'أحمد',
    grandFatherNameAr: 'محمد',
    familyNameAr: 'العبداللات',

    firstNameEn: NAME_PARTS.en[i],
    fatherNameEn: 'Ahmad',
    grandFatherNameEn: 'Mohammad',
    familyNameEn: 'Al-Abdallat',

    loginId: `parent${String(parentId).padStart(3, '0')}`,
    phoneNumber: `07955${String(parentId).padStart(5, '0')}`,

    isActive: true,
    mustChangePassword: false,

    role: 4
  });
}


// The links (ParentStudents): parentId + studentId + relationship.
const parentStudents = [
  { parentId: 1, studentId: 2, relationship: 1 },
  { parentId: 1, studentId: 8, relationship: 1 },

  { parentId: 2, studentId: 2, relationship: 0 },
  { parentId: 2, studentId: 7, relationship: 0 },

  { parentId: 3, studentId: 3, relationship: 1 },
  { parentId: 3, studentId: 4, relationship: 1 },
  { parentId: 3, studentId: 5, relationship: 1 },

  { parentId: 4, studentId: 13, relationship: 2 },

  { parentId: 6, studentId: 5, relationship: 0 }
];

for (let i = 0; i < NAME_PARTS.ar.length; i++) {
  parentStudents.push({
    parentId: 7 + i,
    studentId: 20 + i,
    relationship: 0
  });
}


// =====================================================
// Parents of the other students (parents 15 and more)
// =====================================================
//
// The father takes his name from the student's own names, so students with
// the same father, grandfather and family name share one father account.
// About 1 student in 6 stays without a parent, and about half of the
// others have a mother too.

const MOTHER_NAMES = [
  ['هناء', 'Hanaa'], ['سميرة', 'Samira'], ['عبير', 'Abeer'], ['رانيا', 'Rania'],
  ['أمل', 'Amal'], ['نسرين', 'Nisreen'], ['سوسن', 'Sawsan'], ['ختام', 'Khitam']
];

// A guardian (an uncle), when neither the father nor the mother has an account.
const GUARDIAN_NAMES = [
  ['منير', 'Munir'], ['غسان', 'Ghassan'], ['عصام', 'Issam'], ['ناصر', 'Nasser']
];

// "father|grandfather|family" → { fatherId, motherId, guardianId } (null = no account)
const families = new Map();

function addParent(names) {

  const parentId = parents.length + 1;

  parents.push({
    parentId,
    userId: 200 + parentId,

    firstNameAr: names[0][0],
    fatherNameAr: names[1][0],
    grandFatherNameAr: names[2][0],
    familyNameAr: names[3][0],

    firstNameEn: names[0][1],
    fatherNameEn: names[1][1],
    grandFatherNameEn: names[2][1],
    familyNameEn: names[3][1],

    loginId: `parent${String(parentId).padStart(3, '0')}`,
    phoneNumber: `07755${String(parentId).padStart(5, '0')}`,

    isActive: true,
    mustChangePassword: false,

    role: 4
  });

  return parentId;
}

function addFamily(student, key) {

  if (exampleNumber('no parent', key) < 1 / 6) {

    const hasGuardian = student.studentId >= 200 && exampleNumber('guardian', key) < 0.4;

    return {
      fatherId: null,
      motherId: null,
      guardianId: hasGuardian
        ? addParent([
            examplePick(GUARDIAN_NAMES, 'guardian name', key),
            [student.grandFatherNameAr, student.grandFatherNameEn],
            ['سالم', 'Salem'],
            [student.familyNameAr, student.familyNameEn]
          ])
        : null
    };
  }

  const father = [student.fatherNameAr, student.fatherNameEn];
  const grandFather = [student.grandFatherNameAr, student.grandFatherNameEn];
  const family = [student.familyNameAr, student.familyNameEn];

  const fatherId = addParent([father, grandFather, ['سالم', 'Salem'], family]);

  const motherId = exampleNumber('mother', key) < 0.5
    ? addParent([
        examplePick(MOTHER_NAMES, 'mother name', key),
        ['يوسف', 'Yousef'],
        ['حسين', 'Hussein'],
        family
      ])
    : null;

  // The families of the new students: some accounts are deactivated.
  if (student.studentId >= 200 && exampleNumber('inactive parent', key) < 1 / 15) {
    parents.find(p => p.parentId === fatherId).isActive = false;
  }

  return { fatherId, motherId };
}

const linkedStudents = new Set(parentStudents.map(link => link.studentId));

for (const student of students) {

  if (linkedStudents.has(student.studentId)) {
    continue;
  }

  const key = [student.fatherNameEn, student.grandFatherNameEn, student.familyNameEn].join('|');

  if (!families.has(key)) {
    families.set(key, addFamily(student, key));
  }

  const { fatherId, motherId, guardianId } = families.get(key);

  if (fatherId) {
    parentStudents.push({ parentId: fatherId, studentId: student.studentId, relationship: 0 });
  }

  if (motherId) {
    parentStudents.push({ parentId: motherId, studentId: student.studentId, relationship: 1 });
  }

  if (guardianId) {
    parentStudents.push({ parentId: guardianId, studentId: student.studentId, relationship: 2 });
  }
}


module.exports = {
  parents,
  parentStudents
};
