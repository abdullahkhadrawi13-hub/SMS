import { AcademicTerm } from '../../../core/models/academic-term';
import { SpecialDay } from '../../../core/models/special-day';
import { SpecialDayRange } from '../../../shared/utils/school-days';
import { fromApiDate, getDateLocale } from '../academic-years/academic-years';

// Shared types and helpers of the holidays and special days page (UI only).


// One term of the page, with its dates as "YYYY-MM-DD".
export interface SpecialDaysTerm {
  academicTermId: number;
  nameAr: string;
  nameEn: string;
  yearName: string;
  from: string;
  to: string;
  isCurrent: boolean;
}

export function toSpecialDaysTerm(term: AcademicTerm, yearName: string): SpecialDaysTerm {
  return {
    academicTermId: term.academicTermId,
    nameAr: term.nameAr,
    nameEn: term.nameEn,
    yearName,
    from: term.startDate.slice(0, 10),
    to: term.endDate.slice(0, 10),
    isCurrent: term.isCurrent,
  };
}

export function getSpecialDayName(day: SpecialDay | SpecialDayRange, isArabic: boolean): string {
  return isArabic ? day.nameAr || day.nameEn : day.nameEn || day.nameAr;
}

// "الأحد، 8 تشرين الثاني" / "Sunday 8 November", with the year when asked.
export function formatDay(date: string, isArabic: boolean, withYear = false): string {
  return new Intl.DateTimeFormat(getDateLocale(isArabic), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
  }).format(fromApiDate(date));
}

// The month under the number in the date tile. The Arabic names of these
// months are long ("تشرين الثاني"), so they use the usual short forms.
const SHORT_MONTHS_AR = [
  'ك2', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران',
  'تموز', 'آب', 'أيلول', 'ت1', 'ت2', 'ك1',
];

export function formatShortMonth(date: string, isArabic: boolean): string {
  const value = fromApiDate(date);

  return isArabic
    ? SHORT_MONTHS_AR[value.getMonth()]
    : new Intl.DateTimeFormat(getDateLocale(false), { month: 'short' }).format(value);
}
