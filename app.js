(function () {
  const $ = id => document.getElementById(id);
  const P = window.RowProof;
  let rows = null, source = '', result = null, view = null, picked = 0;
  const log = [];
  const money = c => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = c => (c > 0 ? '+' : '−') + money(Math.abs(c));
  const cfg = () => ({ month: $('month').value, offset: Number($('offset').value) });
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
  const scene = window.Scene($('c'), i => { if (result && i > 0) pick(i - 1); });

  function preview() {
    scene.set([{ label: 'Your rows', value: '?', from: 0, to: 2.2, color: '#009c8c' }, { label: "AI's number", value: '?', from: 0, to: 2.9, color: '#d81b6a' }]);
  }
  function clearResult() {
    result = null; view = null; $('causes').replaceChildren(); $('rowsec').hidden = true;
    $('verdict').replaceChildren(el('b', rows ? rows.length + ' rows loaded. Press Prove it.' : 'Load data first.'));
    preview();
  }
  function load(next, name) { rows = next; source = name; $('msg').textContent = ''; clearResult(); }

  function useSample() {
    load(P.sample(600, 11), 'sample shop data (synthetic)');
    $('month').value = '2026-03'; $('offset').value = 6;
    /* a plausible AI answer: it counted test accounts and cut the month in UTC */
    $('claim').value = (P.total(P.contributions(rows, cfg(), new Set(['include_test', 'utc_month']))) / 100).toFixed(2);
    run();
  }
  async function fingerprint() {
    if (!crypto.subtle) return 'unavailable';
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rows)));
    return [...new Uint8Array(h)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  async function record() {
    const entry = { at: new Date().toISOString(), data: source, rows: rows.length, fingerprint: await fingerprint(), definition: 'net revenue', ...cfg(),
      claim: result.claim / 100, recomputed: result.truth / 100, status: result.status,
      causes: result.explanations[0]?.map(c => c.key) || [] };
    log.unshift(entry); $('auditsec').hidden = false;
    $('audit').prepend(el('li', `${entry.at.slice(11, 19)} UTC · ${entry.data} · data ${entry.fingerprint} · claim ${money(result.claim)} · recomputed ${money(result.truth)} · ${entry.status}`));
  }

  function run() {
    $('msg').textContent = '';
    const raw = $('claim').value.replace(/[,\s]/g, ''), claim = Math.round(Number(raw) * 100);
    if (!rows) return void ($('msg').textContent = 'Load the sample or upload a CSV first.');
    if (!raw || !Number.isFinite(claim)) return void ($('msg').textContent = 'Enter the AI number, digits only.');
    if (!/^\d{4}-\d\d$/.test(cfg().month)) return void ($('msg').textContent = 'Choose a month.');
    result = P.verify(rows, cfg(), claim); view = result.explanations[0] || null;
    const v = $('verdict'); v.replaceChildren();
    const head = { match: "✓ The AI's number matches your rows.",
      explained: `✗ Off by ${money(Math.abs(result.gap))}. ${view?.length === 1 ? 'One cause' : view?.length + ' causes'} found, exact to the cent.`,
      ambiguous: `✗ Off by ${money(Math.abs(result.gap))}. ${result.explanations.length} different causes fit, so none is proven.`,
      unexplained: `✗ Off by ${money(Math.abs(result.gap))}. No explanation found. Do not use this number.` }[result.status];
    v.append(el('b', head));
    for (const [label, val, cls] of [['Recomputed from rows', result.truth, 'num t'], ['AI said', result.claim, 'num c']]) {
      const s = el('span', label, cls); s.append(el('strong', money(val))); v.append(s);
    }
    draw(); record();
  }

  function draw() {
    const top = Math.max(Math.abs(result.truth), Math.abs(result.claim), 1), y = c => c / top * 3.1;
    const bars = [{ label: 'Your rows', value: money(result.truth), from: 0, to: y(result.truth), color: '#009c8c' }];
    let level = result.truth;
    (view || []).forEach(c => { bars.push({ label: $('c').clientWidth < 500 ? 'Cause ' + bars.length : SHORT[c.key], value: signed(c.effect),
      /* steps are magnified so small causes stay visible; the numbers are exact */
      from: y(level), to: y(level) + Math.sign(c.effect) * Math.max(0.3, Math.abs(y(c.effect))), color: '#ffcb2e' }); level += c.effect; });
    bars.push({ label: "AI's number", value: money(result.claim), from: 0, to: y(result.claim), color: result.status === 'match' ? '#009c8c' : '#d81b6a' });
    scene.set(bars);
    const box = $('causes'); box.replaceChildren();
    (view || []).forEach((c, i) => {
      const b = el('button', c.title, 'cause'); b.setAttribute('aria-pressed', 'false');
      b.append(el('small', `${signed(c.effect)} · ${c.rows.length} rows · rule: ${c.rule}`));
      b.onclick = () => pick(i); box.append(b);
    });
    if (result.status === 'ambiguous') result.explanations.forEach((ex, n) => {
      const b = el('button', 'Show possibility ' + (n + 1), 'ghost'); b.onclick = () => { view = ex; draw(); }; box.append(b); });
    if (view) pick(0, false); else $('rowsec').hidden = true;
  }
  const SHORT = { include_cancelled: 'Cancelled', include_test: 'Test accounts', no_dedup: 'Duplicates', ignore_refunds: 'Refunds', utc_month: 'Time zone' };

  function mask(s) { return $('mask').checked && s ? s.replace(/^(.).*?(@.*)?$/, (_, a, d) => a + '•••' + (d || '')) : s; }
  function pick(i, highlight = true) {
    picked = i; const cause = view[i]; if (!cause) return;
    [...$('causes').querySelectorAll('.cause')].forEach((b, n) => b.setAttribute('aria-pressed', n === i));
    if (highlight) scene.select(i + 1);
    $('rowsec').hidden = false;
    $('rowtitle').textContent = `${cause.title}: ${cause.rows.length} rows, ${signed(cause.effect)}`;
    $('tbody').replaceChildren(...cause.rows.slice(0, 200).map(({ index, delta }) => {
      const r = rows[index], tr = document.createElement('tr');
      [r.order_id, mask(r.customer), r.status, r.is_test ? 'yes' : '', r.created_at_utc.replace('T', ' ').slice(0, 16), money(r.amount), r.refund ? money(r.refund) : '', signed(delta)]
        .forEach(t => tr.append(el('td', t)));
      return tr;
    }));
    if (cause.rows.length > 200) { const tr = el('tr'), td = el('td', `Showing 200 of ${cause.rows.length} rows.`); td.colSpan = 8; tr.append(td); $('tbody').append(tr); }
  }

  $('sample').onclick = useSample;
  $('verify').onclick = run;
  $('claim').onkeydown = e => { if (e.key === 'Enter') run(); };
  $('mask').onchange = () => view && pick(picked, false);
  $('month').onchange = $('offset').onchange = clearResult;
  $('file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      if (f.size > 5e6) throw new Error('File is over 5 MB.');
      const parsed = P.parseCSV(await f.text()); if (!parsed.length) throw new Error('No data rows.');
      $('claim').value = ''; load(parsed, f.name);
    } catch (err) { $('msg').textContent = err.message; }
    e.target.value = '';
  };
  $('askai').onclick = async () => {
    const key = $('key').value.trim();
    if (!rows || !key) return void ($('msg').textContent = !rows ? 'Load data first.' : 'Enter your Gemini key.');
    if (rows.length > 3000) return void ($('msg').textContent = 'Gemini demo is limited to 3000 rows.');
    $('msg').textContent = 'Asking Gemini…';
    const csv = 'order_id,amount,refund,status,is_test,created_at_utc\n' + rows.map(r => [r.order_id, r.amount / 100, r.refund / 100, r.status, r.is_test, r.created_at_utc].join(',')).join('\n');
    try {
      const out = await window.Gemini.ask(key, `What was net revenue in ${cfg().month}? Reply with the number only.\n\n${csv}`);
      const found = out.text.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
      if (!found) throw new Error('Gemini did not return a number.');
      $('claim').value = found[0]; source = source.split(' · ')[0] + ' · asked ' + out.model; run();
    } catch (err) { $('msg').textContent = err.message; }
  };
  $('export').onclick = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' }));
    a.download = 'rowproof-audit.json'; a.click(); URL.revokeObjectURL(a.href);
  };
  preview();
})();
