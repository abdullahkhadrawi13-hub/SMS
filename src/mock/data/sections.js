// The school's sections. A section belongs to a class, not to a term:
// the same sections show in every term.
// studentCount is not stored: routes/sections.routes.js counts the active
// students (data/students.js) every time.
// Sections 6 and 12 are inactive.

const sections = [
  {
    sectionId: 1,
    classId: 1,
    classNameAr: 'الصف الأول',
    classNameEn: 'First Grade',
    sectionAr: 'أ',
    sectionEn: 'A',
    isActive: true
  },
  {
    sectionId: 2,
    classId: 1,
    classNameAr: 'الصف الأول',
    classNameEn: 'First Grade',
    sectionAr: 'ب',
    sectionEn: 'B',
    isActive: true
  },
  {
    sectionId: 3,
    classId: 1,
    classNameAr: 'الصف الأول',
    classNameEn: 'First Grade',
    sectionAr: 'ج',
    sectionEn: 'C',
    isActive: true
  },

  {
    sectionId: 4,
    classId: 2,
    classNameAr: 'الصف الثاني',
    classNameEn: 'Second Grade',
    sectionAr: 'أ',
    sectionEn: 'A',
    isActive: true
  },
  {
    sectionId: 5,
    classId: 2,
    classNameAr: 'الصف الثاني',
    classNameEn: 'Second Grade',
    sectionAr: 'ب',
    sectionEn: 'B',
    isActive: true
  },
  {
    sectionId: 6,
    classId: 2,
    classNameAr: 'الصف الثاني',
    classNameEn: 'Second Grade',
    sectionAr: 'ج',
    sectionEn: 'C',
    isActive: false
  },

  {
    sectionId: 7,
    classId: 3,
    classNameAr: 'الصف الثالث',
    classNameEn: 'Third Grade',
    sectionAr: 'أ',
    sectionEn: 'A',
    isActive: true
  },
  {
    sectionId: 8,
    classId: 3,
    classNameAr: 'الصف الثالث',
    classNameEn: 'Third Grade',
    sectionAr: 'ب',
    sectionEn: 'B',
    isActive: true
  },
  {
    sectionId: 9,
    classId: 3,
    classNameAr: 'الصف الثالث',
    classNameEn: 'Third Grade',
    sectionAr: 'ج',
    sectionEn: 'C',
    isActive: true
  },

  {
    sectionId: 10,
    classId: 4,
    classNameAr: 'الصف الرابع',
    classNameEn: 'Fourth Grade',
    sectionAr: 'أ',
    sectionEn: 'A',
    isActive: true
  },
  {
    sectionId: 11,
    classId: 4,
    classNameAr: 'الصف الرابع',
    classNameEn: 'Fourth Grade',
    sectionAr: 'ب',
    sectionEn: 'B',
    isActive: true
  },
  {
    sectionId: 12,
    classId: 4,
    classNameAr: 'الصف الرابع',
    classNameEn: 'Fourth Grade',
    sectionAr: 'ج',
    sectionEn: 'C',
    isActive: false
  },

  {
    sectionId: 13,
    classId: 5,
    classNameAr: 'الصف الخامس',
    classNameEn: 'Fifth Grade',
    sectionAr: 'أ',
    sectionEn: 'A',
    isActive: true
  },
  {
    sectionId: 14,
    classId: 5,
    classNameAr: 'الصف الخامس',
    classNameEn: 'Fifth Grade',
    sectionAr: 'ب',
    sectionEn: 'B',
    isActive: true
  },

  {
    sectionId: 15,
    classId: 6,
    classNameAr: 'الصف السادس',
    classNameEn: 'Sixth Grade',
    sectionAr: 'أ',
    sectionEn: 'A',
    isActive: true
  },
  {
    sectionId: 16,
    classId: 6,
    classNameAr: 'الصف السادس',
    classNameEn: 'Sixth Grade',
    sectionAr: 'ب',
    sectionEn: 'B',
    isActive: true
  }
];

module.exports = sections;