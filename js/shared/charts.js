// Reads charts from Office files, draws them as crisp vector graphics, and writes new ones.
(function () {
  const DE = window.DE, { NS } = DE;
  const CN = (NS.CH = 'http://schemas.openxmlformats.org/drawingml/2006/chart'), A = NS.A, X = 'https://tirthadasbanerjee.com/ns/chart-dots';
  const kids = (el, n) => { const o = []; if (el) for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (!n || c.localName === n) o.push(c); return o; };
  const kid = (el, n) => { if (el) for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === n) return c; return null; };
  const val = (el, n) => { const e = kid(el, n); return e ? e.getAttribute('val') : null; };
  const on = (el, n, d) => { const e = kid(el, n); return !e ? d : !['0', 'false'].includes(e.getAttribute('val') || '1'); };
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  // Eight colors that stay apart for color-blind readers too (Okabe and Ito's set, reordered).
  const SAFE = (DE.CHART_COLORS = ['0072B2', 'E69F00', '009E73', 'CC79A7', '56B4E9', 'D55E00', '8C8C8C', 'B8A800']);

  // ---- reading ----
  // "theme" turns a drawing color into a hex value; "look" turns a reference such as Sheet1!A1:A5 into live values.
  function read(root, theme, look) {
    const space = root.localName === 'chartSpace' ? root : root.ownerDocument.documentElement, chart = kid(space, 'chart'), plot = kid(chart, 'plotArea');
    if (!plot) return null;
    const sp = { series: [], axes: {}, title: null, legend: null, style: {} };
    const text = (t) => (t ? [...t.getElementsByTagNameNS(A, 'p')].map((p) => [...p.getElementsByTagNameNS(A, 't')].map((e) => e.textContent).join('')).join('\n') : '');
    const tsize = (e) => { const d = e && (e.getElementsByTagNameNS(A, 'defRPr')[0] || e.getElementsByTagNameNS(A, 'rPr')[0]); return d && d.getAttribute('sz') ? +d.getAttribute('sz') / 100 : null; };
    const base = tsize(kid(space, 'txPr')) || 10; sp.size = base;
    const solid = (e) => { const f = kid(e, 'solidFill'); return f ? theme(f) : null; };
    const paint = (e) => { const s = kid(e, 'spPr'), l = kid(s, 'ln'); return { fill: s ? (kid(s, 'noFill') ? 'none' : solid(s) || (kid(s, 'gradFill') ? theme(kid(kid(s, 'gradFill'), 'gsLst').firstElementChild) : null)) : null, line: l ? (kid(l, 'noFill') ? 'none' : solid(l)) : null, w: l && l.getAttribute('w') ? +l.getAttribute('w') / 9525 : null, dash: l && val(l, 'prstDash') }; };
    const bg = paint(space); sp.bg = bg.fill; sp.border = bg.line;
    const nums = (e) => list(e, true), strs = (e) => list(e, false);
    const list = (e, num) => {
      if (!e) return null;
      const r = kid(e, 'numRef') || kid(e, 'strRef') || kid(e, 'multiLvlStrRef'), f = r && kid(r, 'f') && kid(r, 'f').textContent;
      const live = f && look ? look(f, num) : null;
      const c = r ? kid(r, 'numCache') || kid(r, 'strCache') || kid(r, 'multiLvlStrCache') : kid(e, 'numLit') || kid(e, 'strLit');
      const lv = c && c.localName === 'multiLvlStrCache' ? kid(c, 'lvl') : c, out = [], n = c ? +val(c, 'ptCount') || 0 : 0;
      if (live) { out.push(...live.v); out.fmt = live.fmt; } else { for (let i = 0; i < n; i++) out.push(null); kids(lv, 'pt').forEach((p) => { const v = kid(p, 'v') ? kid(p, 'v').textContent : ''; out[+p.getAttribute('idx')] = num || c.localName.startsWith('num') ? (v === '' || isNaN(+v) ? null : +v) : v; }); }
      out.f = f; if (!out.fmt && c && kid(c, 'formatCode')) out.fmt = kid(c, 'formatCode').textContent;
      return out;
    };
    const TYPES = { barChart: 'bar', bar3DChart: 'bar', lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', ofPieChart: 'pie', doughnutChart: 'doughnut', scatterChart: 'scatter', bubbleChart: 'bubble', radarChart: 'radar', stockChart: 'stock' };
    for (const g of kids(plot)) {
      const type = TYPES[g.localName]; if (!type) continue;
      const grp = { type, dir: val(g, 'barDir') || 'col', grouping: val(g, 'grouping') || 'standard', gap: +(val(g, 'gapWidth') ?? 150), overlap: +(val(g, 'overlap') ?? 0), vary: on(g, 'varyColors', false), hole: +(val(g, 'holeSize') || 50), smooth: type === 'line' && on(g, 'marker', false), style: val(g, 'scatterStyle'), radar: val(g, 'radarStyle'), start: +(val(g, 'firstSliceAng') || 0), ax: kids(g, 'axId').map((e) => e.getAttribute('val')) };
      const gl = kid(g, 'dLbls');
      for (const s of kids(g, 'ser')) {
        const p = paint(s), tx = kid(s, 'tx'), mk = kid(s, 'marker'), dl = kid(s, 'dLbls') || gl;
        const o = { ...grp, idx: +val(s, 'idx') || 0, order: +val(s, 'order') || 0, name: tx ? (kid(tx, 'v') ? kid(tx, 'v').textContent : (strs(tx) || []).filter((v) => v != null).join(' ')) : null, cats: strs(kid(s, 'cat')), vals: nums(kid(s, 'val') || kid(s, 'yVal')) || [], xs: nums(kid(s, 'xVal')), sizes: nums(kid(s, 'bubbleSize')), fill: p.fill, line: p.line, w: p.w, dash: p.dash, smooth: on(s, 'smooth', type !== 'line' && type !== 'scatter' ? false : type === 'scatter' && /smooth/i.test(grp.style || '')), marker: mk ? val(mk, 'symbol') : null, msize: mk ? +(val(mk, 'size') || 5) : 5, mpaint: mk ? paint(mk) : {}, pts: new Map(), el: s };
        kids(s, 'dPt').forEach((d) => o.pts.set(+val(d, 'idx'), paint(d)));
        if (dl && !on(dl, 'delete', false)) o.labels = { val: on(dl, 'showVal', false), cat: on(dl, 'showCatName', false), pct: on(dl, 'showPercent', false), ser: on(dl, 'showSerName', false), pos: val(dl, 'dLblPos'), fmt: kid(dl, 'numFmt') ? kid(dl, 'numFmt').getAttribute('formatCode') : null };
        o.err = kids(s, 'errBars').map((e) => { const t = val(e, 'errValType'); return { dir: val(e, 'errDir') || (type === 'bar' && grp.dir === 'bar' ? 'x' : 'y'), type: val(e, 'errBarType') || 'both', kind: t, v: +val(e, 'val') || 0, plus: nums(kid(e, 'plus')), minus: nums(kid(e, 'minus')), cap: !on(e, 'noEndCap', false) }; });
        o.trend = kids(s, 'trendline').map((e) => ({ type: val(e, 'trendlineType'), order: +(val(e, 'order') || 2), period: +(val(e, 'period') || 2), eq: on(e, 'dispEq', false), r2: on(e, 'dispRSqr', false), ...paint(e) }));
        sp.series.push(o);
      }
    }
    sp.series.sort((a, b) => a.order - b.order);
    for (const a of kids(plot)) if (/Ax$/.test(a.localName)) {
      const sc = kid(a, 'scaling'), t = kid(a, 'title'), p = paint(a);
      sp.axes[val(a, 'axId')] = { id: val(a, 'axId'), kind: a.localName, pos: val(a, 'axPos'), del: on(a, 'delete', false), min: sc && val(sc, 'min') != null ? +val(sc, 'min') : null, max: sc && val(sc, 'max') != null ? +val(sc, 'max') : null, log: sc && val(sc, 'logBase') ? +val(sc, 'logBase') : null, rev: sc && val(sc, 'orientation') === 'maxMin', title: t ? text(t) || 'Axis title' : null, tsize: tsize(t), size: tsize(kid(a, 'txPr')), grid: !!kid(a, 'majorGridlines'), gridLine: kid(a, 'majorGridlines') ? paint(kid(a, 'majorGridlines')).line : null, fmt: kid(a, 'numFmt') ? kid(a, 'numFmt').getAttribute('formatCode') : null, major: val(a, 'majorUnit') ? +val(a, 'majorUnit') : null, labels: val(a, 'tickLblPos') !== 'none', cross: val(a, 'crossAx'), line: p.line };
    }
    const t = kid(chart, 'title');
    if (t && !on(chart, 'autoTitleDeleted', false)) sp.title = text(kid(t, 'tx')) || (sp.series.length === 1 ? sp.series[0].name : 'Chart title'); else if (!t && !on(chart, 'autoTitleDeleted', false) && sp.series.length === 1 && kid(chart, 'autoTitleDeleted') === null) sp.title = sp.series[0].name;
    sp.titleSize = tsize(t); const lg = kid(chart, 'legend'); if (lg) sp.legend = { pos: val(lg, 'legendPos') || 'r', size: tsize(lg) };
    const dots = [...space.getElementsByTagNameNS(X, 'dots')][0]; const made = [...space.getElementsByTagNameNS(X, 'made')][0]; try { if (dots) sp.dots = JSON.parse(dots.textContent); if (made) sp.made = JSON.parse(made.textContent); } catch (e) { /* not ours */ }
    return sp;
  }

  // ---- drawing ----
  const nice = (lo, hi, n = 6) => { if (lo === hi) { hi = lo + 1; } const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), k = raw / p, s = (k <= 1 ? 1 : k <= 2 ? 2 : k <= 5 ? 5 : 10) * p; return s; };
  const fmtN = (v, f, step) => { if (f && f !== 'General' && DE.formatValue) return DE.formatValue(v, f).text.replace(/\u0001./g, ''); if (step && Math.abs(v) < 1e6 && step < 1) return v.toFixed(Math.min(8, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)))); return DE.general ? DE.general(+v.toPrecision(12)) : String(+v.toPrecision(12)); };
  let measureCtx;
  const wid = (t, s, b) => { if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d'); measureCtx.font = `${b ? '700 ' : ''}${s}px Arial, sans-serif`; return measureCtx.measureText(t).width; };
  const cutText = (t, s, w) => { t = String(t); if (wid(t, s) <= w) return t; while (t.length > 1 && wid(t + '…', s) > w) t = t.slice(0, -1); return t + '…'; };

  function draw(sp, W, H, o = {}) {
    const px = (pt) => (pt * 4) / 3, fs = px(sp.size || 10), out = [], pal = o.colors || SAFE, ink = o.ink || '#333';
    const T = (x, y, t, s, a = 'middle', extra = '') => String(t).split('\n').forEach((l, i) => out.push(`<text x="${r(x)}" y="${r(y + i * s * 1.2)}" font-size="${r(s)}" text-anchor="${a}" fill="${ink}" ${extra}>${esc(l)}</text>`));
    const r = (n) => Math.round(n * 100) / 100;
    const col = (i) => '#' + pal[i % pal.length].replace('#', ''), colorOf = (s, i) => (s.fill && s.fill !== 'none' ? '#' + s.fill : s.line && s.line !== 'none' ? '#' + s.line : col(i));
    out.push(`<rect width="${W}" height="${H}" fill="${sp.bg === 'none' ? 'none' : sp.bg ? '#' + sp.bg : o.bg || '#fff'}"/>`);
    let top = 8, bottom = H - 8, left = 8, right = W - 8;
    if (sp.title) { const s = px(sp.titleSize || (sp.size || 10) * 1.4); T(W / 2, top + s, sp.title, s, 'middle', 'font-weight="600"'); top += s * (1.2 * sp.title.split('\n').length) + 8; }
    const ser = sp.series.filter((s) => s.vals.length || s.type === 'pie'), round = ser.some((s) => s.type === 'pie' || s.type === 'doughnut');
    const cats0 = (ser.find((s) => s.cats) || {}).cats;
    const catName = (i) => { const c = cats0 && cats0[i]; if (c == null) return cats0 ? '' : String(i + 1); return typeof c === 'number' ? fmtN(c, cats0.fmt) : String(c); };
    // Legend
    if (sp.legend && ser.length) {
      const ls = px(sp.legend.size || sp.size || 10), items = (round ? (cats0 || ser[0].vals.map((_, i) => i + 1)).map((c, i) => ({ t: c ?? '', c: (ser[0].pts.get(i) || {}).fill ? '#' + ser[0].pts.get(i).fill : col(i), box: true })) : ser.map((s, i) => ({ t: s.name || 'Series ' + (i + 1), c: s.vary && s.type === 'bar' ? col(0) : colorOf(s, i), box: s.type === 'bar' || s.type === 'area' || s.type === 'bubble', mk: s.type === 'scatter' && s.line === 'none' })));
      const key = (x, y, k) => out.push(k.box || k.mk ? (k.mk ? `<circle cx="${r(x + ls * 0.6)}" cy="${r(y - ls * 0.35)}" r="${r(ls * 0.32)}" fill="${k.c}"/>` : `<rect x="${r(x)}" y="${r(y - ls * 0.75)}" width="${r(ls * 0.85)}" height="${r(ls * 0.85)}" fill="${k.c}"/>`) : `<path d="M${r(x)} ${r(y - ls * 0.35)}h${r(ls * 1.4)}" stroke="${k.c}" stroke-width="2.4"/>`);
      const p = sp.legend.pos;
      if (p === 't' || p === 'b') {
        const rows = [[]]; let w = 0; items.forEach((k) => { k.t = cutText(k.t, ls, W * 0.6); const iw = wid(k.t, ls) + ls * 2.6; if (w + iw > W - 24 && rows[rows.length - 1].length) { rows.push([]); w = 0; } rows[rows.length - 1].push([k, iw]); w += iw; });
        const h = rows.length * ls * 1.5; let y = p === 't' ? top + ls : bottom - h + ls;
        for (const q of rows) { let x = (W - q.reduce((a, b) => a + b[1], 0)) / 2; for (const [k, iw] of q) { key(x, y, k); T(x + ls * (k.box ? 1.2 : 1.7), y, k.t, ls, 'start'); x += iw; } y += ls * 1.5; }
        if (p === 't') top += h + 4; else bottom -= h + 6;
      } else {
        const max = Math.max(4, Math.floor((bottom - top) / (ls * 1.5))), show = items.slice(0, max), lw = Math.min(W * 0.35, Math.max(...show.map((k) => wid(k.t, ls))) + ls * 2.2); let y = (top + bottom) / 2 - (show.length * ls * 1.5) / 2 + ls; const x = p === 'l' ? left : right - lw;
        for (const k of show) { key(x, y, k); T(x + ls * (k.box ? 1.2 : 1.7), y, cutText(k.t, ls, lw - ls * 2), ls, 'start'); y += ls * 1.5; }
        if (p === 'l') left += lw + 8; else right -= lw + 10;
      }
    }
    if (!ser.length) { T(W / 2, H / 2, 'No data to show', fs); return svg(out, W, H); }
    if (round) { pies(ser, left, top, right, bottom); return svg(out, W, H); }
    if (ser[0].type === 'radar') { radar(ser, left, top, right, bottom); return svg(out, W, H); }

    // Axes: each group of series uses one bottom and one side axis.
    const horiz = ser.some((s) => s.type === 'bar' && s.dir === 'bar');
    const axOf = (s) => { const l = (s.ax || []).map((i) => sp.axes[i]).filter(Boolean); const v = s.type === 'scatter' || s.type === 'bubble'; let y = v ? l.find((a) => a.pos === 'l' || a.pos === 'r') : l.find((a) => a.kind === 'valAx'), x = l.find((a) => a !== y); return { x: x || { del: false, labels: true, grid: false }, y: y || { del: false, labels: true, grid: true } }; };
    const groups = []; ser.forEach((s, i) => { s.i = i; const a = axOf(s), k = (a.y.id || 'y'); let g = groups.find((q) => q.k === k); if (!g) groups.push((g = { k, ...a, s: [] })); g.s.push(s); if (g.x.del && !a.x.del) g.x = a.x; });
    const xy = ser.every((s) => s.type === 'scatter' || s.type === 'bubble'), nCat = Math.max(1, ...ser.map((s) => Math.max(s.vals.length, xy ? 0 : (s.cats || []).length)));
    const errOf = (s, i, e, up) => { const v = s.vals[i]; if (v == null) return 0; if (up ? e.type === 'minus' : e.type === 'plus') return 0; if (e.kind === 'fixedVal') return e.v; if (e.kind === 'percentage') return Math.abs((v * e.v) / 100); if (e.kind === 'cust') { const l = up ? e.plus : e.minus; return Math.abs((l && (l[i] ?? (l.length === 1 ? l[0] : 0))) || 0); } const q = s.vals.filter((z) => z != null), m = q.reduce((a, b) => a + b, 0) / q.length, sd = Math.sqrt(q.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, q.length - 1)); return e.kind === 'stdErr' ? sd / Math.sqrt(q.length) : sd * (e.v || 1); };
    for (const g of groups) {
      let lo = Infinity, hi = -Infinity; const see = (v) => { if (v != null && isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } };
      for (const type of new Set(g.s.map((s) => s.type))) {
        const l = g.s.filter((s) => s.type === type), st = /stacked/i.test(l[0].grouping) && (type === 'bar' || type === 'area' || type === 'line'), pct = l[0].grouping === 'percentStacked';
        l.forEach((s) => { s.stacked = st; s.y0 = []; s.y1 = []; });
        for (let i = 0; i < nCat; i++) { let up = 0, dn = 0; const tot = pct ? l.reduce((a, s) => a + Math.abs(s.vals[i] || 0), 0) || 1 : 1; for (const s of l) { let v = s.vals[i]; if (st) { v = (v || 0) / (pct ? tot : 1); if (v >= 0) { s.y0[i] = up; up += v; s.y1[i] = up; } else { s.y0[i] = dn; dn += v; s.y1[i] = dn; } see(up); see(dn); } else { s.y1[i] = v; if (v != null && typeof v === 'number') { see(v); (s.err || []).forEach((e) => { if (e.dir === 'y' || (horiz && e.dir === 'x')) { see(v + errOf(s, i, e, true)); see(v - errOf(s, i, e, false)); } }); } } } }
        g.pct = g.pct || pct; if (type === 'bar' || type === 'area') see(0);
      }
      if (sp.dots) sp.dots.forEach((l) => l.forEach(see));
      if (!isFinite(lo)) { lo = 0; hi = 1; }
      const a = g.y; g.log = a.log;
      if (g.log) { lo = Math.pow(g.log, Math.floor(Math.log(Math.max(lo, 1e-300)) / Math.log(g.log))); hi = Math.pow(g.log, Math.ceil(Math.log(Math.max(hi, lo * 10)) / Math.log(g.log))); } else {
        if (a.min == null && lo > 0 && lo < (hi - lo) * 5) lo = 0; if (a.max == null && hi < 0 && -hi < (hi - lo) * 5) hi = 0;
        g.step = a.major || nice(a.min ?? lo, a.max ?? hi, Math.max(3, Math.min(8, (horiz ? right - left : bottom - top) / (horiz ? 70 : 42)))); if (g.pct) { g.step = 0.2; }
        const pad = (hi - lo) * 0.05; if (a.min == null) lo = Math.floor((lo < 0 || lo !== 0 ? lo - (lo === 0 ? 0 : pad * 0.2) : 0) / g.step + 1e-9) * g.step; if (a.max == null) hi = g.pct ? 1 : Math.ceil((hi === 0 ? 0 : hi + pad) / g.step - 1e-9) * g.step;
      }
      if (a.min != null) lo = a.min; if (a.max != null) hi = a.max; if (hi <= lo) hi = lo + 1;
      Object.assign(g, { lo, hi }); g.fmt = g.pct ? '0%' : a.fmt && a.fmt !== 'General' ? a.fmt : (g.s[0].vals.fmt || 'General');
      g.ticks = []; if (g.log) for (let v = lo; v <= hi * 1.0001; v *= g.log) g.ticks.push(v); else for (let v = Math.ceil(lo / g.step - 1e-9) * g.step, k = 0; v <= hi + g.step * 1e-6 && k < 200; v += g.step, k++) g.ticks.push(Math.abs(v) < g.step * 1e-9 ? 0 : v);
    }
    const G = groups[0], G2 = groups[1], ys = px(G.y.size || sp.size || 10), xs = px(G.x.size || sp.size || 10);
    // Bottom axis for scatter charts
    let X0 = null;
    if (xy) { let lo = Infinity, hi = -Infinity; ser.forEach((s) => (s.xs || s.vals.map((_, i) => i + 1)).forEach((v) => { if (typeof v === 'number') { lo = Math.min(lo, v); hi = Math.max(hi, v); } })); if (!isFinite(lo)) { lo = 0; hi = 1; } const a = G.x; if (a.log) { lo = Math.pow(a.log, Math.floor(Math.log(Math.max(lo, 1e-300)) / Math.log(a.log))); hi = Math.pow(a.log, Math.ceil(Math.log(Math.max(hi, lo * 10)) / Math.log(a.log))); X0 = { lo: a.min ?? lo, hi: a.max ?? hi, log: a.log, ticks: [] }; for (let v = X0.lo; v <= X0.hi * 1.0001; v *= a.log) X0.ticks.push(v); } else { if (a.min == null && lo > 0 && lo < (hi - lo) * 0.7) lo = 0; const st = a.major || nice(a.min ?? lo, a.max ?? hi, Math.max(3, Math.min(9, (right - left) / 75))); lo = a.min ?? Math.floor(lo / st + 1e-9) * st; hi = a.max ?? Math.ceil(hi / st - 1e-9) * st; if (hi <= lo) hi = lo + st; X0 = { lo, hi, step: st, ticks: [] }; for (let v = Math.ceil(lo / st - 1e-9) * st, k = 0; v <= hi + st * 1e-6 && k < 200; v += st, k++) X0.ticks.push(Math.abs(v) < st * 1e-9 ? 0 : v); } }
    const tl = (g, v) => fmtN(v, g.fmt, g.step), showY = !G.y.del && G.y.labels !== false, showX = !G.x.del && G.x.labels !== false;
    const side = horiz ? G.x : G.y, base = horiz ? G.y : G.x, ss = horiz ? xs : ys, bs = horiz ? ys : xs;
    if (side.title && !side.del) { const s = px(side.tsize || sp.size || 10); T(0, 0, side.title.replace(/\n/g, ' '), s, 'middle', `transform="translate(${r(left + s)} ${r((top + bottom) / 2)}) rotate(-90)"`); left += s * 1.5; }
    if (base.title && !base.del) { const s = px(base.tsize || sp.size || 10); T((left + right) / 2, bottom - s * 0.2, base.title.replace(/\n/g, ' '), s); bottom -= s * 1.5; }
    if (G2 && !horiz && G2.y.title && !G2.y.del) { const s = px(G2.y.tsize || sp.size || 10); T(0, 0, G2.y.title, s, 'middle', `transform="translate(${r(right - s * 0.3)} ${r((top + bottom) / 2)}) rotate(-90)"`); right -= s * 1.5; }
    const catList = Array.from({ length: nCat }, (_, i) => catName(i));
    if (horiz ? showX : showY) left += (horiz ? Math.min(W * 0.35, Math.max(...catList.map((t) => wid(t, ss)))) : Math.max(...G.ticks.map((v) => wid(tl(G, v), ss)))) + 9; else left += 4;
    if (G2 && !horiz && !G2.y.del && G2.y.labels !== false) right -= Math.max(...G2.ticks.map((v) => wid(tl(G2, v), ys))) + 9; else right -= 6;
    if (xy && X0.ticks.length) right -= Math.max(6, wid(fmtN(X0.ticks[X0.ticks.length - 1], G.x.fmt, X0.step), xs) / 2); else if (horiz && showY) right -= wid(tl(G, G.ticks[G.ticks.length - 1]), ys) / 2;
    let tilt = 0; const slot = (right - left) / nCat;
    if (horiz ? showY : showX) { if (!horiz && !xy) { const m = Math.max(...catList.map((t) => wid(t, bs))); if (m > slot * 0.96 && nCat <= 60) { tilt = Math.min(m, 120) > 0 ? (slot < bs * 1.6 ? 90 : 40) : 0; bottom -= Math.min((tilt === 90 ? Math.min(m, 130) : Math.min(m, 130) * 0.66 + bs * 0.6), H * 0.4) + 8; } else bottom -= bs * 1.5; } else bottom -= bs * 1.5; }
    top += 4; const pw = Math.max(10, right - left), ph = Math.max(10, bottom - top);
    const scale = (g) => (v) => { const k = g.log ? (Math.log(Math.max(v, 1e-300)) - Math.log(g.lo)) / (Math.log(g.hi) - Math.log(g.lo)) : (v - g.lo) / (g.hi - g.lo); const q = g.y.rev ? 1 - k : k; return horiz ? left + q * pw : bottom - q * ph; };
    groups.forEach((g) => (g.at = scale(g)));
    const slotW = (horiz ? ph : pw) / nCat, between = ser.some((s) => s.type === 'bar') || !ser.every((s) => s.type === 'area'), catAt = (i) => { const k = between ? (i + 0.5) * slotW : nCat > 1 ? (i * (horiz ? ph : pw)) / (nCat - 1) : pw / 2; const rev = G.x.rev; return horiz ? (rev ? top + k : bottom - k) : rev ? right - k : left + k; };
    const xAt = !X0 ? (v) => left + ((v - 0.5) / nCat) * pw : ((v) => { const k = X0.log ? (Math.log(Math.max(v, 1e-300)) - Math.log(X0.lo)) / (Math.log(X0.hi) - Math.log(X0.lo)) : (v - X0.lo) / (X0.hi - X0.lo); return G.x.rev ? right - k * pw : left + k * pw; });
    // Grid lines and labels
    const gl = (e) => (e.gridLine && e.gridLine !== 'none' ? '#' + e.gridLine : o.grid || '#dcdcdc'), axl = o.axis || '#808080';
    if (!G.y.del || G.y.grid) for (const v of G.ticks) { const p = r(G.at(v)); if (G.y.grid) out.push(horiz ? `<path d="M${p} ${r(top)}V${r(bottom)}" stroke="${gl(G.y)}"/>` : `<path d="M${r(left)} ${p}H${r(right)}" stroke="${gl(G.y)}"/>`); if (showY) { if (horiz) T(p, bottom + bs * 1.2, tl(G, v), bs); else T(left - 6, p + ss * 0.35, tl(G, v), ss, 'end'); } }
    if (G2 && !G2.y.del && !horiz) for (const v of G2.ticks) T(right + 6, G2.at(v) + ys * 0.35, tl(G2, v), ys, 'start');
    if (X0) for (const v of X0.ticks) { const p = r(xAt(v)); if (G.x.grid) out.push(`<path d="M${p} ${r(top)}V${r(bottom)}" stroke="${gl(G.x)}"/>`); if (showX) T(p, bottom + bs * 1.2, fmtN(v, G.x.fmt, X0.step), bs); } else if (showX) {
      const every = horiz ? Math.ceil((ss * 1.1) / slotW) : tilt ? Math.ceil((bs * 1.15) / slotW) : Math.max(1, Math.ceil(Math.max(...catList.map((t) => wid(t, bs))) / slotW));
      for (let i = 0; i < nCat; i += every) { const p = catAt(i); if (horiz) T(left - 6, p + ss * 0.35, cutText(catList[i], ss, W * 0.35), ss, 'end'); else if (tilt) T(0, 0, cutText(catList[i], bs, 130), bs, 'end', `transform="translate(${r(p + bs * 0.35)} ${r(bottom + bs * 0.9)}) rotate(-${tilt})"`); else T(p, bottom + bs * 1.2, catList[i], bs); }
    }
    const clip = 'c' + Math.random().toString(36).slice(2, 8); out.push(`<clipPath id="${clip}"><rect x="${r(left - 1)}" y="${r(top - 1)}" width="${r(pw + 2)}" height="${r(ph + 2)}"/></clipPath>`);
    const zero = (g) => g.at(g.log ? g.lo : Math.max(g.lo, Math.min(g.hi, 0)));
    const label = (s, i, x, y, v, a = 'middle') => { const l = s.labels; if (!l || !(l.val || l.cat || l.ser || l.pct)) return; T(x, y, [l.ser && s.name, l.cat && catList[i], (l.val || l.pct) && fmtN(v, l.fmt && l.fmt !== 'General' ? l.fmt : s.vals.fmt)].filter((q) => q || q === 0).join(', '), fs * 0.95, a); };
    const dash = (d) => (d && d !== 'solid' ? ` stroke-dasharray="${/dot/i.test(d) && !/dash/i.test(d) ? '2 3' : /lg/i.test(d) ? '9 4' : '5 3'}"` : '');
    const mark = (x, y, s, c, k) => { const z = s.msize * 0.67, f = s.mpaint && s.mpaint.fill ? (s.mpaint.fill === 'none' ? 'none' : '#' + s.mpaint.fill) : c, ln = s.mpaint && s.mpaint.line && s.mpaint.line !== 'none' ? '#' + s.mpaint.line : c; const sty = `fill="${f}" stroke="${ln}"`; x = r(x); y = r(y); switch (k) { case 'square': return `<rect x="${r(x - z)}" y="${r(y - z)}" width="${r(z * 2)}" height="${r(z * 2)}" ${sty}/>`; case 'diamond': return `<path d="M${x} ${r(y - z * 1.25)}l${r(z * 1.25)} ${r(z * 1.25)}l${r(-z * 1.25)} ${r(z * 1.25)}l${r(-z * 1.25)} ${r(-z * 1.25)}z" ${sty}/>`; case 'triangle': return `<path d="M${x} ${r(y - z * 1.1)}l${r(z * 1.15)} ${r(z * 2)}h${r(-z * 2.3)}z" ${sty}/>`; case 'x': case 'star': return `<path d="M${r(x - z)} ${r(y - z)}l${r(2 * z)} ${r(2 * z)}m0 ${r(-2 * z)}l${r(-2 * z)} ${r(2 * z)}" fill="none" stroke="${ln}" stroke-width="1.5"/>`; case 'plus': return `<path d="M${r(x - z)} ${y}h${r(2 * z)}M${x} ${r(y - z)}v${r(2 * z)}" fill="none" stroke="${ln}" stroke-width="1.5"/>`; case 'dash': return `<path d="M${r(x - z)} ${y}h${r(2 * z)}" stroke="${ln}" stroke-width="2.5"/>`; default: return `<circle cx="${x}" cy="${y}" r="${r(z)}" ${sty}/>`; } };
    const AUTO = ['circle', 'square', 'triangle', 'diamond', 'x', 'plus'];
    const smoothPath = (p) => { let d = `M${r(p[0][0])} ${r(p[0][1])}`; for (let i = 0; i < p.length - 1; i++) { const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c; d += `C${r(b[0] + (c[0] - a[0]) / 6)} ${r(b[1] + (c[1] - a[1]) / 6)} ${r(c[0] - (e[0] - b[0]) / 6)} ${r(c[1] - (e[1] - b[1]) / 6)} ${r(c[0])} ${r(c[1])}`; } return d; };
    const whisk = (g, x, y0, y1, cap) => { const k = cap ? 4.5 : 0; out.push(horiz ? `<path d="M${r(y0)} ${r(x)}H${r(y1)}${k ? `M${r(y0)} ${r(x - k)}v${2 * k}M${r(y1)} ${r(x - k)}v${2 * k}` : ''}" stroke="${ink}" stroke-width="1.3" fill="none"/>` : `<path d="M${r(x)} ${r(y0)}V${r(y1)}${k ? `M${r(x - k)} ${r(y0)}h${2 * k}M${r(x - k)} ${r(y1)}h${2 * k}` : ''}" stroke="${ink}" stroke-width="1.3" fill="none"/>`); };
    out.push(`<g clip-path="url(#${clip})">`);
    for (const g of groups) for (const s of g.s.filter((q) => q.type === 'area').reverse()) { const p = s.y1.map((v, i) => [catAt(i), g.at(v || 0)]), q = s.y1.map((_, i) => [catAt(i), s.stacked ? g.at(s.y0[i]) : zero(g)]).reverse(); out.push(`<path d="M${p.concat(q).map((z) => r(z[0]) + ' ' + r(z[1])).join('L')}z" fill="${colorOf(s, s.i)}" ${s.stacked ? '' : 'fill-opacity=".75"'}/>`); }
    for (const g of groups) {
      const bars = g.s.filter((s) => s.type === 'bar'); if (!bars.length) continue;
      const st = bars[0].stacked, n = st ? 1 : bars.length, ov = st ? 0 : bars[0].overlap / 100, bw = slotW / (n - (n - 1) * ov + bars[0].gap / 100);
      bars.forEach((s, k) => { for (let i = 0; i < nCat; i++) { const v = s.y1[i]; if (v == null || typeof v !== 'number') continue; const mid = catAt(i), at0 = mid + (st ? -bw / 2 : (horiz && !G.x.rev ? -1 : 1) * ((k - (n - 1) / 2) * bw * (1 - ov)) - bw / 2), a = st ? g.at(s.y0[i]) : zero(g), b = g.at(v), c = s.pts.get(i) && s.pts.get(i).fill && s.pts.get(i).fill !== 'none' ? '#' + s.pts.get(i).fill : s.vary && ser.length === 1 ? col(i) : colorOf(s, s.i), ln = s.line && s.line !== 'none' && s.fill ? ` stroke="#${s.line}" stroke-width="${s.w || 1}"` : ''; const f = s.fill === 'none' ? 'none' : c;
        out.push(horiz ? `<rect x="${r(Math.min(a, b))}" y="${r(at0)}" width="${r(Math.abs(b - a))}" height="${r(bw)}" fill="${f}"${ln}/>` : `<rect x="${r(at0)}" y="${r(Math.min(a, b))}" width="${r(bw)}" height="${r(Math.abs(b - a))}" fill="${f}"${ln}/>`);
        s.err.forEach((e) => whisk(g, at0 + bw / 2, g.at(v - errOf(s, i, e, false)), g.at(v + errOf(s, i, e, true)), e.cap));
        const inside = st || /ctr|inEnd|inBase/.test((s.labels || {}).pos || ''); if (horiz) label(s, i, inside ? (a + b) / 2 : b + 5, at0 + bw / 2 + fs * 0.35, s.vals[i], inside ? 'middle' : 'start'); else label(s, i, at0 + bw / 2, inside ? (a + b) / 2 + fs * 0.35 : v < 0 ? b + fs * 1.1 : b - 4, s.vals[i]);
      } });
      if (sp.dots && !horiz) sp.dots.forEach((l, i) => { const mid = catAt(i); beeswarm(l.map((v) => g.at(v)), bw * 0.8, 3.2).forEach(([dx, y]) => out.push(`<circle cx="${r(mid + dx)}" cy="${r(y)}" r="3.2" fill="#fff" fill-opacity=".85" stroke="${ink}" stroke-width="1.1"/>`)); });
    }
    for (const g of groups) g.s.forEach((s) => {
      if (s.type !== 'line' && s.type !== 'scatter' && s.type !== 'bubble' && s.type !== 'stock') return;
      const c = colorOf(s, s.i), v2 = s.type === 'scatter' || s.type === 'bubble', lc = s.line && s.line !== 'none' ? '#' + s.line : c;
      const pts = s.y1.map((v, i) => { if (v == null || typeof v !== 'number') return null; const x = v2 ? (s.xs ? s.xs[i] : i + 1) : null; if (v2 && typeof x !== 'number') return null; return [v2 ? xAt(x) : catAt(i), g.at(v), i]; });
      if (s.type === 'bubble') { const m = Math.max(...(s.sizes || [1]).map((z) => Math.abs(z || 0))) || 1; pts.forEach((p) => { if (p) out.push(`<circle cx="${r(p[0])}" cy="${r(p[1])}" r="${r(Math.sqrt(Math.abs((s.sizes || [])[p[2]] ?? 1) / m) * Math.min(pw, ph) * 0.11)}" fill="${c}" fill-opacity=".65"/>`); }); return; }
      const runs = [[]]; pts.forEach((p) => { if (p) runs[runs.length - 1].push(p); else if (runs[runs.length - 1].length && s.type === 'line') runs.push([]); });
      s.err.forEach((e) => pts.forEach((p) => { if (!p) return; const v = s.vals[p[2]]; if (e.dir === 'x' && v2) { const x = s.xs[p[2]], es = errOf({ ...s, vals: s.xs }, p[2], e, true), y = r(p[1]); out.push(`<path d="M${r(xAt(x - es))} ${y}H${r(xAt(x + es))}" stroke="${ink}" stroke-width="1.3"/>`); } else whisk(g, p[0], g.at(v - errOf(s, p[2], e, false)), g.at(v + errOf(s, p[2], e, true)), e.cap); }));
      if (s.type !== 'stock' && s.line !== 'none' && !(v2 && s.style === 'lineMarker' && s.line === 'none')) runs.forEach((q) => { if (q.length > 1) out.push(`<path d="${s.smooth ? smoothPath(q) : 'M' + q.map((z) => r(z[0]) + ' ' + r(z[1])).join('L')}" fill="none" stroke="${lc}" stroke-width="${r(s.w || 2.8)}" stroke-linejoin="round" stroke-linecap="round"${dash(s.dash)}/>`); });
      const mk = s.marker || (v2 ? 'auto' : s.type === 'line' && s.style === undefined ? null : null); if (mk && mk !== 'none') { const k = mk === 'auto' ? AUTO[s.i % 6] : mk; const l = pts.filter(Boolean); if (l.length < 20000) l.forEach((p) => { const pc = s.pts.get(p[2]); out.push(mark(p[0], p[1], s, pc && pc.fill && pc.fill !== 'none' ? '#' + pc.fill : c, k)); }); }
      pts.forEach((p) => { if (p) label(s, p[2], p[0], p[1] - 7, s.vals[p[2]]); });
      (s.trend || []).forEach((t) => { const f = fitLine(s, v2, t); if (!f) return; const lo = f.x0, hi = f.x1, q = []; for (let k = 0; k <= 60; k++) { const x = lo + ((hi - lo) * k) / 60, y = f.at(x); if (isFinite(y)) q.push([v2 ? xAt(x) : catAt(x - 1), g.at(y)]); } if (q.length > 1) out.push(`<path d="M${q.map((z) => r(z[0]) + ' ' + r(z[1])).join('L')}" fill="none" stroke="${t.line && t.line !== 'none' ? '#' + t.line : lc}" stroke-width="${t.w || 1.6}" stroke-dasharray="5 4"/>`); const tx = [t.eq && f.eq, t.r2 && 'R² = ' + f.r2.toFixed(4)].filter(Boolean).join('\n'); if (tx) T(right - 8, top + fs * 1.2, tx, fs, 'end'); });
    });
    out.push('</g>');
    if (!G.y.del && G.y.line !== 'none' && !horiz) out.push(`<path d="M${r(left)} ${r(top)}V${r(bottom)}" stroke="${axl}"/>`);
    const zl = xy ? bottom : zero(G); if (!G.x.del && G.x.line !== 'none') out.push(horiz ? `<path d="M${r(zl)} ${r(top)}V${r(bottom)}" stroke="${axl}"/>` : `<path d="M${r(left)} ${r(zl)}H${r(right)}" stroke="${axl}"/>`);
    return svg(out, W, H);

    function pies(l, x0, y0, x1, y1) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.max(5, Math.min(x1 - x0, y1 - y0) / 2 - (l.some((s) => s.labels) ? fs * 1.2 : 4)), don = l[0].type === 'doughnut', h = don ? (R * l[0].hole) / 100 : 0, w = (R - h) / l.length;
      l.forEach((s, k) => { const v = s.vals.map((q) => Math.max(0, q || 0)), tot = v.reduce((a, b) => a + b, 0) || 1; let a = (s.start * Math.PI) / 180 - Math.PI / 2; const ro = don ? h + w * (k + 1) : R, ri = don ? h + w * k : 0; if (!don && k) return;
        v.forEach((q, i) => { if (!q) return; const b = a + (q / tot) * Math.PI * 2, m = (a + b) / 2, big = b - a > Math.PI ? 1 : 0, P = (t, e) => `${r(cx + Math.cos(t) * e)} ${r(cy + Math.sin(t) * e)}`, pt = s.pts.get(i), c = pt && pt.fill && pt.fill !== 'none' ? '#' + pt.fill : col(i);
          if (q / tot > 0.99999) out.push(`<path fill-rule="evenodd" d="M${r(cx - ro)} ${r(cy)}a${r(ro)} ${r(ro)} 0 1 0 ${r(2 * ro)} 0a${r(ro)} ${r(ro)} 0 1 0 ${r(-2 * ro)} 0${ri ? `M${r(cx - ri)} ${r(cy)}a${r(ri)} ${r(ri)} 0 1 0 ${r(2 * ri)} 0a${r(ri)} ${r(ri)} 0 1 0 ${r(-2 * ri)} 0` : ''}z" fill="${c}"/>`); else out.push(ri ? `<path d="M${P(a, ro)}A${r(ro)} ${r(ro)} 0 ${big} 1 ${P(b, ro)}L${P(b, ri)}A${r(ri)} ${r(ri)} 0 ${big} 0 ${P(a, ri)}z" fill="${c}" stroke="#fff"/>` : `<path d="M${r(cx)} ${r(cy)}L${P(a, ro)}A${r(ro)} ${r(ro)} 0 ${big} 1 ${P(b, ro)}z" fill="${c}" stroke="#fff"/>`);
          const lb = s.labels; if (lb && (lb.val || lb.pct || lb.cat)) { const t = [lb.cat && catP(i), lb.val && fmtN(q, lb.fmt || s.vals.fmt), lb.pct && Math.round((q / tot) * 100) + '%'].filter(Boolean).join(', '), far = /outEnd|bestFit/.test(lb.pos || '') && !don, d = far ? ro + fs * 0.9 : don ? (ro + ri) / 2 : ro * 0.68; if (b - a > 0.12) out.push(`<text x="${r(cx + Math.cos(m) * d)}" y="${r(cy + Math.sin(m) * d + fs * 0.35)}" font-size="${r(fs)}" text-anchor="${far ? (Math.cos(m) > 0.2 ? 'start' : Math.cos(m) < -0.2 ? 'end' : 'middle') : 'middle'}" fill="${far ? ink : '#fff'}">${esc(t)}</text>`); }
          a = b; }); });
      function catP(i) { return cats0 && cats0[i] != null ? String(cats0[i]) : String(i + 1); }
    }
    function radar(l, x0, y0, x1, y1) {
      const n = Math.max(...l.map((s) => s.vals.length)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + fs * 0.4, R = Math.max(10, Math.min(x1 - x0, y1 - y0) / 2 - fs * 2), max = Math.max(...l.flatMap((s) => s.vals.map((v) => v || 0))), st = nice(0, max, 4), hi = Math.ceil(max / st) * st || 1, P = (i, v) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return `${r(cx + (Math.cos(a) * R * v) / hi)} ${r(cy + (Math.sin(a) * R * v) / hi)}`; };
      for (let v = st; v <= hi + 1e-9; v += st) out.push(`<path d="M${Array.from({ length: n }, (_, i) => P(i, v)).join('L')}z" fill="none" stroke="#ccc"/>`);
      for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI - Math.PI / 2; out.push(`<path d="M${r(cx)} ${r(cy)}L${P(i, hi)}" stroke="#ddd"/>`); T(cx + Math.cos(a) * (R + fs * 0.7), cy + Math.sin(a) * (R + fs * 0.9) + fs * 0.35, catName(i), fs, Math.cos(a) > 0.2 ? 'start' : Math.cos(a) < -0.2 ? 'end' : 'middle'); }
      l.forEach((s, k) => out.push(`<path d="M${s.vals.map((v, i) => P(i, v || 0)).join('L')}z" fill="${s.radar === 'filled' ? colorOf(s, k) : 'none'}" fill-opacity=".5" stroke="${colorOf(s, k)}" stroke-width="2.2"/>`));
    }
  }
  // Spreads dots sideways so that they do not cover each other.
  const beeswarm = (ys, w, rad) => { const done = []; return ys.map((y) => { for (let k = 0; ; k++) { const dx = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * rad * 1.1; if (Math.abs(dx) > w / 2 || done.every(([a, b]) => (a - dx) ** 2 + (b - y) ** 2 > (rad * 2) ** 2)) { const p = [Math.abs(dx) > w / 2 ? (Math.random() - 0.5) * w : dx, y]; done.push(p); return p; } } }); };
  function fitLine(s, xy, t) {
    const X = [], Y = []; s.vals.forEach((v, i) => { const x = xy && s.xs ? s.xs[i] : i + 1; if (typeof v === 'number' && typeof x === 'number') { X.push(x); Y.push(v); } }); if (X.length < 2) return null;
    const ls = (a, b) => { const n = a.length, mx = a.reduce((p, q) => p + q, 0) / n, my = b.reduce((p, q) => p + q, 0) / n; let xx = 0, k = 0; a.forEach((v, i) => { xx += (v - mx) ** 2; k += (v - mx) * (b[i] - my); }); const m = k / xx; return [m, my - m * mx]; };
    const f = (n) => +n.toPrecision(4); let at, eq;
    if (t.type === 'exp') { const [m, c] = ls(X, Y.map(Math.log)); at = (x) => Math.exp(c + m * x); eq = `y = ${f(Math.exp(c))}e^${f(m)}x`; } else if (t.type === 'log') { const [m, c] = ls(X.map(Math.log), Y); at = (x) => m * Math.log(x) + c; eq = `y = ${f(m)}ln(x) + ${f(c)}`; } else if (t.type === 'power') { const [m, c] = ls(X.map(Math.log), Y.map(Math.log)); at = (x) => Math.exp(c) * Math.pow(x, m); eq = `y = ${f(Math.exp(c))}x^${f(m)}`; } else if (t.type === 'poly' && DE.stat) { const d = t.order, A2 = [], B = []; for (let i = 0; i <= d; i++) { A2.push(Array.from({ length: d + 1 }, (_, j) => X.reduce((p, x) => p + Math.pow(x, i + j), 0))); B.push([X.reduce((p, x, q) => p + Y[q] * Math.pow(x, i), 0)]); } const z = DE.stat.solve(A2, B); if (!z.x) return null; const c = z.x.map((q) => q[0]); at = (x) => c.reduce((p, q, i) => p + q * Math.pow(x, i), 0); eq = 'y = ' + c.map((q, i) => f(q) + (i ? 'x' + (i > 1 ? '^' + i : '') : '')).reverse().join(' + '); } else if (t.type === 'movingAvg') return null; else { const [m, c] = ls(X, Y); at = (x) => m * x + c; eq = `y = ${f(m)}x ${c < 0 ? '−' : '+'} ${f(Math.abs(c))}`; }
    const my = Y.reduce((p, q) => p + q, 0) / Y.length, sr = Y.reduce((p, y, i) => p + (y - at(X[i])) ** 2, 0), st = Y.reduce((p, y) => p + (y - my) ** 2, 0); return { at, eq, r2: st ? 1 - sr / st : 1, x0: Math.min(...X), x1: Math.max(...X) };
  }
  const svg = (out, W, H) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif">${out.join('')}</svg>`;

  // ---- writing ----
  // Builds the chart part from a simple description. Values carry the cells they came from.
  function write(sp) {
    const q = (v) => esc(v), num = (l, f, fmt) => (l.f ? `<c:numRef><c:f>${q(l.f)}</c:f><c:numCache>${cache(l, fmt)}</c:numCache></c:numRef>` : `<c:numLit>${cache(l, fmt)}</c:numLit>`), cache = (l, fmt) => `<c:formatCode>${q(l.fmt || fmt || 'General')}</c:formatCode><c:ptCount val="${l.length}"/>` + l.map((v, i) => (typeof v === 'number' ? `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>` : '')).join('');
    const str = (l) => { const b = `<c:ptCount val="${l.length}"/>` + l.map((v, i) => (v == null ? '' : `<c:pt idx="${i}"><c:v>${q(v)}</c:v></c:pt>`)).join(''); return l.f ? `<c:strRef><c:f>${q(l.f)}</c:f><c:strCache>${b}</c:strCache></c:strRef>` : `<c:strLit>${b}</c:strLit>`; };
    const rp = (s, b) => `<a:defRPr sz="${Math.round(s * 100)}" b="${b ? 1 : 0}"><a:solidFill><a:srgbClr val="333333"/></a:solidFill></a:defRPr>`, title = (t, s, rot, b) => `<c:title><c:tx><c:rich><a:bodyPr${rot ? ' rot="-5400000" vert="horz"' : ''}/><a:p><a:pPr>${rp(s, b)}</a:pPr><a:r><a:rPr lang="en-US" sz="${Math.round(s * 100)}" b="${b ? 1 : 0}"><a:solidFill><a:srgbClr val="333333"/></a:solidFill></a:rPr><a:t>${q(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
    const size = sp.size || 11, t = sp.type, xy = t === 'scatter', pie = t === 'pie' || t === 'doughnut', line = t === 'line', hb = t === 'hbar', bar = t === 'bar' || hb;
    const ser = sp.series.map((s, i) => {
      const c = (s.color || SAFE[i % SAFE.length]).replace('#', ''), fill = `<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>`;
      const nm = s.name != null && s.name !== '' ? `<c:tx>${s.nameRef ? `<c:strRef><c:f>${q(s.nameRef)}</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${q(s.name)}</c:v></c:pt></c:strCache></c:strRef>` : `<c:v>${q(s.name)}</c:v>`}</c:tx>` : '';
      const mk = `<c:marker><c:symbol val="circle"/><c:size val="${s.msize || 7}"/><c:spPr>${fill}<a:ln><a:noFill/></a:ln></c:spPr></c:marker>`;
      const look = line ? `<c:spPr><a:ln w="28575" cap="rnd">${fill}<a:round/></a:ln></c:spPr>${sp.markers ? mk : '<c:marker><c:symbol val="none"/></c:marker>'}` : xy ? `<c:spPr><a:ln w="${s.joined ? 22225 : 19050}">${s.joined ? fill : '<a:noFill/>'}</a:ln></c:spPr>${mk}` : pie ? '' : `<c:spPr>${fill}</c:spPr>` + (bar ? '<c:invertIfNegative val="0"/>' : '');
      const pts = (pie ? s.vals.map((_, k) => SAFE[k % SAFE.length]) : s.colors || []).map((k, j) => `<c:dPt><c:idx val="${j}"/>${bar ? '<c:invertIfNegative val="0"/>' : ''}<c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${k.replace('#', '')}"/></a:solidFill>${pie ? '<a:ln w="9525"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln>' : ''}</c:spPr></c:dPt>`).join('');
      const lb = sp.labels ? `<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:p><a:pPr>${rp(size)}</a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr><c:showLegendKey val="0"/><c:showVal val="${pie ? 0 : 1}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${pie ? 1 : 0}"/><c:showBubbleSize val="0"/></c:dLbls>` : '';
      const tr = sp.trend && (xy || line || bar) && !hb ? `<c:trendline><c:spPr><a:ln w="15875">${fill}<a:prstDash val="dash"/></a:ln></c:spPr><c:trendlineType val="${sp.trend}"/><c:dispRSqr val="1"/><c:dispEq val="1"/></c:trendline>` : '';
      const eb = s.err ? `<c:errBars>${xy ? '<c:errDir val="y"/>' : ''}<c:errBarType val="both"/><c:errValType val="cust"/><c:noEndCap val="0"/><c:plus>${num(s.err)}</c:plus><c:minus>${num(s.err)}</c:minus><c:spPr><a:ln w="12700"><a:solidFill><a:srgbClr val="333333"/></a:solidFill></a:ln></c:spPr></c:errBars>` : '';
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${nm}${look}${pts}${lb}${tr}${eb}` + (xy ? `<c:xVal>${num(s.xs)}</c:xVal><c:yVal>${num(s.vals)}</c:yVal><c:smooth val="0"/>` : `${s.cats ? `<c:cat>${str(s.cats)}</c:cat>` : ''}<c:val>${num(s.vals)}</c:val>${line ? '<c:smooth val="0"/>' : ''}`) + '</c:ser>';
    }).join('');
    const ids = '<c:axId val="111111111"/><c:axId val="222222222"/>', gp = sp.stacked ? 'stacked' : null;
    const body = { bar: `<c:barChart><c:barDir val="${hb ? 'bar' : 'col'}"/><c:grouping val="${gp || 'clustered'}"/><c:varyColors val="0"/>${ser}<c:gapWidth val="${sp.gap ?? 60}"/>${gp ? '<c:overlap val="100"/>' : ''}${ids}</c:barChart>`, line: `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${ids}</c:lineChart>`, area: `<c:areaChart><c:grouping val="${gp || 'standard'}"/><c:varyColors val="0"/>${ser}${ids}</c:areaChart>`, scatter: `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${ser}${ids}</c:scatterChart>`, pie: `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`, doughnut: `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>` }[bar ? 'bar' : t];
    const tx = `<c:txPr><a:bodyPr/><a:p><a:pPr>${rp(size)}</a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`, ln = '<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="808080"/></a:solidFill></a:ln></c:spPr>';
    const scal = (a) => `<c:scaling>${a && a.log ? '<c:logBase val="10"/>' : ''}<c:orientation val="minMax"/>${a && a.max != null ? `<c:max val="${a.max}"/>` : ''}${a && a.min != null ? `<c:min val="${a.min}"/>` : ''}</c:scaling>`;
    const ax = (tag, id, cr, pos, ti, a, grid) => `<c:${tag}><c:axId val="${id}"/>${scal(a)}<c:delete val="0"/><c:axPos val="${pos}"/>${grid ? '<c:majorGridlines><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="DCDCDC"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>' : ''}${ti ? title(ti, size, pos === 'l') : ''}<c:numFmt formatCode="General" sourceLinked="${tag === 'valAx' && !(a && a.log) ? 1 : 0}"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${ln}${tx}<c:crossAx val="${cr}"/><c:crosses val="${a && a.cross === 'min' ? 'min' : 'autoZero'}"/>${tag === 'valAx' ? `<c:crossBetween val="${xy ? 'midCat' : 'between'}"/>` : '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/>'}</c:${tag}>`;
    const axes = pie ? '' : xy ? ax('valAx', 111111111, 222222222, 'b', sp.xTitle, sp.x, false) + ax('valAx', 222222222, 111111111, 'l', sp.yTitle, sp.y, sp.grid !== false) : ax('catAx', 111111111, 222222222, hb ? 'l' : 'b', hb ? sp.yTitle : sp.xTitle, null, false) + ax('valAx', 222222222, 111111111, hb ? 'b' : 'l', hb ? sp.xTitle : sp.yTitle, sp.y, sp.grid !== false);
    const own = [sp.dots && ['dots', sp.dots], sp.made && ['made', sp.made]].filter(Boolean), ext = own.length ? `<c:extLst>${own.map(([k, v], i) => `<c:ext uri="{6C2F0E57-8B1D-4C1B-9E55-0D5A1C6B7E2${i + 1}}"><d:${k} xmlns:d="${X}">${esc(JSON.stringify(v))}</d:${k}></c:ext>`).join('')}</c:extLst>` : '';
    return `<c:chartSpace xmlns:c="${CN}" xmlns:a="${A}" xmlns:r="${NS.R}"><c:roundedCorners val="0"/><c:chart>${sp.title ? title(sp.title, size * 1.3, false, true) : ''}<c:autoTitleDeleted val="${sp.title ? 0 : 1}"/><c:plotArea><c:layout/>${body}${axes}</c:plotArea>${sp.legend ? `<c:legend><c:legendPos val="${sp.legend}"/><c:overlay val="0"/>${tx}</c:legend>` : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>${ext}</c:chartSpace>`;
  }
  // Turns a vector picture into a sharp PNG.
  DE.svgToPng = async (s, scale = 3) => { const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(s), c = document.createElement('canvas'); c.width = Math.round(m[1] * scale); c.height = Math.round(m[2] * scale); const i = new Image(); await new Promise((ok, bad) => { i.onload = ok; i.onerror = () => bad(new Error('The picture could not be made.')); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); }); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return new Promise((ok) => c.toBlob(ok, 'image/png')); };
  DE.Chart = { read, draw, write };
})();
