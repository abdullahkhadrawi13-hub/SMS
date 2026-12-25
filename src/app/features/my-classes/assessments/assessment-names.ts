import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

import { Assessment } from '../../../core/models/assessment';
import { SubjectPlanComponent } from '../../../core/models/subject-plan';


// =========================
// The names suggested in the "Add assessment" dialog
// (the teacher can change them before saving)
// =========================


export interface SuggestedNames {
  nameAr: string;
  nameEn: string;
}


// Usual assessment names, Arabic → English. Used to write the English name
// when the teacher types another Arabic one ("واجب 2" → "Homework 2").
const ENGLISH_NAMES: Record<string, string> = {
  'كويز': 'Quiz',
  'اختبار': 'Test',
  'امتحان': 'Exam',
  'واجب': 'Homework',
  'مشروع': 'Project',
  'نشاط': 'Activity',
  'مشاركة': 'Participation',
  'تسميع': 'Recitation',
  'بحث': 'Research',
  'عرض': 'Presentation',
  'شفوي': 'Oral',
};

// A component is often named in the plural ("كويزات" / "Quizzes"):
// its assessments take the singular.
const SINGULAR_AR: Record<string, string> = {
  'كويزات': 'كويز',
  'اختبارات': 'اختبار',
  'امتحانات': 'امتحان',
  'واجبات': 'واجب',
  'مشاريع': 'مشروع',
  'نشاطات': 'نشاط',
  'أنشطة': 'نشاط',
};

// "كويز 3" → ["كويز", "3"]
const NAME_WITH_NUMBER = /^(.*\S)\s+(\d+)$/;


// The next name of a component: "كويز 4" / "Quiz 4" after "كويز 3" / "Quiz 3".
// Without a numbered assessment yet, the component's own name with the next
// number ("تسميع 2").
export function suggestNames(
  component: SubjectPlanComponent,
  assessments: Assessment[]
): SuggestedNames {

  const lastNumbered = [...assessments]
    .reverse()
    .find(a => NAME_WITH_NUMBER.test(a.nameAr.trim()) && NAME_WITH_NUMBER.test(a.nameEn.trim()));

  let baseAr: string;
  let baseEn: string;
  let number: number;

  if (lastNumbered) {

    const [, ar, lastNumber] = lastNumbered.nameAr.trim().match(NAME_WITH_NUMBER)!;
    const [, en] = lastNumbered.nameEn.trim().match(NAME_WITH_NUMBER)!;

    baseAr = ar;
    baseEn = en;
    number = Number(lastNumber) + 1;

  } else {

    const nameAr = component.nameAr.trim();

    baseAr = SINGULAR_AR[nameAr] ?? nameAr;
    baseEn = ENGLISH_NAMES[baseAr] ?? component.nameEn.trim();
    number = assessments.length + 1;
  }

  // Never a name that is already there (e.g. "كويز 4" was added by hand)
  while (isNameTaken(`${baseAr} ${number}`, assessments, 'nameAr')) {
    number++;
  }

  return {
    nameAr: `${baseAr} ${number}`,
    nameEn: `${baseEn} ${number}`,
  };
}


// "واجب 2" → "Homework 2". null when the name is not a usual one.
export function toEnglishName(nameAr: string): string | null {

  const text = nameAr.trim();
  const match = text.match(NAME_WITH_NUMBER);

  const english = ENGLISH_NAMES[match ? match[1] : text];

  if (!english) {
    return null;
  }

  return match ? `${english} ${match[2]}` : english;
}


// Another assessment of the component already has this name.
function isNameTaken(
  name: string,
  assessments: Assessment[],
  field: 'nameAr' | 'nameEn'
): boolean {

  const wanted = normalize(name);

  return wanted !== '' && assessments.some(a => normalize(a[field]) === wanted);
}

// The same as a form validator: { nameTaken: true }.
// assessments: the other assessments of the component (not the edited one).
export function nameTakenValidator(
  assessments: Assessment[],
  field: 'nameAr' | 'nameEn'
): ValidatorFn {

  return (control: AbstractControl): ValidationErrors | null =>
    isNameTaken((control.value ?? '') as string, assessments, field)
      ? { nameTaken: true }
      : null;
}

function normalize(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}
