/* RowProof engine: recompute a metric and explain the gap row by row. Money in integer cents. */
(function (root) {
  const RULES = {
    include_cancelled: { title: 'Cancelled orders were counted', rule: 'Only paid orders count' },
    include_test:      { title: 'Test accounts were counted',    rule: 'Test accounts are excluded' },
    no_dedup:          { title: 'Duplicate synced rows were counted twice', rule: 'Each order_id counts once' },
    ignore_refunds:    { title: 'Refunds were not subtracted',   rule: 'Refunds are subtracted' },
    utc_month:         { title: 'The month was cut in UTC, not local time', rule: 'Months follow local time' }
  };
  const KEYS = Object.keys(RULES);
  function inMonth(iso, month, offsetHours) {
    return new Date(Date.parse(iso) + offsetHours * 3600000).toISOString().slice(0, 7) === month;
  }
  function contributions(rows, cfg, mistakes) {
    const out = new Map(), seen = new Set();
    rows.forEach((x, i) => {
      if (!mistakes.has('no_dedup')) { if (seen.has(x.order_id)) return; seen.add(x.order_id); }
      if (!inMonth(x.created_at_utc, cfg.month, mistakes.has('utc_month') ? 0 : cfg.offset)) return;
      if (x.status !== 'paid' && !mistakes.has('include_cancelled')) return;
      if (x.is_test && !mistakes.has('include_test')) return;
      out.set(i, x.amount - (mistakes.has('ignore_refunds') ? 0 : x.refund));
    });
    return out;
  }
  const total = m => { let s = 0; for (const v of m.values()) s += v; return s; };
  function combos(k, start = 0) {
    if (k === 0) return [[]];
    const res = [];
    for (let i = start; i <= KEYS.length - k; i++)
      for (const rest of combos(k - 1, i + 1)) res.push([KEYS[i], ...rest]);
    return res;
  }
  /* each step's effect is measured on top of the previous ones, so effects add up to the gap exactly */
  function breakdown(rows, cfg, set) {
    const used = new Set(); let prev = contributions(rows, cfg, used);
    return set.map(key => {
      used.add(key); const next = contributions(rows, cfg, used); const changed = [];
      for (const i of new Set([...prev.keys(), ...next.keys()])) {
        const d = (next.get(i) || 0) - (prev.get(i) || 0);
        if (d !== 0) changed.push({ index: i, delta: d });
      }
      const effect = total(next) - total(prev); prev = next;
      return { key, ...RULES[key], effect, rows: changed };
    });
  }
  function verify(rows, cfg, claimCents) {
    const truth = total(contributions(rows, cfg, new Set()));
    const base = { truth, claim: claimCents, gap: claimCents - truth };
    if (claimCents === truth) return { ...base, status: 'match', explanations: [] };
    for (let k = 1; k <= KEYS.length; k++) {
      const hits = combos(k).filter(c => total(contributions(rows, cfg, new Set(c))) === claimCents);
      if (hits.length) return { ...base, status: hits.length === 1 ? 'explained' : 'ambiguous',
        explanations: hits.map(h => breakdown(rows, cfg, h)) };
    }
    return { ...base, status: 'unexplained', explanations: [] };
  }
  function sample(n = 600, seed = 11) {
    let s = seed; const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
    const int = (a, b) => a + Math.floor(r() * (b - a + 1));
    const rows = [], start = Date.parse('2026-02-27T00:00:00Z');
    for (let i = 0; i < n; i++) rows.push({
      order_id: 'ORD-' + (10000 + i), customer: 'customer' + int(100, 999) + '@example.com',
      amount: int(2500, 390000), refund: r() < 0.05 ? int(500, 2400) : 0,
      status: r() < 0.06 ? 'cancelled' : 'paid', is_test: r() < 0.025,
      created_at_utc: new Date(start + int(0, 35 * 24 - 1) * 3600000).toISOString().slice(0, 19) + 'Z' });
    for (let d = 0; d < 14; d++) rows.push({ ...rows[int(0, n - 1)] });
    return rows;
  }
  function parseCSV(text) {
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
    const head = lines.shift().split(',').map(h => h.trim().toLowerCase());
    for (const h of ['order_id', 'amount', 'status', 'created_at_utc'])
      if (!head.includes(h)) throw new Error('Missing column: ' + h);
    return lines.map((l, n) => {
      const c = l.split(','), o = {}; head.forEach((h, i) => o[h] = (c[i] || '').trim());
      const amount = Math.round(Number(o.amount) * 100), refund = Math.round(Number(o.refund || 0) * 100);
      const ts = /Z|[+-]\d\d:?\d\d$/.test(o.created_at_utc) ? o.created_at_utc : o.created_at_utc + 'Z';
      if (!Number.isFinite(amount) || !Number.isFinite(refund) || Number.isNaN(Date.parse(ts)))
        throw new Error('Bad number or date on line ' + (n + 2));
      return { order_id: o.order_id, customer: o.customer || '', amount, refund,
        status: o.status.toLowerCase(), is_test: /^(true|1|yes)$/i.test(o.is_test || ''), created_at_utc: ts };
    });
  }
  const api = { RULES, KEYS, contributions, total, verify, sample, parseCSV };
  if (typeof module !== 'undefined') module.exports = api; else root.RowProof = api;
})(this);
