import { SchoolCalendar, SpecialDay } from '../../core/models/special-day';
import { addDays, groupSpecialDays, isDayOff, splitPeriod } from './school-days';

const day = (date: string, kind: 1 | 2, name = 'x'): SpecialDay =>
  ({ date, kind, nameAr: name, nameEn: name });

describe('school-days', () => {

  it('moves a date over a month and a year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-11-01', -1)).toBe('2026-10-31');
  });

  it('splits a period into pieces of 60 days with no gap and no overlap', () => {
    expect(splitPeriod('2026-09-01', '2027-01-15', 60)).toEqual([
      { from: '2026-09-01', to: '2026-10-30' },
      { from: '2026-10-31', to: '2026-12-29' },
      { from: '2026-12-30', to: '2027-01-15' },
    ]);
    expect(splitPeriod('2026-09-01', '2026-10-30', 60)).toHaveLength(1);
  });

  it('knows a day off from the weekly days and the special days', () => {
    const calendar: SchoolCalendar = {
      weeklyDaysOff: [5, 6],
      days: [day('2026-12-16', 1), day('2026-12-19', 2), day('2026-12-25', 1)],
    };

    expect(isDayOff(calendar, '2026-12-15')).toBe(false); // Tuesday
    expect(isDayOff(calendar, '2026-12-16')).toBe(true);  // holiday
    expect(isDayOff(calendar, '2026-12-18')).toBe(true);  // Friday
    expect(isDayOff(calendar, '2026-12-19')).toBe(false); // extra school day
    expect(isDayOff(calendar, '2026-12-25')).toBe(true);  // holiday on a Friday
  });

  it('groups days in a row with the same kind and name', () => {
    const ranges = groupSpecialDays([
      day('2026-11-09', 1, 'a'), day('2026-11-08', 1, 'a'),
      day('2026-11-10', 1, 'b'), day('2026-11-12', 1, 'b'),
    ]);

    expect(ranges.map(r => [r.from, r.to, r.count])).toEqual([
      ['2026-11-08', '2026-11-09', 2],
      ['2026-11-10', '2026-11-10', 1],
      ['2026-11-12', '2026-11-12', 1],
    ]);
  });
});
