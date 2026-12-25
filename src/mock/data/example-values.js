// =====================================================
// Example values for the mock data
// =====================================================
//
// exampleNumber(...keys) gives a number from 0 up to (not including) 1.
// It looks random, but the same keys always give the same number, so the
// names, marks and absences are the same after every restart of the mock.
//
//   exampleNumber('absent', 12, '2026-12-01')  // always the same number
//   examplePick(list, 'family', 12)            // always the same item

function exampleNumber(...keys) {

  let hash = 2166136261;

  for (const char of keys.join('|')) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }

  // Mix the bits, so close keys (12 and 13) give very different numbers.
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
  hash ^= hash >>> 16;

  return (hash >>> 0) / 4294967296;
}

function examplePick(list, ...keys) {
  return list[Math.floor(exampleNumber(...keys) * list.length)];
}

module.exports = { exampleNumber, examplePick };
