import { SchoolCalendar } from '../../../core/models/special-day';
import { TimetablePeriod } from '../../../core/models/timetable';

import { DraftLesson } from '../draft-view/draft-shared';
import { getFirstSchoolDate, getTodayLessons } from './today-lessons';


// 8:00, 8:45, 9:30 to 10:15, a break of 20 minutes, 10:35, 11:20 to 12:05.
const PERIODS: TimetablePeriod[] = [
  ['08:00:00', '08:45:00'],
  ['08:45:00', '09:30:00'],
  ['09:30:00', '10:15:00'],
  ['10:35:00', '11:20:00'],
  ['11:20:00', '12:05:00'],
].map(([startTime, endTime], index) => ({ periodNumber: index + 1, startTime, endTime }));

const lesson = (period: number, assignmentId: number, doubleGroup: number | null = null) =>
  ({ day: 0, period, assignmentId, doubleGroup }) as DraftLesson;

// Sunday: free in period 1, a double lesson in 4 and 5.
const LESSONS = [lesson(2, 10), lesson(3, 11), lesson(4, 12, 1), lesson(5, 12, 1)];

const CALENDAR: SchoolCalendar = {
  weeklyDaysOff: [5, 6],
  days: [{ date: '2026-12-28', kind: 1, nameAr: 'عطلة', nameEn: 'Holiday' }],
};

const SUNDAY = '2026-12-27';

const at = (hours: number, minutes: number, date = SUNDAY) =>
  getTodayLessons(LESSONS, PERIODS, CALENDAR, date, hours * 60 + minutes);


describe('today-lessons', () => {

  it('shows the first lesson before the day starts', () => {
    expect(at(8, 10)).toMatchObject({ state: 'BEFORE', count: 4, now: null, nowPeriod: null });
    expect(at(8, 10).next?.startsAt).toBe('8:45');
  });

  it('moves to the next lesson at the minute it starts', () => {
    expect(at(9, 29).now?.lesson.assignmentId).toBe(10);
    expect(at(9, 30).now?.lesson.assignmentId).toBe(11);
    expect(at(9, 30).nowPeriod).toBe(3);
  });

  it('has no lesson in the break', () => {
    expect(at(10, 20)).toMatchObject({ state: 'BETWEEN', now: null, nowPeriod: null });
    expect(at(10, 20).next?.lesson.assignmentId).toBe(12);
  });

  it('reads a double lesson as one, to the end of its second half', () => {
    expect(at(10, 40)).toMatchObject({ state: 'LESSON', next: null, nowPeriod: 4 });
    expect(at(10, 40).now?.endsAt).toBe('12:05');
    expect(at(11, 30).nowPeriod).toBe(5);
  });

  it('ends after the last lesson', () => {
    expect(at(12, 5)).toMatchObject({ state: 'ENDED', now: null, next: null });
  });

  it('has nothing on a holiday, a weekly day off or a free day', () => {
    expect(at(9, 0, '2026-12-28').state).toBe('DAY_OFF');
    expect(at(9, 0, '2026-12-26').state).toBe('DAY_OFF');
    expect(at(9, 0, '2026-12-29').state).toBe('FREE');
  });

  it('finds the first school day, over the week end and the holidays', () => {
    const days = [0, 1, 2, 3, 4];

    expect(getFirstSchoolDate(CALENDAR, days, '2026-12-25', 60)).toBe(SUNDAY);
    expect(getFirstSchoolDate(CALENDAR, days, '2026-12-28', 60)).toBe('2026-12-29');
    expect(getFirstSchoolDate(CALENDAR, [], '2026-12-28', 60)).toBeNull();
  });
});
