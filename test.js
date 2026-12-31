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
/* precision of the AI's number */
assert.deepStrictEqual(P.parseClaim('1,162,345.50'), { cents: 116234550, tolerance: 0 });
assert.strictEqual(P.parseClaim('1.16M').tolerance, 500000);
assert.strictEqual(P.parseClaim('1162000').tolerance, 50000);
assert.strictEqual(P.parseClaim('1162345').tolerance, 50);
assert.strictEqual(P.parseClaim('about 5'), null);
/* pasted AI answers: one clear number is read, anything doubtful is refused */
assert.strictEqual(P.findClaim('Revenue in March 2026 was $988,243.08.').cents, 98824308);
assert.strictEqual(P.findClaim('Net revenue was about 0.988 million.').cents, 98800000);
assert.strictEqual(P.findClaim('There were 480 orders.').cents, 48000);
assert.strictEqual(P.findClaim('2026').cents, 202600);
assert.strictEqual(P.findClaim('March 31 revenue was 500'), null);
assert.strictEqual(P.findClaim('Up 12% to 988243').cents, 98824300);
assert.strictEqual(P.findClaim('On 2026-03-01 it was 1.2M').cents, 120000000);
assert.strictEqual(P.findClaim('no number here'), null);
/* all three metrics, with rounding: a reported cause must really reproduce the claim */
for (const metric of Object.keys(P.METRICS)) for (let seed = 1; seed <= 40; seed++) {
  const rows = P.sample(600, seed), c = { ...cfg, metric };
  const claim = P.value(rows, c, new Set(['include_test', 'no_dedup']));
  const v = P.verify(rows, c, claim);
  for (const ex of v.explanations) assert.strictEqual(P.value(rows, c, new Set(ex.map(x => x.key))), claim);
  assert.strictEqual(P.verify(rows, c, P.value(rows, c, new Set())).status, 'match');
}
/* a rule switched off is part of the definition, not a mistake */
const r = P.sample(600, 3), loose = { ...cfg, off: ['ignore_refunds'] };
assert(!P.activeKeys(loose).includes('ignore_refunds'));
assert.strictEqual(P.verify(r, loose, P.value(r, cfg, new Set(['ignore_refunds']))).status, 'match');
/* messy CSV */
const messy = '\uFEFFName;Total;Financial Status;Created at;Email\n#1;"1,200.50";paid;2026-03-02 10:00:00 +0600;"a;b@x.com"';
assert.deepStrictEqual(P.parseCSV(messy)[0], { order_id: '#1', customer: 'a;b@x.com', amount: 120050, refund: 0, status: 'paid', is_test: false, created_at_utc: '2026-03-02T04:00:00Z' });
assert.throws(() => P.parseCSV('order_id,amount,status,created_at\nA,1,paid,03/04/2026'), /Bad number or date/);
assert.throws(() => P.parseCSV('order_id,amount,status,created_at\nA,,paid,2026-03-04'), /Bad number or date/);
console.log('all tests passed;', trials, 'two-mistake trials:', JSON.stringify(count));
