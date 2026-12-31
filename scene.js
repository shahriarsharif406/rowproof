/* Tiny 3D engine on 2D canvas: boxes, yaw/pitch camera, painter's sort, click picking. */
(function () {
  function Scene(canvas, onPick) {
    const ctx = canvas.getContext('2d');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let bars = [], yaw = -0.5, born = 0, drag = null, hits = [], sel = null, raf = 0, W = 0, H = 0;
    const pitch = 0.42;
    function size() {
      const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
      W = r.width; H = r.height; canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); draw(performance.now());
    }
    function project(x, y, z, k) {
      const cx = x * Math.cos(yaw) - z * Math.sin(yaw), cz = x * Math.sin(yaw) + z * Math.cos(yaw);
      const cy = y * Math.cos(pitch) - cz * Math.sin(pitch), depth = y * Math.sin(pitch) + cz * Math.cos(pitch);
      const f = 14 / (14 + depth);
      return [W / 2 + cx * k * f, H * 0.78 - cy * k * f, depth];
    }
    const shade = (hex, f) => '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.substr(i, 2), 16) * f))).toString(16).padStart(2, '0')).join('');
    function poly(pts, fill, stroke, width) {
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width || 1; ctx.stroke(); }
    }
    function draw(now) {
      ctx.clearRect(0, 0, W, H); hits = [];
      const n = Math.max(bars.length, 2), span = (n - 1) * 2.3;
      const k = Math.min(W / (span + 3.4), H / 6.4);
      for (let i = -6; i <= 6; i++) {
        poly([project(i, 0, -3, k), project(i, 0, 3, k)], null, 'rgba(42,14,58,.16)');
        if (Math.abs(i) <= 3) poly([project(-6, 0, i, k), project(6, 0, i, k)], null, 'rgba(42,14,58,.16)');
      }
      const list = bars.map((b, i) => ({ ...b, i, x: i * 2.3 - span / 2 }))
        .sort((a, b) => project(b.x, 0, 0, k)[2] - project(a.x, 0, 0, k)[2]);
      for (const b of list) {
        const p = still ? 1 : Math.max(0, Math.min(1, (now - born - b.i * 260) / 700)), e = 1 - Math.pow(1 - p, 3);
        if (!e) continue;
        const lift = b.i === sel ? 0.16 : 0, y0 = b.from + lift, y1 = b.from + (b.to - b.from) * e + lift;
        const lo = Math.min(y0, y1), hi = Math.max(y0, y1, lo + 0.05), s = 0.55;
        const v = (x, y, z) => project(b.x + x * s, y, z * s, k);
        poly([v(-1, 0, -1), v(1, 0, -1), v(1, 0, 1), v(-1, 0, 1)], 'rgba(90,20,30,.18)');
        const faces = [
          { q: [v(-1, lo, -1), v(1, lo, -1), v(1, hi, -1), v(-1, hi, -1)], f: 1 },
          { q: [v(1, lo, -1), v(1, lo, 1), v(1, hi, 1), v(1, hi, -1)], f: .72 },
          { q: [v(-1, lo, 1), v(-1, lo, -1), v(-1, hi, -1), v(-1, hi, 1)], f: .72 },
          { q: [v(1, lo, 1), v(-1, lo, 1), v(-1, hi, 1), v(1, hi, 1)], f: .85 }
        ].map(f => ({ ...f, d: f.q.reduce((t, p) => t + p[2], 0) })).sort((a, c) => c.d - a.d);
        faces.forEach(f => { poly(f.q, shade(b.color, f.f), '#2a0e3a', 1.2); hits.push({ i: b.i, q: f.q }); });
        const top = [v(-1, hi, -1), v(1, hi, -1), v(1, hi, 1), v(-1, hi, 1)];
        poly(top, shade(b.color, 1.28), b.i === sel ? '#fff' : '#2a0e3a', b.i === sel ? 3 : 1.2); hits.push({ i: b.i, q: top });
        const lp = [v(0, hi, 0)[0], Math.min(...top.map(q => q[1])) + 14];
        ctx.textAlign = 'center'; ctx.fillStyle = '#2a0e3a';
        ctx.font = '700 ' + (W < 500 ? 11 : 14) + 'px Bric, sans-serif'; ctx.fillText(b.label, lp[0], lp[1] - 36);
        ctx.font = (W < 500 ? 10 : 12) + 'px Plex, monospace'; ctx.fillText(b.value, lp[0], lp[1] - 21);
      }
    }
    function loop(now) { draw(now); if (now - born < bars.length * 260 + 800) raf = requestAnimationFrame(loop); }
    const inside = (q, x, y) => q.reduce((c, a, i) => { const b = q[(i + q.length - 1) % q.length];
      return (a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0] ? !c : c; }, false);
    canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, yaw, moved: false }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!drag) return; const d = e.clientX - drag.x; if (Math.abs(d) > 4) drag.moved = true;
      yaw = Math.max(-1.1, Math.min(1.1, drag.yaw + d / 220)); draw(performance.now()); });
    canvas.addEventListener('pointerup', e => { if (drag && !drag.moved) { const r = canvas.getBoundingClientRect();
      const h = [...hits].reverse().find(h => inside(h.q, e.clientX - r.left, e.clientY - r.top)); if (h) onPick(h.i); } drag = null; });
    addEventListener('resize', size);
    document.fonts.ready.then(() => draw(performance.now()));
    size();
    return {
      set(next) { bars = next; sel = null; born = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); },
      select(i) { sel = i; draw(performance.now()); }
    };
  }
  window.Scene = Scene;
})();
