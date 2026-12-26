// The Arabic letters people write in more than one way, as one letter:
//   أ إ آ → ا      ة → ه      ى → ي
const SAME_LETTERS: Record<string, string> = {
  'أ': 'ا',
  'إ': 'ا',
  'آ': 'ا',
  'ة': 'ه',
  'ى': 'ي',
};

// Text ready to compare in a search done in the browser: "احمد" finds
// "أحمد", and "فاطمه" finds "فاطمة", like the searches of the backend.
// Use it on both sides: the search text and the text searched in.
//
// Each letter stays one letter, so a position in the result is the same
// position in the original text (the absentees list marks the match by it).
export function toSearchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[أإآةى]/g, letter => SAME_LETTERS[letter]);
}
