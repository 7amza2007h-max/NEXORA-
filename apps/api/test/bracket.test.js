const test = require('node:test');
const assert = require('node:assert');
const { buildBracket } = require('../dist/tournament.controller');

test('every field size gives a playable single-elimination bracket', () => {
  for (let n = 2; n <= 33; n++) {
    const teams = Array.from({ length: n }, (_, i) => `t${i}`);
    const matches = buildBracket(teams);
    const byes = matches.filter(m => m.status === 'BYE').length;
    assert.equal(matches.length - byes, n - 1, `${n} teams need ${n - 1} played matches`);
    const first = matches.filter(m => m.round === 1);
    assert.ok(first.every(m => m.teamA || m.teamB), 'no empty match');
    assert.deepEqual(first.flatMap(m => [m.teamA, m.teamB]).filter(Boolean).sort(), [...teams].sort());
  }
});
