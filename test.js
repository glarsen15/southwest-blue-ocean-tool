const assert = require('assert');
const E = require('./engine.js');
assert.ok(E.sentiment(E.tokenize('the crew was great')) > 0);
assert.ok(E.sentiment(E.tokenize('the crew was not great')) < 0);
const t = E.parseCSV('airline,review,rating\n"Delta Air Lines","He said ""fine"", then the seat broke, twice over",2\n');
assert.strictEqual(t[1][1], 'He said "fine", then the seat broke, twice over');
assert.strictEqual(E.toReviews(t, E.guessColumns(t[0]), ['Delta'])[0].brand, 'Delta');
// 12 favourable + 0 unfavourable mentions: 1 + 4 * 13/14
const docs = E.prepare(Array.from({ length: 12 }, () => ({ brand: 'A', text: 'The seat was great' })));
const r = E.score(docs, [{ name: 'seat', keywords: ['seat'] }], ['A']);
assert.ok(Math.abs(r.rows[0].cells.A.score - (1 + 4 * 13 / 14)) < 1e-9);
assert.strictEqual(r.rows[0].keywordHits.seat, 12);
console.log('all tests passed');
