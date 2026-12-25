const { examplePick } = require('./example-values');

const students = [
  {
    studentId: 1,
    studentNumber: 'STU001',

    userId: 10,

    firstNameAr: 'محمد',
    fatherNameAr: 'أحمد',
    grandFatherNameAr: 'علي',
    familyNameAr: 'حسن',

    firstNameEn: 'Mohammad',
    fatherNameEn: 'Ahmad',
    grandFatherNameEn: 'Ali',
    familyNameEn: 'Hassan',

    loginId: 'student001',
    phoneNumber: '0791111111',

    isActive: false,
    mustChangePassword: true,

    classId: 1,
    sectionId: 1,

    // 0 Active, 1 Inactive, 2 Graduated, 3 Transferred (separate from isActive).
    studentStatus: 0,

    role: 3
  }
];

// =====================================================
// The other students
// =====================================================
//
// Students 2 to 73 go around the classes and their sections (2 → class 1 / A,
// 3 → class 2 / A...). Students 74 to 199 fill the active sections, so every
// active section has 12 to 14 students.
//
// Families (the father comes from data/parents.js for the linked ones):
// - Student 2 is the "student" login (Omar Khaled), and student 8 is his
//   sister: both are children of the "parent" login. Student 7 is their
//   graduated brother.
// - Every 7th student from 74 on has the same father as the student before,
//   so some parents have two children.
// The names are the same after every restart (data/example-values.js).

const LAST_STUDENT_ID = 199;

const classSections = {
  1: [1, 2, 3],
  2: [4, 5, 6],
  3: [7, 8, 9],
  4: [10, 11, 12],
  5: [13, 14],
  6: [15, 16]
};

// The active sections: [ classId, sectionId ] (data/sections.js)
const ACTIVE_SECTIONS = [
  [1, 1], [1, 2], [1, 3],
  [2, 4], [2, 5],
  [3, 7], [3, 8], [3, 9],
  [4, 10], [4, 11],
  [5, 13], [5, 14],
  [6, 15], [6, 16]
];

// [ Arabic, English ]
const FIRST_NAMES = [
  ['آدم', 'Adam'], ['ليان', 'Layan'], ['يزن', 'Yazan'], ['جنى', 'Jana'],
  ['كريم', 'Kareem'], ['سلمى', 'Salma'], ['حمزة', 'Hamza'], ['تالا', 'Tala'],
  ['أمير', 'Ameer'], ['لين', 'Leen'], ['ريان', 'Rayan'], ['مريم', 'Mariam'],
  ['قيس', 'Qais'], ['فرح', 'Farah'], ['عبدالرحمن', 'Abdulrahman'], ['ميرا', 'Mira'],
  ['بشار', 'Bashar'], ['شهد', 'Shahd'], ['مالك', 'Malek'], ['دانة', 'Danah'],
  ['إياد', 'Eyad'], ['رهف', 'Rahaf'], ['معاذ', 'Moath'], ['غنى', 'Ghina'],
  ['صهيب', 'Suhaib'], ['زينة', 'Zeina'], ['ليث', 'Laith'], ['نور', 'Noor']
];

const FATHER_NAMES = [
  ['أحمد', 'Ahmad'], ['محمد', 'Mohammad'], ['خالد', 'Khaled'], ['إبراهيم', 'Ibrahim'],
  ['ماهر', 'Maher'], ['نضال', 'Nidal'], ['هيثم', 'Haitham'], ['عماد', 'Imad'],
  ['رائد', 'Raed'], ['بلال', 'Bilal'], ['جهاد', 'Jihad'], ['حسام', 'Hussam'],
  ['مروان', 'Marwan'], ['سائد', 'Saed'], ['أيمن', 'Ayman'], ['معتز', 'Mutaz']
];

const GRANDFATHER_NAMES = [
  ['سليمان', 'Suleiman'], ['عيسى', 'Issa'], ['موسى', 'Mousa'], ['حسن', 'Hasan'],
  ['مصطفى', 'Mustafa'], ['عبدالكريم', 'Abdulkareem'], ['فايز', 'Fayez'], ['راشد', 'Rashed'],
  ['توفيق', 'Tawfiq'], ['نايف', 'Nayef'], ['صالح', 'Saleh'], ['عبدالله', 'Abdullah']
];

const FAMILY_NAMES = [
  ['الزعبي', 'Al-Zoubi'], ['العمري', 'Al-Omari'], ['المومني', 'Al-Momani'], ['بني هاني', 'Bani Hani'],
  ['الشرمان', 'Al-Sharman'], ['العتوم', 'Al-Atoum'], ['الروسان', 'Al-Rousan'], ['عبيدات', 'Obeidat'],
  ['البطاينة', 'Bataineh'], ['الخصاونة', 'Al-Khasawneh'], ['المصري', 'Al-Masri'], ['الحوراني', 'Al-Hourani'],
  ['القضاة', 'Al-Qudah'], ['الطراونة', 'Al-Tarawneh'], ['السرحان', 'Al-Sarhan'], ['حداد', 'Haddad'],
  ['الخوالدة', 'Al-Khawaldeh'], ['العبادي', 'Al-Abbadi'], ['المجالي', 'Al-Majali'], ['النسور', 'Al-Nsour'],
  ['الدباس', 'Al-Dabbas'], ['الرفاعي', 'Al-Rifai']
];

// The students linked to a parent of data/parents.js:
// studentId → [ first, father, grandfather, family ]
const FIXED_NAMES = {
  2: [['عمر', 'Omar'], ['خالد', 'Khaled'], ['محمود', 'Mahmoud'], ['علي', 'Ali']],
  7: [['يزن', 'Yazan'], ['خالد', 'Khaled'], ['محمود', 'Mahmoud'], ['علي', 'Ali']],
  8: [['ريم', 'Reem'], ['خالد', 'Khaled'], ['محمود', 'Mahmoud'], ['علي', 'Ali']],

  3: [['سامي', 'Sami'], ['محمد', 'Mohammad'], ['يوسف', 'Yousef'], ['العمري', 'Al-Omari']],
  4: [['هلا', 'Hala'], ['محمد', 'Mohammad'], ['يوسف', 'Yousef'], ['العمري', 'Al-Omari']],
  5: [['طارق', 'Tareq'], ['محمد', 'Mohammad'], ['يوسف', 'Yousef'], ['العمري', 'Al-Omari']]
};

// Students 20 to 27: the children of parents 7 to 14, in the same order.
[
  ['محمود', 'Mahmoud'], ['سامر', 'Samer'], ['وليد', 'Waleed'], ['عمر', 'Omar'],
  ['باسل', 'Basel'], ['زياد', 'Ziad'], ['فادي', 'Fadi'], ['رامي', 'Rami']
].forEach((father, index) => {
  FIXED_NAMES[20 + index] = [
    FIRST_NAMES[index],
    father,
    ['أحمد', 'Ahmad'],
    ['العبداللات', 'Al-Abdallat']
  ];
});

let previousNames = null;

function namesOf(studentId) {

  if (FIXED_NAMES[studentId]) {
    return FIXED_NAMES[studentId];
  }

  const first = FIRST_NAMES[studentId % FIRST_NAMES.length];

  // A brother or a sister of the student before.
  if (studentId >= 74 && studentId % 7 === 0) {
    return [first, ...previousNames.slice(1)];
  }

  return [
    first,
    examplePick(FATHER_NAMES, 'father', studentId),
    examplePick(GRANDFATHER_NAMES, 'grandfather', studentId),
    examplePick(FAMILY_NAMES, 'family', studentId)
  ];
}

function placeOf(studentId) {

  if (studentId >= 74) {
    return sectionToFill();
  }

  const classId = ((studentId - 2) % 6) + 1;
  const sections = classSections[classId];

  return [classId, sections[Math.floor((studentId - 2) / 6) % sections.length]];
}

// The active section with the fewest students so far.
function sectionToFill() {

  const count = sectionId => students.filter(s => s.sectionId === sectionId).length;

  return ACTIVE_SECTIONS.reduce((smallest, place) =>
    count(place[1]) < count(smallest[1]) ? place : smallest
  );
}

for (let i = 2; i <= LAST_STUDENT_ID; i++) {

  const [classId, sectionId] = placeOf(i);
  const names = namesOf(i);

  previousNames = names;

  students.push({
    studentId: i,
    studentNumber: `STU${String(i).padStart(3, '0')}`,

    // 500 and more from student 74 on: the teachers have 101, 102...
    // and the parents 201, 202...
    userId: i < 74 ? 10 + i : 500 + i,

    firstNameAr: names[0][0],
    fatherNameAr: names[1][0],
    grandFatherNameAr: names[2][0],
    familyNameAr: names[3][0],

    firstNameEn: names[0][1],
    fatherNameEn: names[1][1],
    grandFatherNameEn: names[2][1],
    familyNameEn: names[3][1],

    loginId: `student${String(i).padStart(3, '0')}`,
    phoneNumber: `079111${String(i).padStart(4, '0')}`,

    isActive: true,
    mustChangePassword: false,

    classId,
    sectionId,

    studentStatus: 0,

    role: 3
  });
}


// Graduated students (API Reference, section 4, studentStatus = 2).
// Both were in the Sixth Grade (the graduation class). Their class and
// section are the ones they graduated from and cannot be changed.
// Things to try (Students page):
// - Student 7: graduated, account still active.
// - Student 13: graduated, account deactivated.
// The edit form shows the class and section read-only, and a PUT that
// changes them answers 400 (only the personal details can change).
const GRADUATED_STUDENTS = [7, 13];

for (const student of students) {
  if (GRADUATED_STUDENTS.includes(student.studentId)) {
    student.studentStatus = 2;
  }
}

students.find(s => s.studentId === 13).isActive = false;

// Withdrawn and transferred students (studentStatus 1 and 3), for the
// "Student status" column. Things to try (Students page):
// - Student 3: withdrawn (منسحب), account still active.
// - Student 5: transferred (منقول), account deactivated.
students.find(s => s.studentId === 3).studentStatus = 1;

students.find(s => s.studentId === 5).studentStatus = 3;
students.find(s => s.studentId === 5).isActive = false;

module.exports = students;