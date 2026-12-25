// Conditional formatting: colors, bars and marks that depend on the values.
(function () {
  const DE = window.DE, { xKid: kid, xKids: kids, MAXC } = DE, { toNum, isErr } = DE.CX;

  DE.readCond = (s) => {
    const out = [], st = s.book.styles;
    for (const cf of kids(s.skel.documentElement, 'conditionalFormatting')) {
      const ranges = (cf.getAttribute('sqref') || '').split(/\s+/).map(DE.parseRange).filter(Boolean); if (!ranges.length) continue;
      for (const e of kids(cf, 'cfRule')) {
        const a = (n) => e.getAttribute(n), r = { type: a('type'), pri: +a('priority') || 0, ranges, dxf: a('dxfId') != null ? st.dxf(+a('dxfId')) : null, stop: a('stopIfTrue') === '1', f: kids(e, 'formula').map((x) => x.textContent), op: a('operator'), rank: +a('rank') || 10, pct: a('percent') === '1', bottom: a('bottom') === '1', text: a('text'), above: a('aboveAverage') !== '0', equal: a('equalAverage') === '1', sd: +a('stdDev') || 0, el: e, cf };
        const box = kid(e, 'colorScale') || kid(e, 'dataBar') || kid(e, 'iconSet');
        if (box) { r.vo = kids(box, 'cfvo').map((v) => ({ type: v.getAttribute('type'), val: v.getAttribute('val'), gte: v.getAttribute('gte') !== '0' })); r.colors = kids(box, 'color').map((c) => st.color(c, 'FFFFFF')); r.set = box.getAttribute('iconSet') || '3TrafficLights1'; r.rev = box.getAttribute('reverse') === '1'; r.only = box.getAttribute('showValue') === '0'; }
        r.r0 = Math.min(...ranges.map((g) => g.r1)); r.c0 = Math.min(...ranges.map((g) => g.c1));
        out.push(r);
      }
    }
    return out.sort((x, y) => x.pri - y.pri);
  };
  const values = (s, r) => { if (r.nums) return r.nums; const o = [], u = s.used(); for (const g of r.ranges) for (let c = g.c1; c <= Math.min(g.c2, u.c2); c++) for (let y = g.r1; y <= Math.min(g.r2, u.r2); y++) { const v = s.get(y, c); if (typeof v === 'number') o.push(v); } o.sort((a, b) => a - b); return (r.nums = o); };
  const counts = (s, r) => { if (r.cnt) return r.cnt; const m = new Map(), u = s.used(); for (const g of r.ranges) for (let c = g.c1; c <= Math.min(g.c2, u.c2); c++) for (let y = g.r1; y <= Math.min(g.r2, u.r2); y++) { const v = s.get(y, c); if (v == null) continue; const k = typeof v === 'string' ? v.toLowerCase() : v; m.set(k, (m.get(k) || 0) + 1); } return (r.cnt = m); };
  const run = (s, text, r, c, dr, dc) => {
    const k = s.book.calc; let ast; try { ast = DE.parseFormula(DE.moveFormula(text, dr, dc)); } catch (e) { return null; }
    const ctx = { bk: k, s, r, c, arr: true, f: {} };
    try { let v = k.ev(ast, ctx); if (DE.CX.isBlock(v)) v = v.at(0, 0); return v; } catch (e) { return null; }
  };
  DE.runFormula = run;
  const point = (s, r, vo) => { const n = values(s, r); if (!n.length) return 0; switch (vo.type) { case 'min': case 'autoMin': return n[0]; case 'max': case 'autoMax': return n[n.length - 1]; case 'percent': return n[0] + ((n[n.length - 1] - n[0]) * +vo.val) / 100; case 'percentile': return DE.stat.quant(n, +vo.val / 100); case 'formula': { const v = toNum(run(s, vo.val, r.r0, r.c0, 0, 0)); return isErr(v) ? 0 : v; } default: { if (vo.val != null && isNaN(+vo.val)) { const v = toNum(run(s, vo.val, r.r0, r.c0, 0, 0)); return isErr(v) ? 0 : v; } return +vo.val; } } };
  const icons = (set, i, n) => { // drawn as simple shapes
    if (/Arrows/.test(set)) return { k: 'arrow', a: 90 - (i / (n - 1)) * 180, c: /Gray/.test(set) ? '7a7a7a' : ['C0392B', 'E0A100', '2E8B57'][Math.round((i / (n - 1)) * 2)] };
    if (/Rating|Quarters|Boxes/.test(set)) return { k: 'level', v: i / (n - 1), c: '3a6ea5' };
    return { k: 'dot', c: ['C0392B', 'E0A100', '2E8B57', '2E8B57'][Math.round((i / (n - 1)) * 2)] };
  };
  // Works out the look for one cell, or null when no rule applies.
  DE.condAt = (s, r, c) => {
    if (!s.cf) { s.cf = DE.readCond(s); s.cfMemo = new Map(); }
    if (!s.cf.length) return null;
    const key = r * MAXC + c; if (s.cfMemo.has(key)) return s.cfMemo.get(key);
    let out = null; const v = s.get(r, c), val = v && typeof v === 'object' && v.t !== undefined ? v.t : v;
    for (const R of s.cf) {
      if (!R.ranges.some((g) => DE.inRange(g, r, c))) continue;
      let hit = false; const F = (i) => run(s, R.f[i], r, c, r - R.r0, c - R.c0), txt = () => (val == null ? '' : isErr(val) ? val.e : String(val)).toLowerCase();
      switch (R.type) {
        case 'cellIs': { if (val == null && R.op !== 'equal' && R.op !== 'notEqual' && R.op !== 'lessThan' && R.op !== 'between' && R.op !== 'lessThanOrEqual') break; const a = F(0), b = R.f.length > 1 ? F(1) : null, cmp = (o, y) => DE.CX.binary(o, val === undefined ? null : val, y) === true; if (isErr(val)) break; hit = { equal: () => cmp('=', a), notEqual: () => cmp('<>', a), greaterThan: () => cmp('>', a), lessThan: () => cmp('<', a), greaterThanOrEqual: () => cmp('>=', a), lessThanOrEqual: () => cmp('<=', a), between: () => cmp('>=', a) && cmp('<=', b), notBetween: () => cmp('<', a) || cmp('>', b) }[R.op]?.() || false; break; }
        case 'expression': { const x = F(0); hit = x === true || (typeof x === 'number' && x !== 0); break; }
        case 'containsText': hit = R.text ? txt().includes(R.text.toLowerCase()) : R.f[0] ? F(0) === true : false; break;
        case 'notContainsText': hit = !txt().includes((R.text || '').toLowerCase()); break;
        case 'beginsWith': hit = txt().startsWith((R.text || '').toLowerCase()); break; case 'endsWith': hit = txt().endsWith((R.text || '').toLowerCase()); break;
        case 'containsBlanks': hit = txt().trim() === ''; break; case 'notContainsBlanks': hit = txt().trim() !== ''; break; case 'containsErrors': hit = isErr(val); break; case 'notContainsErrors': hit = !isErr(val); break;
        case 'duplicateValues': case 'uniqueValues': if (val != null) { const n = counts(s, R).get(typeof val === 'string' ? val.toLowerCase() : val) || 0; hit = R.type === 'uniqueValues' ? n === 1 : n > 1; } break;
        case 'top10': if (typeof val === 'number') { const n = values(s, R), k = Math.max(1, R.pct ? Math.floor((n.length * R.rank) / 100) : R.rank); hit = R.bottom ? val <= n[Math.min(k, n.length) - 1] : val >= n[Math.max(0, n.length - k)]; } break;
        case 'aboveAverage': if (typeof val === 'number') { const n = values(s, R); let m = DE.stat.mean(n); if (R.sd) m += (R.above ? 1 : -1) * R.sd * Math.sqrt(DE.stat.variance(n, true)); hit = R.above ? val > m || (R.equal && val === m) : val < m || (R.equal && val === m); } break;
        case 'colorScale': if (typeof val === 'number') { if (!R.pt) R.pt = R.vo.map((q) => point(s, R, q)); const p = R.pt; let i = 0; while (i < p.length - 2 && val > p[i + 1]) i++; const k = p[i + 1] === p[i] ? 1 : Math.max(0, Math.min(1, (val - p[i]) / (p[i + 1] - p[i]))); out = out || {}; if (!out.fill) out.scale = true, out.fill = DE.mix(R.colors[i], R.colors[i + 1], k); } continue;
        case 'dataBar': if (typeof val === 'number') { if (!R.pt) R.pt = R.vo.map((q) => point(s, R, q)); let [a, b] = R.pt; if (a > 0 && /min/i.test(R.vo[0].type)) a = 0; const z = a < 0 && b > 0 ? -a / (b - a) : a >= 0 ? 0 : 1, at = Math.max(0, Math.min(1, (val - a) / (b - a || 1))); out = out || {}; if (!out.bar) out.bar = { from: Math.min(z, at), to: Math.max(z, at), c: val < 0 ? 'E07060' : R.colors[0], only: R.only }; } continue;
        case 'iconSet': if (typeof val === 'number') { if (!R.pt) R.pt = R.vo.map((q) => point(s, R, q)); let i = 0; R.pt.forEach((p, k) => { if (k && (R.vo[k].gte ? val >= p : val > p)) i = k; }); const n = R.pt.length; if (R.rev) i = n - 1 - i; out = out || {}; if (!out.icon) out.icon = { ...icons(R.set, i, n), only: R.only }; } continue;
        default: break;
      }
      if (hit && R.dxf) { out = out || {}; const d = R.dxf; if (d.fill && !out.fill) out.fill = d.fill; if (d.font) out.font = { ...Object.fromEntries(Object.entries(d.font).filter(([, x]) => x !== undefined)), ...(out.font || {}) }; if (d.border && Object.keys(d.border).length && !out.border) out.border = d.border; if (d.fmt && !out.fmt) out.fmt = d.fmt; }
      if (hit && R.stop) break;
    }
    if (s.cfMemo.size > 60000) s.cfMemo.clear();
    s.cfMemo.set(key, out);
    return out;
  };
  DE.clearCond = (s) => { s.cfMemo = new Map(); if (s.cf) s.cf.forEach((r) => { r.nums = r.cnt = r.pt = null; }); };

  // Adds a rule from the menu.
  DE.addCond = (ops, s, g, kind, o = {}) => ops.shape('Highlight rule', s, () => {
    const b = s.book, pri = Math.max(0, ...DE.readCond(s).map((r) => r.pri)) + 1, X = (n, a, ...k) => b.make(s, n, a, ...k), T = (n, t) => { const e = X(n); e.textContent = t; return e; };
    const dx = () => b.styles.addDxf(`<dxf><font><color rgb="FF${o.ink || '7A1F12'}"/></font><fill><patternFill><bgColor rgb="FF${o.fill || 'FBD9D3'}"/></patternFill></fill></dxf>`), tl = DE.cellName(g.r1, g.c1);
    let e;
    if (kind === 'scale') { const cs = X('colorScale'); (o.colors.length === 3 ? [['min'], ['percentile', 50], ['max']] : [['min'], ['max']]).forEach(([t, v]) => cs.append(X('cfvo', { type: t, val: v }))); o.colors.forEach((c) => cs.append(X('color', { rgb: 'FF' + c }))); e = X('cfRule', { type: 'colorScale', priority: pri }, cs); } else if (kind === 'bar') e = X('cfRule', { type: 'dataBar', priority: pri }, X('dataBar', null, X('cfvo', { type: 'min' }), X('cfvo', { type: 'max' }), X('color', { rgb: 'FF' + (o.color || '7FB8A2') })));
    else if (kind === 'dup') e = X('cfRule', { type: 'duplicateValues', dxfId: dx(), priority: pri }); else if (kind === 'top') e = X('cfRule', { type: 'top10', dxfId: dx(), priority: pri, rank: o.n || 10, bottom: o.bottom ? 1 : null }); else if (kind === 'text') { e = X('cfRule', { type: 'containsText', dxfId: dx(), priority: pri, operator: 'containsText', text: o.a }, T('formula', `NOT(ISERROR(SEARCH("${o.a.replace(/"/g, '""')}",${tl})))`)); } else if (kind === 'formula') e = X('cfRule', { type: 'expression', dxfId: dx(), priority: pri }, T('formula', o.a.replace(/^=/, ''))); else { const q = (v) => (v !== '' && !isNaN(+v) ? String(+v) : v[0] === '=' ? v.slice(1) : `"${v.replace(/"/g, '""')}"`); e = X('cfRule', { type: 'cellIs', dxfId: dx(), priority: pri, operator: kind }, T('formula', q(o.a)), ...(o.b !== undefined ? [T('formula', q(o.b))] : [])); }
    const root = s.skel.documentElement, cf = X('conditionalFormatting', { sqref: DE.rangeName(g) }, e), last = kids(root, 'conditionalFormatting').pop();
    if (last) last.after(cf); else { const slot = b.slot(s, 'conditionalFormatting', true); slot.replaceWith(cf); }
    s.cf = null;
  });
  DE.dropCond = (ops, s, g) => ops.shape('Remove rules', s, () => { for (const cf of kids(s.skel.documentElement, 'conditionalFormatting')) if ((cf.getAttribute('sqref') || '').split(/\s+/).map(DE.parseRange).some((q) => q && q.r1 <= g.r2 && q.r2 >= g.r1 && q.c1 <= g.c2 && q.c2 >= g.c1)) cf.remove(); s.cf = null; });
})();
