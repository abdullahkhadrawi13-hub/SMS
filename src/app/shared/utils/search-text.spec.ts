import { toSearchText } from './search-text';

describe('toSearchText', () => {

  it('reads the forms of alef as one letter', () => {
    expect(toSearchText('أحمد إيمان آدم')).toBe('احمد ايمان ادم');
  });

  it('reads ة as ه, and ى as ي', () => {
    expect(toSearchText('فاطمة')).toBe(toSearchText('فاطمه'));
    expect(toSearchText('ليلى')).toBe(toSearchText('ليلي'));
  });

  it('ignores the case of English letters', () => {
    expect(toSearchText('Sara')).toBe('sara');
  });

  it('keeps the length, so a match can be marked in the original text', () => {
    const name = 'آية أحمد الزعبى';

    expect(toSearchText(name).length).toBe(name.length);
  });
});
