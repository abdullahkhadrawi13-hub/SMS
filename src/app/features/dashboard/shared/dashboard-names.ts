import { DashboardSectionRef, LocalizedName, TeacherGradesRow } from '../../../core/models/dashboard';


// Small helpers that put dashboard names in the language of the page.
// Every function receives isArabic, so a computed() that calls it
// updates as soon as the language changes (like shared/utils/person-name.ts).


// "الثامن" / "Grade 8"
export function localName(name: LocalizedName, isArabic: boolean): string {
  return isArabic ? name.nameAr : name.nameEn;
}


// "الثامن ج" / "Grade 8 C"
export function sectionName(section: DashboardSectionRef, isArabic: boolean): string {
  return isArabic
    ? `${section.classNameAr} ${section.sectionNameAr}`
    : `${section.classNameEn} ${section.sectionNameEn}`;
}


// More sections than this are only counted: a long list of names is not read.
export const MAX_NAMED_SECTIONS = 6;


// The sections of one class together, the classes joined by " · ":
// "السابع ب · التاسع ج · العاشر أ، ب، ج" / "Grade 7 B · Grade 9 C · Grade 10 A, B, C"
export function groupSectionsByClass(sections: DashboardSectionRef[], isArabic: boolean): string {
  const groups = new Map<string, string[]>();

  for (const section of sections) {
    const className = isArabic ? section.classNameAr : section.classNameEn;
    const name = isArabic ? section.sectionNameAr : section.sectionNameEn;

    groups.set(className, [...(groups.get(className) ?? []), name]);
  }

  const separator = isArabic ? '، ' : ', ';

  return [...groups.entries()]
    .map(([className, names]) => `${className} ${names.join(separator)}`)
    .join(' · ');
}


// A list of names joined in the language of the page: "العلوم، الرياضيات" / "Science, Mathematics"
export function joinNames(names: string[], isArabic: boolean): string {
  return names.join(isArabic ? '، ' : ', ');
}


// The different sections in the teacher's rows: one section with two
// subjects is two rows. The API gives no section id, so the names tell them
// apart (a section's name is unique in its class).
export function uniqueSections(rows: TeacherGradesRow[]): TeacherGradesRow[] {
  return [
    ...new Map(rows.map(row => [`${row.classNameAr}|${row.sectionNameAr}`, row])).values(),
  ];
}

export function countSections(rows: TeacherGradesRow[]): number {
  return uniqueSections(rows).length;
}
