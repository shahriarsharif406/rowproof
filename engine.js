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
  const METRICS = {
    revenue: { name: 'Net revenue', money: true },
    orders:  { name: 'Order count', money: false },
    aov:     { name: 'Average order value', money: true }
  };
  const PAID = ['paid', 'completed', 'succeeded'];
  const isPaid = s => PAID.includes(s);
  function inMonth(iso, month, offsetHours) {
    return new Date(Date.parse(iso) + offsetHours * 3600000).toISOString().slice(0, 7) === month;
  }
  /* The rules that are part of the user's definition. A rule that is switched off is not a "mistake". */
  function activeKeys(cfg) {
    const off = new Set(cfg.off || []);
    return KEYS.filter(k => !off.has(k) && !(k === 'ignore_refunds' && cfg.metric === 'orders') && !(k === 'utc_month' && !cfg.offset));
  }
  function contributions(rows, cfg, mistakes) {
    const out = new Map(), seen = new Set(), off = new Set(cfg.off || []);
    const broken = k => mistakes.has(k) || off.has(k);
    rows.forEach((x, i) => {
      if (!broken('no_dedup')) { if (seen.has(x.order_id)) return; seen.add(x.order_id); }
      if (!inMonth(x.created_at_utc, cfg.month, mistakes.has('utc_month') ? 0 : cfg.offset)) return;
      if (!isPaid(x.status) && !broken('include_cancelled')) return;
      if (x.is_test && !broken('include_test')) return;
      out.set(i, x.amount - (broken('ignore_refunds') ? 0 : x.refund));
    });
    return out;
  }
  const total = m => { let s = 0; for (const v of m.values()) s += v; return s; };
  /* value in "hundredths": cents for money, count x 100 for order count */
  function measure(m, cfg) {
    if (cfg.metric === 'orders') return m.size * 100;
    if (cfg.metric === 'aov') return m.size ? Math.round(total(m) / m.size) : 0;
    return total(m);
  }
  const value = (rows, cfg, mistakes) => measure(contributions(rows, cfg, mistakes), cfg);

  /* Read the AI's number as written and keep its precision: "1.16M" means 1,155,000 to 1,165,000. */
  function parseClaim(text) {
    const t = String(text).trim().replace(/[\s,$€£৳]/g, '');
    const m = t.match(/^(-?)(\d+)(?:\.(\d+))?([kKmM]?)$/);
    if (!m) return null;
    const [, sign, int, dec = '', suffix] = m;
    const mult = { k: 1e3, m: 1e6 }[suffix.toLowerCase()] || 1;
    const cents = Math.round(Number(sign + int + (dec && '.' + dec)) * mult * 100);
    let step;
    if (suffix || dec) step = 100 * mult / Math.pow(10, dec.length);
    else { const zeros = int.match(/0*$/)[0].length; step = 100 * (zeros >= 3 && zeros < int.length ? Math.pow(10, zeros) : 1); }
    const tolerance = step <= 1 ? 0 : Math.floor(step / 2);
    return { cents, tolerance };
  }
  /* A whole AI answer pasted in: take the number only when exactly one candidate is left, never guess. */
  function findClaim(text) {
    const direct = parseClaim(text);
    if (direct) return { ...direct, read: null };
    const found = [];
    const re = /(?<![\w.\-\/])-?\d+(?:,\d{3})*(?:\.\d+)?(?:\s?(?:million|thousand)\b|[kKmM]\b)?(?![\w%\-\/]|\s?%|\.\d)/gi;
    for (const [hit] of String(text).matchAll(re)) {
      if (/^(19|20)\d\d$/.test(hit)) continue; /* a year */
      found.push(hit.replace(/\s?million/i, 'M').replace(/\s?thousand/i, 'K'));
    }
    if (found.length !== 1) return null;
    const one = parseClaim(found[0]);
    return one && { ...one, read: found[0] };
  }
  function combos(keys, k, start = 0) {
    if (k === 0) return [[]];
    const res = [];
    for (let i = start; i <= keys.length - k; i++)
      for (const rest of combos(keys, k - 1, i + 1)) res.push([keys[i], ...rest]);
    return res;
  }
  /* each step's effect is measured on top of the previous ones, so effects add up exactly */
  function breakdown(rows, cfg, set) {
    const used = new Set(); let prev = contributions(rows, cfg, used);
    return set.map(key => {
      used.add(key); const next = contributions(rows, cfg, used); const changed = [];
      for (const i of new Set([...prev.keys(), ...next.keys()])) {
        const d = (next.get(i) || 0) - (prev.get(i) || 0);
        if (d !== 0 || prev.has(i) !== next.has(i)) changed.push({ index: i, delta: d });
      }
      const effect = measure(next, cfg) - measure(prev, cfg); prev = next;
      return { key, ...RULES[key], effect, rows: changed };
    });
  }
  function verify(rows, cfg, claimCents, tolerance = 0) {
    const truth = value(rows, cfg, new Set()), keys = activeKeys(cfg);
    const base = { truth, claim: claimCents, gap: claimCents - truth, tolerance };
    const fits = v => Math.abs(v - claimCents) <= tolerance;
    if (fits(truth)) return { ...base, status: 'match', explanations: [] };
    let closest = null;
    for (let k = 1; k <= keys.length; k++) {
      const hits = [];
      for (const c of combos(keys, k)) {
        const v = value(rows, cfg, new Set(c));
        if (fits(v)) hits.push(c);
        else if (!closest || Math.abs(claimCents - v) < Math.abs(closest.left)) closest = { keys: c, value: v, left: claimCents - v };
      }
      if (hits.length) return { ...base, status: hits.length === 1 ? 'explained' : 'ambiguous',
        explanations: hits.map(h => breakdown(rows, cfg, h)) };
    }
    /* no exact cause: offer a lead, clearly not a proof */
    const useful = closest && closest.keys.length <= 2 && Math.abs(closest.left) < Math.abs(base.gap) / 10 ? closest : null;
    return { ...base, status: 'unexplained', explanations: [], closest: useful };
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
  /* quoted fields, doubled quotes, newlines inside quotes, comma / semicolon / tab */
  function splitCSV(text) {
    const t = text.replace(/^\uFEFF/, '');
    const first = t.split('\n')[0];
    const delim = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const out = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (quoted) {
        if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
        else cell += c;
      } else if (c === '"' && cell === '') quoted = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    if (quoted) throw new Error('A quoted field is never closed.');
    if (cell !== '' || row.length) { row.push(cell); out.push(row); }
    return out.filter(r => r.some(x => x.trim() !== ''));
  }
  const FIELDS = {
    order_id: ['order_id', 'orderid', 'order id', 'order number', 'name', 'id', 'invoice'],
    amount: ['amount', 'total', 'order total', 'gross', 'price'],
    status: ['status', 'financial status', 'payment status', 'order status'],
    created_at_utc: ['created_at_utc', 'created_at', 'created at', 'order date', 'date', 'timestamp'],
    refund: ['refund', 'refunded amount', 'refunds', 'refund_amount'],
    customer: ['customer', 'email', 'customer_email', 'customer email'],
    is_test: ['is_test', 'test', 'is test']
  };
  const REQUIRED = ['order_id', 'amount', 'status', 'created_at_utc'];
  function guessMapping(head) {
    const h = head.map(x => x.trim().toLowerCase()), map = {};
    for (const [field, names] of Object.entries(FIELDS)) {
      const hit = names.find(n => h.includes(n));
      map[field] = hit ? h.indexOf(hit) : -1;
    }
    return map;
  }
  function toCents(s) {
    const t = String(s).trim().replace(/[$€£৳,\s]/g, '');
    return t === '' ? NaN : Math.round(Number(t) * 100);
  }
  function toISO(s) {
    let t = String(s).trim().replace(' UTC', 'Z').replace(/^(\d{4}-\d\d-\d\d) /, '$1T').replace(/ ([+-]\d\d):?(\d\d)$/, '$1:$2');
    if (!/^\d{4}-\d\d-\d\d/.test(t)) return null; /* 03/04/2026 is ambiguous, so it is refused */
    if (t.length > 10 && !/(Z|[+-]\d\d:?\d\d)$/.test(t)) t += 'Z';
    return Number.isNaN(Date.parse(t)) ? null : new Date(Date.parse(t)).toISOString().slice(0, 19) + 'Z';
  }
  function toRows(table, map) {
    const missing = REQUIRED.filter(f => !(map[f] >= 0));
    if (missing.length) throw new Error('Missing column: ' + missing.join(', '));
    return table.slice(1).map((c, n) => {
      const get = f => map[f] >= 0 ? (c[map[f]] || '').trim() : '';
      const amount = toCents(get('amount')), refund = toCents(get('refund') || '0'), ts = toISO(get('created_at_utc'));
      if (!Number.isFinite(amount) || !Number.isFinite(refund) || !ts) throw new Error('Bad number or date on data row ' + (n + 1));
      if (!get('order_id')) throw new Error('Empty order id on data row ' + (n + 1));
      return { order_id: get('order_id'), customer: get('customer'), amount, refund,
        status: get('status').toLowerCase(), is_test: /^(true|1|yes)$/i.test(get('is_test')), created_at_utc: ts };
    });
  }
  function parseCSV(text) {
    const table = splitCSV(text);
    if (!table.length) throw new Error('No data rows.');
    return toRows(table, guessMapping(table[0]));
  }
  const api = { RULES, KEYS, METRICS, FIELDS, REQUIRED, activeKeys, contributions, total, value, parseClaim, findClaim, verify, sample,
    splitCSV, guessMapping, toRows, parseCSV };
  if (typeof module !== 'undefined') module.exports = api; else root.RowProof = api;
})(this);
