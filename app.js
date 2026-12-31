(function () {
  const $ = id => document.getElementById(id);
  const P = window.RowProof;
  let rows = null, source = '', result = null, view = null, picked = 0;
  const log = [];
  const money = c => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = c => (c > 0 ? '+' : '−') + money(Math.abs(c));
  const cfg = () => ({ metric: $('metric').value, month: $('month').value, offset: Number($('offset').value),
    off: [...document.querySelectorAll('#rules input')].filter(b => !b.checked).map(b => b.value) });
  const show = c => $('metric').value === 'orders' ? (c / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) : money(c);
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
  const scene = window.Scene($('c'), i => { if (result && i > 0) pick(i - 1); });

  function preview() {
    scene.set([{ label: 'Your rows', value: '?', from: 0, to: 2.2, color: '#009c8c' }, { label: "AI's number", value: '?', from: 0, to: 2.9, color: '#d81b6a' }]);
  }
  function clearResult() {
    result = null; view = null; $('copy').hidden = true; $('causes').replaceChildren(); $('rowsec').hidden = true;
    $('verdict').replaceChildren(el('b', rows ? rows.length + ' rows loaded. Press Prove it.' : 'Load data first.'));
    preview();
  }
  function load(next, name) { rows = next; source = name; $('msg').textContent = ''; clearResult(); }

  function useSample(kind = 'explained') {
    load(P.sample(600, 11), 'sample shop data (synthetic)');
    $('mapping').hidden = true; $('tries').hidden = false;
    $('metric').value = 'revenue'; document.querySelectorAll('#rules input').forEach(b => b.checked = true);
    $('month').value = '2026-03'; $('offset').value = 6;
    /* a plausible AI answer: it counted test accounts and cut the month in UTC */
    const wrong = P.value(rows, cfg(), new Set(['include_test', 'utc_month'])), right = P.value(rows, cfg(), new Set());
    $('claim').value = { explained: (wrong / 100).toFixed(2), rounded: (wrong / 1e8).toFixed(3) + 'M',
      match: (right / 100).toFixed(2), unexplained: ((right * 1.137) / 100).toFixed(2) }[kind];
    run();
  }
  /* any CSV: let the user say which column is which */
  function askColumns(table, name) {
    const box = $('mapping'), map = P.guessMapping(table[0]); box.replaceChildren(el('b', 'Which column is which? (* needed)'));
    for (const field of Object.keys(P.FIELDS)) {
      const label = el('label', field.replace('_utc', ' (UTC)').replace(/_/g, ' ') + (P.REQUIRED.includes(field) ? ' *' : ''));
      const sel = document.createElement('select'); sel.append(new Option('none', -1), ...table[0].map((h, i) => new Option(h, i)));
      sel.value = map[field]; sel.onchange = () => map[field] = Number(sel.value); label.append(sel); box.append(label);
    }
    const go = el('button', 'Use these columns', 'primary'); box.append(go); box.hidden = false;
    go.onclick = () => {
      try { load(P.toRows(table, map), name); box.hidden = true; $('claim').value = ''; }
      catch (err) { $('msg').textContent = err.message; }
    };
  }
  async function fingerprint() {
    if (!crypto.subtle) return 'unavailable';
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rows)));
    return [...new Uint8Array(h)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  async function record() {
    const entry = { at: new Date().toISOString(), data: source, rows: rows.length, fingerprint: await fingerprint(), definition: P.METRICS[cfg().metric].name, ...cfg(), tolerance: result.tolerance / 100,
      claim: result.claim / 100, recomputed: result.truth / 100, status: result.status,
      causes: result.explanations[0]?.map(c => c.key) || [] };
    log.unshift(entry); $('auditsec').hidden = false;
    $('audit').prepend(el('li', `${entry.at.slice(11, 19)} UTC · ${entry.data} · data ${entry.fingerprint} · claim ${show(result.claim)} · recomputed ${show(result.truth)} · ${entry.status}`));
  }

  function run() {
    $('msg').textContent = '';
    const claim = P.findClaim($('claim').value);
    if (!rows) return void ($('msg').textContent = 'Load the sample or upload a CSV first.');
    if (!claim) return void ($('msg').textContent = 'Could not tell which number is the answer. Type it alone, for example 1162345.50 or 1.16M.');
    if (!/^\d{4}-\d\d$/.test(cfg().month)) return void ($('msg').textContent = 'Choose a month.');
    if (claim.read) $('msg').textContent = `Read ${claim.read} from the text you pasted.`;
    result = P.verify(rows, cfg(), claim.cents, claim.tolerance); view = result.explanations[0] || null;
    const v = $('verdict'); v.replaceChildren();
    const off = show(Math.abs(result.gap)), round = result.tolerance ? ` within rounding (±${show(result.tolerance)})` : ', exact';
    const head = { match: "✓ The AI's number matches your rows" + (result.tolerance ? round + '.' : '.'),
      explained: `✗ Off by ${off}. ${view?.length === 1 ? 'One cause' : view?.length + ' causes'} found${round}.`,
      ambiguous: `✗ Off by ${off}. ${result.explanations.length} different causes fit, so none is proven.`,
      unexplained: `✗ Off by ${off}. No explanation found. Do not use this number.` }[result.status];
    v.append(el('b', head));
    for (const [label, val, cls] of [['Recomputed from rows', result.truth, 'num t'], ['AI said', result.claim, 'num c']]) {
      const s = el('span', label, cls); s.append(el('strong', show(val))); v.append(s);
    }
    if (result.closest) v.append(el('span', `Lead, not proof: "${result.closest.keys.map(k => SHORT[k]).join(' + ')}" gets to ${show(result.closest.value)}, leaving ${show(Math.abs(result.closest.left))} unexplained.`, 'lead'));
    $('copy').hidden = false; $('copy').textContent = 'Copy the finding';
    draw(); record();
  }

  function draw() {
    const top = Math.max(Math.abs(result.truth), Math.abs(result.claim), 1), y = c => c / top * 3.1;
    const bars = [{ label: 'Your rows', value: show(result.truth), from: 0, to: y(result.truth), color: '#009c8c' }];
    let level = result.truth;
    (view || []).forEach(c => { bars.push({ label: $('c').clientWidth < 500 ? 'Cause ' + bars.length : SHORT[c.key], value: (c.effect > 0 ? '+' : '−') + show(Math.abs(c.effect)),
      /* steps are magnified so small causes stay visible; the numbers are exact */
      from: y(level), to: y(level) + Math.sign(c.effect) * Math.max(0.3, Math.abs(y(c.effect))), color: '#ffcb2e' }); level += c.effect; });
    bars.push({ label: "AI's number", value: show(result.claim), from: 0, to: y(result.claim), color: result.status === 'match' ? '#009c8c' : '#d81b6a' });
    scene.set(bars);
    const box = $('causes'); box.replaceChildren();
    (view || []).forEach((c, i) => {
      const b = el('button', c.title, 'cause'); b.setAttribute('aria-pressed', 'false');
      b.append(el('small', `${c.effect > 0 ? '+' : '−'}${show(Math.abs(c.effect))} · ${c.rows.length} rows · rule: ${c.rule}`));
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
    $('rowtitle').textContent = `${cause.title}: ${cause.rows.length} rows, ${cause.effect > 0 ? '+' : '−'}${show(Math.abs(cause.effect))}`;
    $('tbody').replaceChildren(...cause.rows.slice(0, 200).map(({ index, delta }) => {
      const r = rows[index], tr = document.createElement('tr');
      [r.order_id, mask(r.customer), r.status, r.is_test ? 'yes' : '', r.created_at_utc.replace('T', ' ').slice(0, 16), money(r.amount), r.refund ? money(r.refund) : '', signed(delta)]
        .forEach(t => tr.append(el('td', t)));
      return tr;
    }));
    if (cause.rows.length > 200) { const tr = el('tr'), td = el('td', `Showing 200 of ${cause.rows.length} rows.`); td.colSpan = 8; tr.append(td); $('tbody').append(tr); }
  }

  $('sample').onclick = () => useSample();
  document.querySelectorAll('#tries button').forEach(b => b.onclick = () => useSample(b.dataset.case));
  $('metric').onchange = clearResult;
  document.querySelectorAll('#rules input').forEach(b => b.onchange = clearResult);
  $('copy').onclick = async () => {
    const lines = [`${P.METRICS[cfg().metric].name}, ${cfg().month}: the AI said ${show(result.claim)}, the rows give ${show(result.truth)}.`,
      ...(view || []).map(c => `- ${c.title}: ${c.effect > 0 ? '+' : '−'}${show(Math.abs(c.effect))} (${c.rows.length} rows)`),
      { match: 'The number checks out.', explained: 'A match shows which mistake produces the number, not what the AI did.',
        ambiguous: 'More than one cause fits, so none is proven.', unexplained: 'No cause found. Do not use this number.' }[result.status]];
    try { await navigator.clipboard.writeText(lines.join('\n')); $('copy').textContent = 'Copied'; }
    catch { $('msg').textContent = 'Copy is blocked in this browser.'; }
  };
  $('verify').onclick = run;
  $('claim').onkeydown = e => { if (e.key === 'Enter') run(); };
  $('mask').onchange = () => view && pick(picked, false);
  $('month').onchange = $('offset').onchange = clearResult;
  $('file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      if (f.size > 5e6) throw new Error('File is over 5 MB.');
      const table = P.splitCSV(await f.text());
      if (table.length < 2) throw new Error('No data rows.');
      $('claim').value = ''; rows = null; clearResult(); $('tries').hidden = true; source = f.name;
      const map = P.guessMapping(table[0]);
      if (P.REQUIRED.every(k => map[k] >= 0)) { $('mapping').hidden = true; load(P.toRows(table, map), f.name); }
      else askColumns(table, f.name);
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
      const out = await window.Gemini.ask(key, `What was the ${P.METRICS[cfg().metric].name.toLowerCase()} in ${cfg().month}? Reply with the number only.\n\n${csv}`);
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
