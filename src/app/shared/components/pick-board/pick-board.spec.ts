import { toSectionGroups } from './pick-board';

const row = (classId: number, sectionId: number, section: string) => ({
  classId,
  classNameAr: `الصف ${classId}`,
  classNameEn: `Grade ${classId}`,
  sectionId,
  sectionAr: section,
  sectionEn: section,
});

describe('toSectionGroups', () => {

  it('shows each section once, in the order of the classes', () => {

    const groups = toSectionGroups(
      [row(2, 21, 'B'), row(1, 10, 'A'), row(2, 20, 'A'), row(2, 21, 'B')],
      false,
      [1, 2],
    );

    expect(groups.map(g => [g.label, g.items.map(i => i.label)])).toEqual([
      ['Grade 1', ['A']],
      ['Grade 2', ['A', 'B']],
    ]);
  });

  it('keeps the order it was given, with what the page adds', () => {

    const groups = toSectionGroups([row(2, 21, 'ب'), row(1, 10, 'أ')], true, [], () => ({ tone: 'ok' }));

    expect(groups.map(g => g.label)).toEqual(['الصف 2', 'الصف 1']);
    expect(groups[0].items[0].tone).toBe('ok');
  });
});
