// Special days (kept in memory only): holidays (kind 1) and extra school
// days (kind 2), one item per day, like the real backend.
// Every change is lost when the mock server is restarted.

const schoolSettings = require('./school-settings');

// Term 4 (last year) and term 6 (the next one) have holidays too. The dates
// of the two Eids are approximate.
const specialDays = [];

function add(dates, kind, nameAr, nameEn) {
  dates.forEach(date => specialDays.push({ date, kind, nameAr, nameEn }));
}

add(['2026-03-19', '2026-03-22', '2026-03-23'], 1, 'عيد الفطر', 'Eid al-Fitr');
add(['2026-05-25'], 1, 'عيد الاستقلال', 'Independence Day');
add(['2026-05-26', '2026-05-27', '2026-05-28', '2026-05-31'], 1, 'عيد الأضحى', 'Eid al-Adha');

add(['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12'],
  1, 'عطلة منتصف الفصل', 'Mid-term break');
add(['2026-12-16', '2026-12-17'],
  1, 'تعطيل بسبب الأحوال الجوية', 'Closed for bad weather');
add(['2026-12-19'], 2, 'دوام تعويضي', 'Make-up day');
add(['2026-12-25'], 1, 'عيد الميلاد المجيد', 'Christmas Day');
add(['2027-01-01'], 1, 'رأس السنة الميلادية', "New Year's Day");

add(['2027-02-20'], 2, 'دوام تعويضي', 'Make-up day');
add(['2027-03-09', '2027-03-10', '2027-03-11'], 1, 'عيد الفطر', 'Eid al-Fitr');
add(['2027-05-16', '2027-05-17', '2027-05-18', '2027-05-19'], 1, 'عيد الأضحى', 'Eid al-Adha');
add(['2027-05-25'], 1, 'عيد الاستقلال', 'Independence Day');


function isWeeklyDayOff(date) {
  const [year, month, day] = date.split('-').map(Number);
  return schoolSettings.school.weeklyDaysOff.includes(
    new Date(year, month - 1, day).getDay()
  );
}

// The three fields of the sheet, the daily summary and the absentees list.
function getDayOff(date) {

  const special = specialDays.find(item => item.date === date);

  if (special && special.kind === 1) {
    return { isDayOff: true, dayOffNameAr: special.nameAr, dayOffNameEn: special.nameEn };
  }

  return {
    isDayOff: isWeeklyDayOff(date) && !special,
    dayOffNameAr: null,
    dayOffNameEn: null
  };
}

module.exports = {
  specialDays,
  isWeeklyDayOff,
  getDayOff,
  isDayOff: date => getDayOff(date).isDayOff
};
