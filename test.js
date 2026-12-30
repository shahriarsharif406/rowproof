const P = require('./engine.js'), assert = require('assert');
const cfg = { month: '2026-03', offset: 6 };
const count = {}; let trials = 0;
for (let seed = 1; seed <= 100; seed++) {
  const rows = P.sample(600, seed);
  const truth = P.total(P.contributions(rows, cfg, new Set()));
  assert.strictEqual(P.verify(rows, cfg, truth).status, 'match');
  for (const a of P.KEYS) for (const b of P.KEYS) {
    if (a >= b) continue;
    const claim = P.total(P.contributions(rows, cfg, new Set([a, b])));
    if (claim === truth) continue;
    const v = P.verify(rows, cfg, claim); trials++; count[v.status] = (count[v.status] || 0) + 1;
    for (const ex of v.explanations)
      assert.strictEqual(ex.reduce((s, c) => s + c.effect, 0), claim - truth, 'effects must add up to the gap');
  }
  assert.strictEqual(P.verify(rows, cfg, truth + 1).status, 'unexplained');
}
const csv = 'order_id,amount,refund,status,is_test,created_at_utc\nA,10.50,0,paid,false,2026-03-02T00:00:00Z';
assert.strictEqual(P.parseCSV(csv)[0].amount, 1050);
assert.throws(() => P.parseCSV('a,b\n1,2'), /Missing column/);
console.log('all tests passed;', trials, 'two-mistake trials:', JSON.stringify(count));
