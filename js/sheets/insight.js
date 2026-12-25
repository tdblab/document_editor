// Statistics and data checks. Results are given in plain words, together with the numbers a paper needs.
(function () {
  const DE = window.DE, { MAXC } = DE;
  const S = () => DE.stat;
  const rank = (a) => { const ix = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = new Array(a.length); let ties = 0; for (let i = 0; i < ix.length;) { let j = i; while (j + 1 < ix.length && ix[j + 1][0] === ix[i][0]) j++; const t = j - i + 1; ties += t ** 3 - t; for (let k = i; k <= j; k++) r[ix[k][1]] = (i + j) / 2 + 1; i = j + 1; } return { r, ties }; };
  // Exact distribution of the rank sum, for small groups without ties.
  const uExact = (U, n, m) => { const max = n * m; let w = [new Array(max + 1).fill(0)]; w = Array.from({ length: n + 1 }, () => new Float64Array(max + 1)); w[0][0] = 1; for (let k = 1; k <= n + m; k++) for (let i = Math.min(n, k); i >= 1; i--) { const j = k - i; if (j < 0 || j > m) { /* ranks above are handled by the shift */ } for (let u = max; u >= 0; u--) { const from = u - (k - i); if (k - i >= 0 && k - i <= m && from >= 0) w[i][u] += w[i - 1][from]; } } const tot = w[n].reduce((a, b) => a + b, 0); let c = 0; for (let u = 0; u <= Math.min(U, max - U) + 1e-9; u++) c += w[n][u]; return Math.min(1, (2 * c) / tot); };
  const T = (DE.tests = {
    describe: (v) => { const s = S(), a = [...s.sorted(v)], n = a.length, m = n ? s.mean(a) : NaN, sd = n > 1 ? Math.sqrt(s.variance(a)) : NaN, q1 = n ? s.quant(a, 0.25) : NaN, q3 = n ? s.quant(a, 0.75) : NaN, iq = q3 - q1; return { n, mean: m, sd, sem: sd / Math.sqrt(n), median: n ? s.quant(a, 0.5) : NaN, q1, q3, min: a[0], max: a[n - 1], out: v.filter((x) => x < q1 - 1.5 * iq || x > q3 + 1.5 * iq).length, ci: n > 1 ? (s.tInv2(0.05, n - 1) * sd) / Math.sqrt(n) : NaN }; },
    welch: (a, b) => { const r = S().ttest(a, b, 3), sp = Math.sqrt((S().variance(a) + S().variance(b)) / 2); return { ...r, d: (S().mean(a) - S().mean(b)) / sp }; },
    paired: (a, b) => { const r = S().ttest(a, b, 1), d = a.map((v, i) => v - b[i]); return { ...r, d: S().mean(d) / Math.sqrt(S().variance(d)) }; },
    mann: (a, b) => { const { r, ties } = rank([...a, ...b]), n = a.length, m = b.length, U = r.slice(0, n).reduce((x, y) => x + y, 0) - (n * (n + 1)) / 2, N = n + m; if (!ties && n <= 50 && m <= 50 && n * m <= 900) return { U, p: uExact(U, n, m), exact: true }; const mu = (n * m) / 2, sd = Math.sqrt(((n * m) / 12) * (N + 1 - ties / (N * (N - 1)))), z = (Math.abs(U - mu) - 0.5) / sd; return { U, z, p: Math.min(1, 2 * (1 - S().phi(Math.max(0, z)))) }; },
    signed: (a, b) => { const d = a.map((v, i) => v - b[i]).filter((x) => x !== 0), n = d.length, { r, ties } = rank(d.map(Math.abs)), W = d.reduce((s, x, i) => s + (x > 0 ? r[i] : 0), 0), mx = (n * (n + 1)) / 2; if (!ties && n <= 50) { let w = new Float64Array(mx + 1); w[0] = 1; for (let k = 1; k <= n; k++) for (let u = mx; u >= k; u--) w[u] += w[u - k]; let c = 0; for (let u = 0; u <= Math.min(W, mx - W); u++) c += w[u]; return { W: Math.min(W, mx - W), p: Math.min(1, (2 * c) / 2 ** n), exact: true }; } const mu = mx / 2, sd = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - ties / 48); return { W: Math.min(W, mx - W), p: Math.min(1, 2 * (1 - S().phi(Math.abs(W - mu) / sd))) }; },
    anova: (g) => { const all = g.flat(), m = S().mean(all), k = g.length, N = all.length, sb = S().sum(g.map((x) => x.length * (S().mean(x) - m) ** 2)), sw = S().sum(g.map((x) => S().dev(x))), F = sb / (k - 1) / (sw / (N - k)); return { F, df1: k - 1, df2: N - k, p: S().fTail(F, k - 1, N - k), eta: sb / (sb + sw) }; },
    kruskal: (g) => { const all = g.flat(), { r, ties } = rank(all), N = all.length; let i = 0, h = 0; for (const x of g) { const s = r.slice(i, i + x.length).reduce((a, b) => a + b, 0); h += (s * s) / x.length; i += x.length; } h = (12 / (N * (N + 1))) * h - 3 * (N + 1); h /= 1 - ties / (N ** 3 - N); return { H: h, df: g.length - 1, p: S().gamQ((g.length - 1) / 2, h / 2) }; },
    corr: (a, b) => { const n = a.length, ma = S().mean(a), mb = S().mean(b), r = S().sum(a.map((x, i) => (x - ma) * (b[i] - mb))) / Math.sqrt(S().dev(a) * S().dev(b)), t = r * Math.sqrt((n - 2) / (1 - r * r)); return { r, n, p: Math.abs(r) >= 1 ? 0 : 2 * S().tTail(Math.abs(t), n - 2) }; },
    spearman: (a, b) => T.corr(rank(a).r, rank(b).r),
    // Keeps the chance of a false alarm in check when many pairs are compared.
    holm: (ps) => { const ix = ps.map((p, i) => [p, i]).sort((x, y) => x[0] - y[0]), out = []; let top = 0; ix.forEach(([p, i], k) => { top = Math.max(top, Math.min(1, p * (ps.length - k))); out[i] = top; }); return out; },
  });
  DE.pText = (p) => (p < 0.0001 ? 'p < 0.0001' : 'p = ' + (p < 0.001 ? p.toFixed(5) : p < 0.1 ? p.toFixed(4) : p.toFixed(3)));

  // ---- looking for trouble in the data ----
  const GENE = { 3: 'MARCH/MARCHF', 9: 'SEPT/SEPTIN', 12: 'DEC', 10: 'OCT', 2: 'FEB', 11: 'NOV', 4: 'APR' };
  DE.checkData = (s) => {
    const u = s.used(), out = [], cap = (l) => ({ cells: l.slice(0, 5000), n: l.length }), txtNum = [], space = [], gene = [], errs = [], textDate = [], mixed = [], far = [], spell = new Map(), K = (r, c) => ({ r, c });
    if (u.r2 > 400000) u.r2 = 400000;
    for (let c = 0; c <= u.c2; c++) {
      const v = [], ns = []; let nt = 0, nn = 0, nd = 0; const d = s.data[c]; if (!d) continue;
      for (let r = 0; r <= u.r2; r++) { let x = s.get(r, c); if (x && typeof x === 'object') { if (x.t !== undefined) x = x.t; else { errs.push(K(r, c)); continue; } } if (x === null) continue; const dt = typeof x === 'number' && s.book.styles.get(s.style(r, c)).date; v.push([r, x, dt]); if (typeof x === 'string') nt++; else if (dt) nd++; else if (typeof x === 'number') { nn++; ns.push(x); } }
      if (nd && nt > nd * 2 && nt > 3) v.forEach(([r, x, dt]) => { if (dt && x % 1 === 0) { const q = DE.fromSerial(x, s.book.calc.d1904); if (GENE[q.m]) gene.push({ r, c, say: `${GENE[q.m].split('/')[0]}${q.d}` }); } });
      const words = new Map();
      for (const [r, x] of v) { if (typeof x !== 'string') continue; const t = x.replace(/^[\s\u00a0]+|[\s\u00a0]+$/g, ''); if (t !== x || /\u00a0| {2}/.test(x)) space.push(K(r, c)); if (r === 0) continue; if (/^[-+]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(t) && !/^0\d/.test(t) && t.replace(/\D/g, '').length < 16 && !s.F.has(r * MAXC + c) && s.book.styles.get(s.style(r, c)).fmt !== '@') txtNum.push(K(r, c)); else if (nn > (nt - 1) * 4 && nn > 4) mixed.push(K(r, c)); if (/^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(t) && DE.parseDate(t) != null) textDate.push(K(r, c)); const k = t.toLowerCase().replace(/[\s_\-.]+/g, ''); if (k && t.length < 60) { if (!words.has(k)) words.set(k, new Map()); const m = words.get(k); if (!m.has(x)) m.set(x, []); m.get(x).push(K(r, c)); } }
      if (words.size < Math.max(60, nt / 2)) for (const [k, m] of words) if (m.size > 1) spell.set(c + ':' + k, m);
      if (ns.length > 9) { const a = S().sorted(ns), q1 = S().quant(a, 0.25), q3 = S().quant(a, 0.75), w = (q3 - q1) * 3; if (w > 0) v.forEach(([r, x, dt]) => { if (typeof x === 'number' && !dt && (x < q1 - w || x > q3 + w)) far.push(K(r, c)); }); }
    }
    const rows = new Map(), dup = []; if (u.c2 > 0 && u.r2 < 100000) for (let r = 0; r <= u.r2; r++) { const l = []; for (let c = 0; c <= u.c2; c++) { const x = s.get(r, c); l.push(x === null ? '' : typeof x === 'object' ? x.t || x.e : x); } if (l.filter((x) => x !== '').length < 2) continue; const k = JSON.stringify(l); if (rows.has(k)) dup.push(K(r, 0)); else rows.set(k, r); }
    const add = (id, title, why, l, fix) => { if (l.length) out.push({ id, title, why, fix, ...cap(l), all: l }); };
    add('gene', 'Dates among names', 'These cells hold dates in a column of names. Some programs turn gene names such as SEPT2 or MARCH1 into dates without asking. Check them against your original list.', gene);
    add('error', 'Cells with errors', 'These formulas or values show an error.', errs);
    add('num', 'Numbers stored as text', 'They look like numbers but are left out of sums and charts.', txtNum, 'Turn into numbers');
    add('mixed', 'Text in a column of numbers', 'Notes such as "n.a." or "<0.1" are skipped in calculations.', mixed);
    add('space', 'Extra spaces', 'Hidden spaces make equal names look different, so lookups and counts miss them.', space, 'Remove extra spaces');
    if (spell.size) { const l = [], pairs = []; for (const m of spell.values()) { const vs = [...m].sort((a, b) => b[1].length - a[1].length); pairs.push(vs.map((x) => `"${x[0]}"`).join(' and ')); vs.slice(1).forEach(([, k]) => k.forEach((q) => l.push({ ...q, to: vs[0][0].trim() }))); } add('spell', 'Same word written differently', 'For example ' + pairs.slice(0, 2).join('; ') + '. They count as different groups.', l, 'Use the most common spelling'); }
    add('dup', 'Repeated rows', 'These rows are exact copies of an earlier row.', dup);
    add('date', 'Dates stored as text', 'They will not sort or plot as dates.', textDate);
    add('far', 'Values far from the rest', 'They may be real, or a typing slip such as a missing decimal point.', far);
    return out;
  };
  DE.fixData = (ops, s, it) => ops.cells(it.fix, s, (w) => { for (const { r, c, to } of it.all) { const x = s.get(r, c), t = x && x.t !== undefined ? x.t : x; if (typeof t !== 'string') continue; if (it.id === 'num') { w.value(r, c, +t.replace(/[\s\u00a0,]/g, '')); const st = s.book.styles.get(s.style(r, c)); if (st.quote) w.change(r, c, { quote: false }); } else if (it.id === 'space') w.value(r, c, t.replace(/[\s\u00a0]+/g, ' ').trim()); else if (it.id === 'spell') w.value(r, c, to); } });
})();
