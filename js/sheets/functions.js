// The functions a formula can use. Each one is written here from its mathematical or everyday meaning.
(function () {
  const DE = window.DE, FN = DE.FN;
  const { E, NA, VAL, DIV, NUM, REF, isErr, Arr, Ref, Multi, Lambda, isBlock, toNum, toText, toBool, textNum, compare, SKIP, MAXR, MAXC } = DE.CX;

  const def = (names, min, max, f) => names.split(' ').forEach((n) => (FN[n] = { f, min, max }));
  const one = (names, min, max, f, err) => names.split(' ').forEach((n) => (FN[n] = { f, min, max, one: true, err }));
  const raw = (names, f) => names.split(' ').forEach((n) => (FN[n] = { raw: f }));
  // A function of plain numbers.
  const math = (names, min, max, f) => one(names, min, max, (...a) => {
    for (let i = 0; i < a.length; i++) { a[i] = toNum(a[i]); if (isErr(a[i])) return a[i]; }
    const v = f(...a);
    return typeof v === 'number' && !isFinite(v) ? NUM : v;
  });
  class Stop { constructor(v) { this.v = v; } }
  // Lets a function leave early with an error value.
  const safe = (f) => function (...a) { try { const v = f.apply(this, a); return typeof v === 'number' && !isFinite(v) ? NUM : v; } catch (e) { if (e instanceof Stop) return e.v; throw e; } };
  const agg = (names, min, max, f) => def(names, min, max, safe(f));
  const stop = (v) => { throw new Stop(v); };
  const N = (v) => { if (isBlock(v)) v = v.at(0, 0); const n = toNum(v); return isErr(n) ? stop(n) : n; };
  const T = (v) => { if (isBlock(v)) v = v.at(0, 0); return isErr(v) ? stop(v) : toText(v); };
  const B = (v) => { if (isBlock(v)) v = v.at(0, 0); const b = toBool(v); return isErr(b) ? stop(b) : b; };

  const trim = (v) => (v instanceof Ref ? v.trim() : v);
  // Visits every value. "inCells" tells whether it came from cells or was typed into the formula.
  function each(args, fn) {
    for (const a of args) {
      if (a instanceof Multi) { each(a.list, fn); continue; }
      if (isBlock(a)) {
        const v = trim(a);
        for (let r = 0; r < v.rows; r++) for (let c = 0; c < v.cols; c++) fn(v.at(r, c), true);
      } else if (a instanceof Lambda) stop(VAL); else fn(a, false);
    }
  }
  const nums = (args) => {
    const out = [];
    each(args, (v, cell) => {
      if (typeof v === 'number') out.push(v);
      else if (isErr(v)) stop(v);
      else if (!cell && v != null) { const n = toNum(v); if (isErr(n)) stop(n); out.push(n); } else if (!cell) out.push(0);
    });
    return out;
  };
  // For the "A" versions, where text counts as 0 and TRUE as 1.
  const numsA = (args) => { const out = []; each(args, (v, cell) => { if (isErr(v)) stop(v); if (typeof v === 'number') out.push(v); else if (typeof v === 'boolean') out.push(v ? 1 : 0); else if (typeof v === 'string') out.push(cell ? 0 : toNum(v)); }); return out; };
  const flat = (v) => { const o = []; if (isBlock(v)) { for (let r = 0; r < v.rows; r++) for (let c = 0; c < v.cols; c++) o.push(v.at(r, c)); } else o.push(v); return o; };
  const grid = (v) => { v = trim(v); if (v instanceof Arr) return v.d; if (v instanceof Ref) { const d = []; for (let r = 0; r < v.rows; r++) { const row = []; for (let c = 0; c < v.cols; c++) row.push(v.at(r, c)); d.push(row); } return d; } if (isErr(v)) stop(v); return [[v]]; };
  const numGrid = (v) => grid(v).map((r) => r.map((x) => (typeof x === 'number' ? x : stop(isErr(x) ? x : VAL))));
  const arr = (d) => (d.length && d[0].length ? new Arr(d) : E['#CALC!']);
  // Adds numbers while tracking the tiny rounding errors.
  const sum = (a) => { let s = 0, c = 0; for (const x of a) { const t = s + x; c += Math.abs(s) >= Math.abs(x) ? s - t + x : x - t + s; s = t; } const r = s + c; return isFinite(r) ? r : s; };
  const mean = (a) => (a.length ? sum(a) / a.length : stop(DIV));
  const dev = (a, m = mean(a)) => sum(a.map((x) => (x - m) * (x - m)));
  const pairs = (x, y) => {
    const a = flat(trimPair(x, y)[0]), b = flat(trimPair(x, y)[1]);
    if (a.length !== b.length) stop(NA);
    const p = [], q = [];
    a.forEach((v, i) => { if (isErr(v)) stop(v); if (isErr(b[i])) stop(b[i]); if (typeof v === 'number' && typeof b[i] === 'number') { p.push(v); q.push(b[i]); } });
    return [p, q];
  };
  const trimPair = (x, y) => { if (!(x instanceof Ref && y instanceof Ref)) return [x, y]; const a = x.trim(), b = y.trim(), R = Math.max(a.rows, b.rows), C = Math.max(a.cols, b.cols), cut = (v) => new Ref(v.bk, v.s, v.r1, v.c1, v.r1 + Math.min(R, v.rows) - 1, v.c1 + Math.min(C, v.cols) - 1); return [cut(x), cut(y)]; };

  // ---- basic math ----
  const PI = Math.PI;
  math('ABS', 1, 1, Math.abs); math('SQRT', 1, 1, (x) => (x < 0 ? NUM : Math.sqrt(x))); math('EXP', 1, 1, Math.exp); math('LN', 1, 1, (x) => (x <= 0 ? NUM : Math.log(x)));
  math('LOG10', 1, 1, (x) => (x <= 0 ? NUM : Math.log10(x))); math('LOG', 1, 2, (x, b = 10) => (x <= 0 || b <= 0 ? NUM : b === 1 ? DIV : b === 10 ? Math.log10(x) : b === 2 ? Math.log2(x) : Math.log(x) / Math.log(b)));
  math('SIN', 1, 1, Math.sin); math('COS', 1, 1, Math.cos); math('TAN', 1, 1, Math.tan); math('ASIN', 1, 1, (x) => (Math.abs(x) > 1 ? NUM : Math.asin(x))); math('ACOS', 1, 1, (x) => (Math.abs(x) > 1 ? NUM : Math.acos(x))); math('ATAN', 1, 1, Math.atan);
  math('ATAN2', 2, 2, (x, y) => (x === 0 && y === 0 ? DIV : Math.atan2(y, x))); math('SINH', 1, 1, Math.sinh); math('COSH', 1, 1, Math.cosh); math('TANH', 1, 1, Math.tanh); math('ASINH', 1, 1, Math.asinh); math('ACOSH', 1, 1, (x) => (x < 1 ? NUM : Math.acosh(x))); math('ATANH', 1, 1, (x) => (Math.abs(x) >= 1 ? NUM : Math.atanh(x)));
  const inv = (f) => (x) => { const y = f(x); return y === 0 ? DIV : 1 / y; };
  math('SEC', 1, 1, inv(Math.cos)); math('CSC', 1, 1, inv(Math.sin)); math('COT', 1, 1, inv(Math.tan)); math('SECH', 1, 1, inv(Math.cosh)); math('CSCH', 1, 1, inv(Math.sinh)); math('COTH', 1, 1, inv(Math.tanh)); math('ACOT', 1, 1, (x) => PI / 2 - Math.atan(x)); math('ACOTH', 1, 1, (x) => (Math.abs(x) <= 1 ? NUM : 0.5 * Math.log((x + 1) / (x - 1))));
  math('DEGREES', 1, 1, (x) => (x * 180) / PI); math('RADIANS', 1, 1, (x) => (x * PI) / 180); def('PI', 0, 0, () => PI); math('SIGN', 1, 1, Math.sign); math('INT', 1, 1, (x) => Math.floor(+x.toPrecision(15)));
  const p10 = (d) => Math.pow(10, d);
  const rnd = (x, d, f) => { d = Math.trunc(d); if (d > 15) return x; const k = p10(Math.abs(d)), y = d >= 0 ? +(Math.abs(x) * k).toPrecision(15) : +(Math.abs(x) / k).toPrecision(15), z = f(y); return Math.sign(x) * (d >= 0 ? z / k : z * k); };
  math('ROUND', 2, 2, (x, d) => rnd(x, d, Math.round)); math('ROUNDUP', 2, 2, (x, d) => rnd(x, d, Math.ceil)); math('ROUNDDOWN', 2, 2, (x, d) => rnd(x, d, Math.floor)); math('TRUNC', 1, 2, (x, d = 0) => rnd(x, d, Math.floor));
  math('MOD', 2, 2, (a, b) => { if (b === 0) return DIV; const r = a - b * Math.floor(+(a / b).toPrecision(15)); return Math.abs(r) < Math.abs(b) * 1e-14 ? 0 : r; }); math('QUOTIENT', 2, 2, (a, b) => (b === 0 ? DIV : Math.trunc(a / b))); math('POWER', 2, 2, (a, b) => (a === 0 && b === 0 ? NUM : a === 0 && b < 0 ? DIV : Math.pow(a, b)));
  const steps = (x, s, f) => +(f(+(x / s).toPrecision(15)) * s).toPrecision(15);
  math('CEILING', 2, 2, (x, s) => (s === 0 ? 0 : x > 0 && s < 0 ? NUM : steps(x, s, Math.ceil))); math('FLOOR', 2, 2, (x, s) => (x === 0 ? 0 : s === 0 ? DIV : x > 0 && s < 0 ? NUM : steps(x, s, Math.floor)));
  math('CEILING.MATH', 1, 3, (x, s = 1, m = 0) => (s === 0 ? 0 : ((s = Math.abs(s)), x < 0 && m ? -steps(-x, s, Math.ceil) : steps(x, s, Math.ceil)))); math('FLOOR.MATH', 1, 3, (x, s = 1, m = 0) => (s === 0 ? 0 : ((s = Math.abs(s)), x < 0 && m ? -steps(-x, s, Math.floor) : steps(x, s, Math.floor))));
  math('CEILING.PRECISE ISO.CEILING', 1, 2, (x, s = 1) => (s === 0 ? 0 : steps(x, Math.abs(s), Math.ceil))); math('FLOOR.PRECISE', 1, 2, (x, s = 1) => (s === 0 ? 0 : steps(x, Math.abs(s), Math.floor)));
  math('MROUND', 2, 2, (x, s) => (s === 0 ? 0 : x * s < 0 ? NUM : steps(x, s, Math.round))); math('EVEN', 1, 1, (x) => Math.sign(x) * Math.ceil(Math.abs(x) / 2) * 2); math('ODD', 1, 1, (x) => { if (x === 0) return 1; const a = Math.ceil(Math.abs(x)); return Math.sign(x) * (a % 2 ? a : a + 1); });
  const fact = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
  math('FACT', 1, 1, (n) => (n < 0 ? NUM : fact(Math.floor(n)))); math('FACTDOUBLE', 1, 1, (n) => { n = Math.floor(n); if (n < -1) return NUM; let r = 1; for (; n > 1; n -= 2) r *= n; return r; });
  const comb = (n, k) => { if (k < 0 || k > n) return 0; k = Math.min(k, n - k); let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r < 1e15 ? Math.round(r) : r; };
  math('COMBIN', 2, 2, (n, k) => { n = Math.trunc(n); k = Math.trunc(k); return n < 0 || k < 0 || k > n ? NUM : comb(n, k); }); math('COMBINA', 2, 2, (n, k) => { n = Math.trunc(n); k = Math.trunc(k); return n < 0 || k < 0 ? NUM : n + k === 0 ? 1 : comb(n + k - 1, k); });
  math('PERMUT', 2, 2, (n, k) => { n = Math.trunc(n); k = Math.trunc(k); if (n <= 0 || k < 0 || k > n) return NUM; let r = 1; for (let i = 0; i < k; i++) r *= n - i; return r; }); math('PERMUTATIONA', 2, 2, (n, k) => (n < 0 || k < 0 ? NUM : Math.pow(Math.trunc(n), Math.trunc(k)))); math('SQRTPI', 1, 1, (x) => (x < 0 ? NUM : Math.sqrt(x * PI)));
  const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
  agg('GCD', 1, 255, (...a) => nums(a).map((x) => (x < 0 ? stop(NUM) : Math.floor(x))).reduce(gcd, 0)); agg('LCM', 1, 255, (...a) => nums(a).map((x) => (x < 0 ? stop(NUM) : Math.floor(x))).reduce((x, y) => (x && y ? (x / gcd(x, y)) * y : 0), 1)); agg('MULTINOMIAL', 1, 255, (...a) => { const l = nums(a).map(Math.floor); return Math.round(fact(sum(l)) / l.reduce((p, x) => p * fact(x), 1)); });
  def('RAND', 0, 0, () => Math.random()); math('RANDBETWEEN', 2, 2, (a, b) => { a = Math.ceil(a); b = Math.floor(b); return b < a ? NUM : a + Math.floor(Math.random() * (b - a + 1)); });
  agg('RANDARRAY', 0, 5, (r, c, a, b, w) => { const R = r == null ? 1 : N(r), C = c == null ? 1 : N(c), lo = a == null ? 0 : N(a), hi = b == null ? 1 : N(b), int = w != null && B(w); return arr(Array.from({ length: R }, () => Array.from({ length: C }, () => (int ? lo + Math.floor(Math.random() * (hi - lo + 1)) : lo + Math.random() * (hi - lo))))); });
  agg('SEQUENCE', 1, 4, (r, c, s, d) => { const R = Math.floor(N(r)), C = c == null ? 1 : Math.floor(N(c)), a = s == null ? 1 : N(s), k = d == null ? 1 : N(d); if (R < 1 || C < 1) stop(E['#CALC!']); if (R * C > 5e6) stop(NUM); return arr(Array.from({ length: R }, (_, i) => Array.from({ length: C }, (__, j) => a + (i * C + j) * k))); });
  agg('SUM', 1, 255, (...a) => sum(nums(a))); agg('PRODUCT', 1, 255, (...a) => { const l = nums(a); return l.length ? l.reduce((p, x) => p * x, 1) : 0; }); agg('SUMSQ', 1, 255, (...a) => sum(nums(a).map((x) => x * x)));
  agg('SUMPRODUCT', 1, 255, (...a) => {
    if (a.length === 1 && !isBlock(a[0])) return N(a[0]);
    let R = 0, C = 0; const l = a.map((v) => { if (isErr(v)) stop(v); return isBlock(v) ? v : new Arr([[v]]); });
    if (l.some((v) => v.rows !== l[0].rows || v.cols !== l[0].cols)) stop(VAL);
    for (const v of l) { const t = trim(v); R = Math.max(R, t.rows); C = Math.max(C, t.cols); }
    const out = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { let p = 1; for (const v of l) { const x = v.at(r, c); if (isErr(x)) stop(x); p *= typeof x === 'number' ? x : 0; } out.push(p); }
    return sum(out);
  });
  const two = (f) => (x, y) => { const [a, b] = pairs(x, y); return sum(a.map((v, i) => f(v, b[i]))); };
  agg('SUMX2MY2', 2, 2, two((x, y) => x * x - y * y)); agg('SUMX2PY2', 2, 2, two((x, y) => x * x + y * y)); agg('SUMXMY2', 2, 2, two((x, y) => (x - y) * (x - y)));
  agg('SERIESSUM', 4, 4, (x, n, m, c) => { const X = N(x), a = N(n), s = N(m); return sum(nums([c]).map((k, i) => k * Math.pow(X, a + i * s))); });
  math('BASE', 2, 3, (n, b, l = 0) => (n < 0 || b < 2 || b > 36 ? NUM : Math.floor(n).toString(b).toUpperCase().padStart(l, '0'))); one('DECIMAL', 2, 2, (t, b) => { const n = parseInt(toText(t), toNum(b)); return isNaN(n) ? NUM : n; });
  one('ROMAN', 1, 2, (n) => { n = toNum(n); if (isErr(n)) return n; return n < 0 || n > 3999 ? VAL : DE.formatNumber(Math.floor(n), 'upperRoman'); }); one('ARABIC', 1, 1, (t) => { const v = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }, s = toText(t).trim().toUpperCase(); let n = 0; const neg = s[0] === '-', q = neg ? s.slice(1) : s; for (let i = 0; i < q.length; i++) { if (!v[q[i]]) return VAL; n += v[q[i]] < (v[q[i + 1]] || 0) ? -v[q[i]] : v[q[i]]; } return neg ? -n : n; });

  // ---- matrices ----
  const mmul = (a, b) => a.map((r) => b[0].map((_, j) => sum(r.map((x, k) => x * b[k][j]))));
  // Gauss elimination, choosing the largest pivot at each step.
  const solve = (A, Bm) => {
    const n = A.length, M = A.map((r, i) => [...r, ...Bm[i]]); let det = 1;
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
      if (Math.abs(M[p][i]) < 1e-300) return { det: 0, x: null };
      if (p !== i) { [M[p], M[i]] = [M[i], M[p]]; det = -det; }
      det *= M[i][i];
      for (let r = 0; r < n; r++) if (r !== i) { const k = M[r][i] / M[i][i]; if (k) for (let c = i; c < M[r].length; c++) M[r][c] -= k * M[i][c]; }
    }
    return { det, x: M.map((r, i) => r.slice(n).map((v) => v / r[i])) };
  };
  const ident = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => (i === j ? 1 : 0)));
  agg('MMULT', 2, 2, (a, b) => { const x = numGrid(a), y = numGrid(b); if (x[0].length !== y.length) stop(VAL); return arr(mmul(x, y)); });
  agg('MDETERM', 1, 1, (a) => { const x = numGrid(a); if (x.length !== x[0].length) stop(VAL); return solve(x, x.map(() => [])).det; });
  agg('MINVERSE', 1, 1, (a) => { const x = numGrid(a); if (x.length !== x[0].length) stop(VAL); const s = solve(x, ident(x.length)); return s.x ? arr(s.x) : NUM; }); agg('MUNIT', 1, 1, (n) => arr(ident(N(n))));
  agg('TRANSPOSE', 1, 1, (v) => { const g = grid(v); return arr(g[0].map((_, j) => g.map((r) => (r[j] == null ? 0 : r[j])))); });

  // ---- conditions such as ">5" or "a*" ----
  const wild = (p) => new RegExp('^' + p.replace(/~([*?~])|([.+^${}()|[\]\\])|(\*)|(\?)/g, (_, t, s, a) => (t ? '\\' + t : s ? '\\' + s : a ? '[^]*' : '[^]')) + '$', 'i');
  const criterion = (c) => {
    if (isBlock(c)) c = c.at(0, 0);
    if (c == null) c = 0;
    if (typeof c === 'number') return (v) => v === c || (typeof v === 'string' && textNum(v) === c && v.trim() !== '');
    if (typeof c === 'boolean') return (v) => v === c;
    if (isErr(c)) return (v) => isErr(v) && v.e === c.e;
    const m = /^(<=|>=|<>|<|>|=)?([^]*)$/.exec(c), op = m[1] || '', t = m[2], n = t.trim() === '' ? null : textNum(t);
    if (op === '' || op === '=' || op === '<>') {
      let f;
      if (t === '') f = op === '' ? (v) => v == null || v === '' : (v) => v == null;
      else if (n != null) f = (v) => v === n || (typeof v === 'string' && textNum(v) === n);
      else if (/^(true|false)$/i.test(t)) f = (v) => v === /^t/i.test(t);
      else if (E[t.toUpperCase()]) f = (v) => isErr(v) && v.e === t.toUpperCase();
      else { const w = wild(t); f = (v) => typeof v === 'string' && w.test(v); }
      return op === '<>' ? (v) => !f(v) : f;
    }
    if (n != null) return { '<': (v) => typeof v === 'number' && v < n, '>': (v) => typeof v === 'number' && v > n, '<=': (v) => typeof v === 'number' && v <= n, '>=': (v) => typeof v === 'number' && v >= n }[op];
    const cm = DE.CX.cmpText;
    return { '<': (v) => typeof v === 'string' && cm(v, t) < 0, '>': (v) => typeof v === 'string' && cm(v, t) > 0, '<=': (v) => typeof v === 'string' && cm(v, t) <= 0, '>=': (v) => typeof v === 'string' && cm(v, t) >= 0 }[op];
  };
  DE.criterion = criterion;
  // Collects the values of "take" in the rows where every test passes.
  const pick = (take, tests) => {
    const refs = tests.filter((_, i) => i % 2 === 0), crit = tests.filter((_, i) => i % 2).map(criterion), first = refs[0];
    for (const r of refs) { if (isErr(r)) stop(r); if (!isBlock(r)) stop(VAL); if (r.rows !== first.rows || r.cols !== first.cols) stop(VAL); }
    let R = 0, C = 0;
    const blankOk = crit.every((f) => f(null));
    for (const r of [...refs, ...(blankOk && take ? [take] : [])]) { const t = trim(r); R = Math.max(R, t.rows); C = Math.max(C, t.cols); }
    if (blankOk && !take) { R = first.rows; C = first.cols; }
    R = Math.min(R, first.rows); C = Math.min(C, first.cols);
    const out = []; let n = 0;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { let ok = true; for (let k = 0; k < refs.length; k++) if (!crit[k](refs[k].at(r, c))) { ok = false; break; } if (ok) { n++; if (take) out.push(take.at(r, c)); } }
    return take ? out : n;
  };
  const like = (sumR, r) => { if (sumR == null) return r; if (!(sumR instanceof Ref)) return sumR; return new Ref(sumR.bk, sumR.s, sumR.r1, sumR.c1, Math.min(MAXR, sumR.r1 + r.rows) - 1, Math.min(MAXC, sumR.c1 + r.cols) - 1); };
  const onlyNum = (l) => l.filter((v) => (isErr(v) ? stop(v) : typeof v === 'number'));
  // Criteria given as a block give a block of answers.
  const overCrit = (idx, f) => function (...a) {
    const blocks = a.filter((v, i) => idx(i) && isBlock(v) && v.rows * v.cols > 1);
    if (!blocks.length || !this.arr) { a = a.map((v, i) => (idx(i) && isBlock(v) ? (this.arr || v.rows * v.cols === 1 ? v.at(0, 0) : this.bk.pick(v, this)) : v)); return safe(f).apply(this, a); }
    return DE.CX.lift(a.map((v, i) => (idx(i) ? v : null)), (xs) => safe(f).apply(this, a.map((v, i) => (idx(i) ? xs[i] : v))), this);
  };
  const odd = (i) => i % 2 === 1, evenUp = (i) => i > 0 && i % 2 === 0, second = (i) => i === 1;
  def('SUMIF', 2, 3, overCrit(second, (r, c, s) => { if (!isBlock(r)) stop(VAL); return sum(onlyNum(pick(like(s, r), [r, c]))); })); def('SUMIFS', 3, 255, overCrit(evenUp, (s, ...t) => sum(onlyNum(pick(s, t)))));
  def('COUNTIF', 2, 2, overCrit(second, (r, c) => pick(null, [r, c]))); def('COUNTIFS', 2, 254, overCrit(odd, (...t) => pick(null, t)));
  def('AVERAGEIF', 2, 3, overCrit(second, (r, c, s) => mean(onlyNum(pick(like(s, r), [r, c]))))); def('AVERAGEIFS', 3, 255, overCrit(evenUp, (s, ...t) => mean(onlyNum(pick(s, t)))));
  const maxOf = (l) => { let m = -Infinity; for (const x of l) if (x > m) m = x; return m === -Infinity ? 0 : m; }, minOf = (l) => { let m = Infinity; for (const x of l) if (x < m) m = x; return m === Infinity ? 0 : m; };
  def('MAXIFS', 3, 255, overCrit(evenUp, (s, ...t) => maxOf(onlyNum(pick(s, t))))); def('MINIFS', 3, 255, overCrit(evenUp, (s, ...t) => minOf(onlyNum(pick(s, t)))));

  // ---- counting and describing data ----
  agg('COUNT', 1, 255, (...a) => { let n = 0; each(a, (v, cell) => { if (typeof v === 'number' || (!cell && v != null && !isErr(v) && !isErr(toNum(v)))) n++; }); return n; });
  agg('COUNTA', 1, 255, (...a) => { let n = 0; each(a, (v, cell) => { if (v != null || !cell) n++; }); return n; });
  agg('COUNTBLANK', 1, 1, (a) => { if (!isBlock(a)) stop(VAL); const t = trim(a); let n = a.rows * a.cols - t.rows * t.cols; each([t], (v) => { if (v == null || v === '') n++; }); return n; });
  agg('AVERAGE', 1, 255, (...a) => mean(nums(a))); agg('AVERAGEA', 1, 255, (...a) => mean(numsA(a))); agg('MAX', 1, 255, (...a) => maxOf(nums(a))); agg('MIN', 1, 255, (...a) => minOf(nums(a))); agg('MAXA', 1, 255, (...a) => maxOf(numsA(a))); agg('MINA', 1, 255, (...a) => minOf(numsA(a)));
  const sorted = (a) => Float64Array.from(a).sort();
  const quant = (s, p) => { const k = (s.length - 1) * p, i = Math.floor(k + 1e-12), f = k - i; return f > 1e-12 ? s[i] + (s[i + 1] - s[i]) * f : s[i]; };
  const median = (a) => (a.length ? quant(sorted(a), 0.5) : stop(NUM));
  agg('MEDIAN', 1, 255, (...a) => median(nums(a)));
  const variance = (a, pop) => (a.length < (pop ? 1 : 2) ? stop(DIV) : dev(a) / (a.length - (pop ? 0 : 1)));
  agg('VAR VAR.S', 1, 255, (...a) => variance(nums(a))); agg('VARP VAR.P', 1, 255, (...a) => variance(nums(a), true)); agg('STDEV STDEV.S', 1, 255, (...a) => Math.sqrt(variance(nums(a)))); agg('STDEVP STDEV.P', 1, 255, (...a) => Math.sqrt(variance(nums(a), true)));
  agg('VARA', 1, 255, (...a) => variance(numsA(a))); agg('VARPA', 1, 255, (...a) => variance(numsA(a), true)); agg('STDEVA', 1, 255, (...a) => Math.sqrt(variance(numsA(a)))); agg('STDEVPA', 1, 255, (...a) => Math.sqrt(variance(numsA(a), true)));
  agg('DEVSQ', 1, 255, (...a) => dev(nums(a))); agg('AVEDEV', 1, 255, (...a) => { const l = nums(a); if (!l.length) return NUM; const m = mean(l); return mean(l.map((x) => Math.abs(x - m))); });
  agg('GEOMEAN', 1, 255, (...a) => { const l = nums(a); return !l.length || l.some((x) => x <= 0) ? NUM : Math.exp(mean(l.map(Math.log))); }); agg('HARMEAN', 1, 255, (...a) => { const l = nums(a); return !l.length || l.some((x) => x <= 0) ? NUM : l.length / sum(l.map((x) => 1 / x)); });
  agg('SKEW', 1, 255, (...a) => { const l = nums(a), n = l.length; if (n < 3) stop(DIV); const m = mean(l), s = Math.sqrt(variance(l)); return s === 0 ? DIV : (n / ((n - 1) * (n - 2))) * sum(l.map((x) => ((x - m) / s) ** 3)); });
  agg('SKEW.P', 1, 255, (...a) => { const l = nums(a), m = mean(l), s = Math.sqrt(variance(l, true)); return s === 0 ? DIV : mean(l.map((x) => ((x - m) / s) ** 3)); });
  agg('KURT', 1, 255, (...a) => { const l = nums(a), n = l.length; if (n < 4) stop(DIV); const m = mean(l), s = Math.sqrt(variance(l)); return s === 0 ? DIV : ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * sum(l.map((x) => ((x - m) / s) ** 4)) - (3 * (n - 1) ** 2) / ((n - 2) * (n - 3)); });
  const kth = (big) => (a, k) => { const s = sorted(nums([a])), f = (q) => { q = toNum(q); if (isErr(q)) return q; q = Math.ceil(q); return q < 1 || q > s.length ? NUM : s[big ? s.length - q : q - 1]; }; return isBlock(k) ? DE.CX.lift([k], ([q]) => f(q)) : f(k); };
  def('LARGE', 2, 2, safe(function (a, k) { if (isBlock(k) && !this.arr) k = this.bk.pick(k, this); return kth(true)(a, k); })); def('SMALL', 2, 2, safe(function (a, k) { if (isBlock(k) && !this.arr) k = this.bk.pick(k, this); return kth(false)(a, k); }));
  const pInc = (a, p) => { const s = sorted(nums([a])); return !s.length || p < 0 || p > 1 ? NUM : quant(s, p); }, pExc = (a, p) => { const s = sorted(nums([a])), n = s.length, k = p * (n + 1); if (!n || p <= 0 || p >= 1 || k < 1 || k > n) return NUM; const i = Math.floor(k); return i >= n ? s[n - 1] : s[i - 1] + (k - i) * (s[i] - s[i - 1]); };
  agg('PERCENTILE PERCENTILE.INC', 2, 2, (a, p) => pInc(a, N(p))); agg('PERCENTILE.EXC', 2, 2, (a, p) => pExc(a, N(p))); agg('QUARTILE QUARTILE.INC', 2, 2, (a, q) => pInc(a, Math.floor(N(q)) / 4)); agg('QUARTILE.EXC', 2, 2, (a, q) => pExc(a, Math.floor(N(q)) / 4));
  const cut = (x, d) => { const k = p10(d); return Math.floor(+(x * k).toPrecision(12)) / k; };
  const prank = (exc) => (a, x, d) => { const s = [...sorted(nums([a]))], v = N(x), n = s.length, dg = d == null ? 3 : N(d); if (!n) stop(NUM); if (v < s[0] || v > s[n - 1]) stop(NA); const lo = s.filter((y) => y < v).length; let k = lo; if (s[lo] !== v) k = lo - 1 + (v - s[lo - 1]) / (s[lo] - s[lo - 1]); return cut(exc ? (k + 1) / (n + 1) : n === 1 ? 1 : k / (n - 1), dg); };
  agg('PERCENTRANK PERCENTRANK.INC', 2, 3, prank(false)); agg('PERCENTRANK.EXC', 2, 3, prank(true));
  const rankOf = (avg) => (x, a, o) => { const v = N(x), l = nums([a]), up = o != null && N(o) !== 0; if (!l.includes(v)) stop(NA); const b = l.filter((y) => (up ? y < v : y > v)).length + 1; return avg ? b + (l.filter((y) => y === v).length - 1) / 2 : b; };
  agg('RANK RANK.EQ', 2, 3, rankOf(false)); agg('RANK.AVG', 2, 3, rankOf(true));
  const modes = (l) => { const m = new Map(); l.forEach((x) => m.set(x, (m.get(x) || 0) + 1)); const top = Math.max(...m.values()); return top < 2 ? stop(NA) : [...m].filter(([, n]) => n === top).map(([v]) => v); };
  agg('MODE MODE.SNGL', 1, 255, (...a) => { const l = nums(a); return l.length ? modes(l)[0] : stop(NA); }); agg('MODE.MULT', 1, 255, (...a) => arr(modes(nums(a)).map((v) => [v])));
  agg('TRIMMEAN', 2, 2, (a, p) => { const s = [...sorted(nums([a]))], f = N(p); if (f < 0 || f >= 1) stop(NUM); const k = Math.floor((s.length * f) / 2 + 1e-9); return mean(s.slice(k, s.length - k)); });
  agg('FREQUENCY', 2, 2, (a, b) => { const l = nums([a]), bins = nums([b]), s = [...bins].sort((x, y) => x - y), n = new Array(s.length + 1).fill(0); l.forEach((x) => { const i = s.findIndex((q) => x <= q); n[i < 0 ? s.length : i]++; }); return arr(n.map((x) => [x])); });
  math('STANDARDIZE', 3, 3, (x, m, s) => (s <= 0 ? NUM : (x - m) / s));

  // ---- straight-line fits ----
  const fit = (y, x) => { const [b, a] = pairs(y, x); if (!a.length) stop(DIV); const mx = mean(a), my = mean(b), sxx = dev(a, mx), sxy = sum(a.map((v, i) => (v - mx) * (b[i] - my))), syy = dev(b, my); return { n: a.length, mx, my, sxx, sxy, syy }; };
  const nz = (v) => (v === 0 ? stop(DIV) : v);
  agg('CORREL PEARSON', 2, 2, (a, b) => { const f = fit(a, b); return f.sxy / Math.sqrt(nz(f.sxx * f.syy)); }); agg('RSQ', 2, 2, (a, b) => { const f = fit(a, b); return (f.sxy * f.sxy) / nz(f.sxx * f.syy); }); agg('SLOPE', 2, 2, (y, x) => { const f = fit(y, x); return f.sxy / nz(f.sxx); }); agg('INTERCEPT', 2, 2, (y, x) => { const f = fit(y, x); return f.my - (f.sxy / nz(f.sxx)) * f.mx; });
  agg('STEYX', 2, 2, (y, x) => { const f = fit(y, x); if (f.n < 3) stop(DIV); return Math.sqrt((f.syy - (f.sxy * f.sxy) / nz(f.sxx)) / (f.n - 2)); }); agg('COVAR COVARIANCE.P', 2, 2, (a, b) => { const f = fit(a, b); return f.sxy / f.n; }); agg('COVARIANCE.S', 2, 2, (a, b) => { const f = fit(a, b); return f.n < 2 ? DIV : f.sxy / (f.n - 1); });
  agg('FORECAST FORECAST.LINEAR', 3, 3, (x, y, xs) => { const f = fit(y, xs); return f.my + (f.sxy / nz(f.sxx)) * (N(x) - f.mx); });
  // Least squares with any number of columns, through the normal equations of centered data.
  const linear = (y, x, con) => {
    const Y = numGrid(y).flat(); let X;
    if (x == null) X = Y.map((_, i) => [i + 1]);
    else { const g = numGrid(x); X = g.length === Y.length ? g : g[0].length === Y.length ? g[0].map((_, j) => g.map((r) => r[j])) : g.length * g[0].length === Y.length ? g.flat().map((v) => [v]) : stop(REF); }
    const n = Y.length, k = X[0].length, mx = con ? X[0].map((_, j) => mean(X.map((r) => r[j]))) : new Array(k).fill(0), my = con ? mean(Y) : 0;
    const A = mx.map((_, i) => mx.map((__, j) => sum(X.map((r) => (r[i] - mx[i]) * (r[j] - mx[j]))))), b = mx.map((_, i) => [sum(X.map((r, q) => (r[i] - mx[i]) * (Y[q] - my)))]);
    const s = solve(A, b.map((r, i) => [r[0], ...ident(k)[i]]));
    if (!s.x) stop(NUM);
    const m = s.x.map((r) => r[0]), Ai = s.x.map((r) => r.slice(1)), c = con ? my - sum(m.map((v, i) => v * mx[i])) : 0;
    const res = sum(X.map((r, q) => (Y[q] - c - sum(r.map((v, i) => v * m[i]))) ** 2)), tot = sum(Y.map((v) => (v - my) ** 2)), df = n - k - (con ? 1 : 0), se2 = df > 0 ? res / df : 0;
    const se = Ai.map((r, i) => Math.sqrt(se2 * r[i])), sec = con ? Math.sqrt(se2 * (1 / n + sum(mx.map((v, i) => v * sum(mx.map((w, j) => Ai[i][j] * w)))))) : NA;
    return { m, c, se, sec, r2: tot ? 1 - res / tot : 1, sey: Math.sqrt(se2), F: df > 0 && res ? (tot - res) / k / se2 : NUM, df, reg: tot - res, res, X };
  };
  const linest = (log) => (y, x, c, st) => {
    const con = c == null || B(c), Y = log ? new Arr(numGrid(y).map((r) => r.map((v) => (v <= 0 ? stop(NUM) : Math.log(v))))) : y, f = linear(Y, x, con), z = log ? Math.exp : (v) => v;
    const top = [...f.m.map(z).reverse(), z(f.c)];
    if (st == null || !B(st)) return arr([top]);
    const pad = (l) => [...l, ...new Array(top.length - l.length).fill(NA)];
    return arr([top, [...[...f.se].reverse(), f.sec], pad([f.r2, f.sey]), pad([f.F, f.df]), pad([f.reg, f.res])]);
  };
  agg('LINEST', 1, 4, linest(false)); agg('LOGEST', 1, 4, linest(true));
  const trend = (log) => (y, x, nx, c) => { const con = c == null || B(c), Y = log ? new Arr(numGrid(y).map((r) => r.map(Math.log))) : y, f = linear(Y, x, con); let P = f.X, shape = grid(y); if (nx != null) { const g = numGrid(nx); shape = f.m.length === 1 ? g : g[0].length === f.m.length ? g.map(() => [0]) : [g[0].map(() => 0)]; P = f.m.length === 1 ? g.flat().map((v) => [v]) : g[0].length === f.m.length ? g : g[0].map((_, j) => g.map((r) => r[j])); } const v = P.map((r) => f.c + sum(r.map((q, i) => q * f.m[i]))).map((q) => (log ? Math.exp(q) : q)); let i = 0; return arr(shape.map((r) => r.map(() => v[i++]))); };
  agg('TREND', 1, 4, trend(false)); agg('GROWTH', 1, 4, trend(true));

  // ---- probability ----
  // Log of the gamma function: Stirling's series after stepping the argument up.
  const lgam = (x) => {
    if (x <= 0 && Number.isInteger(x)) return Infinity;
    if (x < 0.5) return Math.log(PI / Math.abs(Math.sin(PI * x))) - lgam(1 - x);
    let s = 0; while (x < 15) { s -= Math.log(x); x++; }
    const y = 1 / (x * x);
    return s + (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * PI) + (1 / 12 - y * (1 / 360 - y * (1 / 1260 - y * (1 / 1680 - y * (1 / 1188 - (y * 691) / 360360))))) / x;
  };
  const gamma = (x) => { if (Number.isInteger(x)) return x <= 0 ? NaN : x < 172 ? fact(x - 1) : Infinity; const v = Math.exp(lgam(x)); return x < 0 && Math.floor(x) % 2 ? -v : v; };
  // Evaluates a continued fraction from the front (modified Lentz method).
  const cfrac = (a, b) => { const tiny = 1e-300; let f = b(0) || tiny, C = f, D = 0; for (let i = 1; i < 20000; i++) { D = b(i) + a(i) * D || tiny; D = 1 / D; C = b(i) + a(i) / C || tiny; const d = C * D; f *= d; if (Math.abs(d - 1) < 1e-16) break; } return f; };
  // Lower part of the gamma distribution.
  const gamP = (a, x) => { if (x <= 0) return 0; if (x < a + 1) { let t = 1 / a, s = t; for (let n = 1; n < 20000; n++) { t *= x / (a + n); s += t; if (t < s * 1e-17) break; } return s * Math.exp(-x + a * Math.log(x) - lgam(a)); } return 1 - gamQ(a, x); };
  const gamQ = (a, x) => { if (x <= 0) return 1; if (x < a + 1) return 1 - gamP(a, x); return Math.exp(-x + a * Math.log(x) - lgam(a)) / cfrac((i) => -i * (i - a), (i) => x + 2 * i + 1 - a); };
  // Lower part of the beta distribution.
  const betaI = (x, a, b) => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    if (x > (a + 1) / (a + b + 2)) return 1 - betaI(1 - x, b, a);
    const k = Math.exp(lgam(a + b) - lgam(a) - lgam(b) + a * Math.log(x) + b * Math.log1p(-x)) / a;
    return k / cfrac((i) => { if (i % 2) { const m = (i - 1) / 2; return (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1)); } const m = i / 2; return (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)); }, () => 1);
  };
  const erfc = (x) => (x < 0 ? 2 - erfc(-x) : x === 0 ? 1 : gamQ(0.5, x * x)), erf = (x) => (x < 0 ? -erf(-x) : gamP(0.5, x * x));
  const phi = (z) => 0.5 * erfc(-z / Math.SQRT2), pdf = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * PI);
  // Finds x where a rising function reaches p: widen, halve, then polish.
  const invert = (F, p, lo, hi) => {
    let g = 0; while (F(hi) < p && g++ < 1100) hi = hi > 0 ? hi * 2 : hi / 2 + 1; g = 0; while (F(lo) > p && g++ < 1100) lo = lo < 0 ? lo * 2 : lo / 2;
    for (let i = 0; i < 400; i++) { const m = (lo + hi) / 2; if (m === lo || m === hi) break; if (F(m) < p) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  const zInv = (p) => (p === 0.5 ? 0 : p < 0.5 ? -zInv(1 - p) : invert((z) => -erfc(z / Math.SQRT2) / 2, -(1 - p), 0, 2));
  const tTail = (t, v) => 0.5 * betaI(v / (v + t * t), v / 2, 0.5); // area beyond |t|
  const tCdf = (t, v) => (t >= 0 ? 1 - tTail(t, v) : tTail(t, v)), fTail = (f, a, b) => (f <= 0 ? 1 : betaI(b / (b + a * f), b / 2, a / 2));
  const tInv2 = (p, v) => (p === 1 ? 0 : invert((t) => -2 * tTail(t, v), -p, 0, 2));
  Object.assign(DE, { stat: { phi, tTail, tCdf, fTail, gamQ, betaI, zInv, tInv2, mean, sum, dev, variance, quant, sorted, solve } });
  const P01 = (p) => p > 0 && p < 1;
  math('GAMMALN GAMMALN.PRECISE', 1, 1, (x) => (x <= 0 ? NUM : lgam(x))); math('GAMMA', 1, 1, (x) => (x <= 0 && Number.isInteger(x) ? NUM : gamma(x))); math('ERF', 1, 2, (a, b) => (b === undefined ? erf(a) : erf(b) - erf(a))); math('ERF.PRECISE', 1, 1, erf); math('ERFC ERFC.PRECISE', 1, 1, erfc); math('PHI', 1, 1, pdf); math('GAUSS', 1, 1, (z) => phi(z) - 0.5);
  math('NORMSDIST', 1, 1, phi); math('NORM.S.DIST', 2, 2, (z, c) => (c ? phi(z) : pdf(z))); math('NORMDIST NORM.DIST', 4, 4, (x, m, s, c) => (s <= 0 ? NUM : c ? phi((x - m) / s) : pdf((x - m) / s) / s)); math('NORMSINV NORM.S.INV', 1, 1, (p) => (P01(p) ? zInv(p) : NUM)); math('NORMINV NORM.INV', 3, 3, (p, m, s) => (P01(p) && s > 0 ? m + s * zInv(p) : NUM));
  math('LOGNORMDIST', 3, 3, (x, m, s) => (x <= 0 || s <= 0 ? NUM : phi((Math.log(x) - m) / s))); math('LOGNORM.DIST', 4, 4, (x, m, s, c) => (x <= 0 || s <= 0 ? NUM : c ? phi((Math.log(x) - m) / s) : pdf((Math.log(x) - m) / s) / (x * s))); math('LOGINV LOGNORM.INV', 3, 3, (p, m, s) => (P01(p) && s > 0 ? Math.exp(m + s * zInv(p)) : NUM));
  math('TDIST', 3, 3, (t, v, k) => (t < 0 || v < 1 || (k !== 1 && k !== 2) ? NUM : k * tTail(t, Math.floor(v)))); math('T.DIST', 3, 3, (t, v, c) => (v < 1 ? NUM : ((v = Math.floor(v)), c ? tCdf(t, v) : Math.exp(lgam((v + 1) / 2) - lgam(v / 2)) / Math.sqrt(v * PI) * Math.pow(1 + (t * t) / v, -(v + 1) / 2)))); math('T.DIST.2T', 2, 2, (t, v) => (t < 0 || v < 1 ? NUM : 2 * tTail(t, Math.floor(v)))); math('T.DIST.RT', 2, 2, (t, v) => (v < 1 ? NUM : 1 - tCdf(t, Math.floor(v)))); math('TINV T.INV.2T', 2, 2, (p, v) => (p <= 0 || p > 1 || v < 1 ? NUM : tInv2(p, Math.floor(v)))); math('T.INV', 2, 2, (p, v) => (!P01(p) || v < 1 ? NUM : p < 0.5 ? -tInv2(2 * p, Math.floor(v)) : tInv2(2 * (1 - p), Math.floor(v))));
  math('CHIDIST CHISQ.DIST.RT', 2, 2, (x, v) => (x < 0 || v < 1 ? NUM : gamQ(Math.floor(v) / 2, x / 2))); math('CHISQ.DIST', 3, 3, (x, v, c) => (x < 0 || v < 1 ? NUM : c ? gamP(Math.floor(v) / 2, x / 2) : Math.exp((v / 2 - 1) * Math.log(x) - x / 2 - (v / 2) * Math.LN2 - lgam(v / 2)))); math('CHIINV CHISQ.INV.RT', 2, 2, (p, v) => (p <= 0 || p > 1 ? NUM : invert((x) => -gamQ(Math.floor(v) / 2, x / 2), -p, 0, v))); math('CHISQ.INV', 2, 2, (p, v) => (p < 0 || p >= 1 ? NUM : invert((x) => gamP(Math.floor(v) / 2, x / 2), p, 0, v)));
  math('FDIST F.DIST.RT', 3, 3, (x, a, b) => (x < 0 ? NUM : fTail(x, Math.floor(a), Math.floor(b)))); math('F.DIST', 4, 4, (x, a, b, c) => (x < 0 ? NUM : c ? 1 - fTail(x, a, b) : Math.exp(lgam((a + b) / 2) - lgam(a / 2) - lgam(b / 2) + (a / 2) * Math.log(a / b) + (a / 2 - 1) * Math.log(x) - ((a + b) / 2) * Math.log(1 + (a * x) / b)))); math('FINV F.INV.RT', 3, 3, (p, a, b) => (p <= 0 || p > 1 ? NUM : invert((x) => -fTail(x, Math.floor(a), Math.floor(b)), -p, 0, 1))); math('F.INV', 3, 3, (p, a, b) => (p < 0 || p >= 1 ? NUM : invert((x) => 1 - fTail(x, Math.floor(a), Math.floor(b)), p, 0, 1)));
  const binP = (k, n, p) => (p === 0 ? (k === 0 ? 1 : 0) : p === 1 ? (k === n ? 1 : 0) : Math.exp(lgam(n + 1) - lgam(k + 1) - lgam(n - k + 1) + k * Math.log(p) + (n - k) * Math.log1p(-p))), range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
  math('BINOMDIST BINOM.DIST', 4, 4, (k, n, p, c) => { k = Math.floor(k); n = Math.floor(n); return k < 0 || k > n || p < 0 || p > 1 ? NUM : c ? (k === n ? 1 : 1 - betaI(p, k + 1, n - k)) : binP(k, n, p); }); math('BINOM.DIST.RANGE', 3, 4, (n, p, a, b = a) => sum(range(Math.floor(a), Math.floor(b)).map((k) => binP(k, Math.floor(n), p)))); math('CRITBINOM BINOM.INV', 3, 3, (n, p, a) => { let s = 0; for (let k = 0; k <= n; k++) { s += binP(k, Math.floor(n), p); if (s >= a - 1e-14) return k; } return n; });
  math('NEGBINOMDIST', 3, 3, (f, s, p) => comb(f + s - 1, s - 1) * Math.pow(p, s) * Math.pow(1 - p, f)); math('NEGBINOM.DIST', 4, 4, (f, s, p, c) => (c ? betaI(p, s, f + 1) : comb(f + s - 1, s - 1) * Math.pow(p, s) * Math.pow(1 - p, f)));
  math('POISSON POISSON.DIST', 3, 3, (k, m, c) => { k = Math.floor(k); return k < 0 || m < 0 ? NUM : c ? gamQ(k + 1, m) : Math.exp(k * Math.log(m) - m - lgam(k + 1)); }); math('EXPONDIST EXPON.DIST', 3, 3, (x, l, c) => (x < 0 || l <= 0 ? NUM : c ? 1 - Math.exp(-l * x) : l * Math.exp(-l * x)));
  math('GAMMADIST GAMMA.DIST', 4, 4, (x, a, b, c) => (x < 0 || a <= 0 || b <= 0 ? NUM : c ? gamP(a, x / b) : Math.exp((a - 1) * Math.log(x) - x / b - a * Math.log(b) - lgam(a)))); math('GAMMAINV GAMMA.INV', 3, 3, (p, a, b) => (p < 0 || p >= 1 ? NUM : b * invert((x) => gamP(a, x), p, 0, a)));
  math('BETADIST', 3, 5, (x, a, b, lo = 0, hi = 1) => betaI((x - lo) / (hi - lo), a, b)); math('BETA.DIST', 4, 6, (x, a, b, c, lo = 0, hi = 1) => { const z = (x - lo) / (hi - lo); return c ? betaI(z, a, b) : Math.exp(lgam(a + b) - lgam(a) - lgam(b) + (a - 1) * Math.log(z) + (b - 1) * Math.log(1 - z)) / (hi - lo); }); math('BETAINV BETA.INV', 3, 5, (p, a, b, lo = 0, hi = 1) => { let l = 0, h = 1; for (let i = 0; i < 200; i++) { const m = (l + h) / 2; if (betaI(m, a, b) < p) l = m; else h = m; } return lo + ((l + h) / 2) * (hi - lo); });
  math('WEIBULL WEIBULL.DIST', 4, 4, (x, a, b, c) => (x < 0 ? NUM : c ? 1 - Math.exp(-Math.pow(x / b, a)) : (a / b) * Math.pow(x / b, a - 1) * Math.exp(-Math.pow(x / b, a))));
  const hyp = (k, n, K, M) => Math.exp(lgam(K + 1) - lgam(k + 1) - lgam(K - k + 1) + lgam(M - K + 1) - lgam(n - k + 1) - lgam(M - K - n + k + 1) - lgam(M + 1) + lgam(n + 1) + lgam(M - n + 1));
  math('HYPGEOMDIST', 4, 4, hyp); math('HYPGEOM.DIST', 5, 5, (k, n, K, M, c) => (c ? sum(range(Math.max(0, n + K - M), k).map((i) => hyp(i, n, K, M))) : hyp(k, n, K, M))); math('FISHER', 1, 1, (x) => (Math.abs(x) >= 1 ? NUM : Math.atanh(x))); math('FISHERINV', 1, 1, Math.tanh);
  math('CONFIDENCE CONFIDENCE.NORM', 3, 3, (a, s, n) => (!P01(a) || s <= 0 || n < 1 ? NUM : (zInv(1 - a / 2) * s) / Math.sqrt(Math.floor(n)))); math('CONFIDENCE.T', 3, 3, (a, s, n) => (n < 2 ? DIV : (tInv2(a, Math.floor(n) - 1) * s) / Math.sqrt(Math.floor(n))));
  agg('PROB', 3, 4, (x, p, lo, hi) => { const [a, b] = pairs(x, p), l = N(lo), h = hi == null ? l : N(hi); return sum(b.filter((_, i) => a[i] >= l && a[i] <= h)); });
  // Compares two groups of numbers. Kind 1 is paired, 2 assumes equal spread, 3 does not.
  const ttest = (a, b, kind) => {
    if (kind === 1) { const d = a.map((v, i) => v - b[i]), n = d.length, t = mean(d) / Math.sqrt(variance(d) / n); return { t, df: n - 1, p: 2 * tTail(Math.abs(t), n - 1) }; }
    const n = a.length, m = b.length, va = variance(a), vb = variance(b), D = mean(a) - mean(b);
    if (kind === 2) { const s = ((n - 1) * va + (m - 1) * vb) / (n + m - 2), t = D / Math.sqrt(s * (1 / n + 1 / m)); return { t, df: n + m - 2, p: 2 * tTail(Math.abs(t), n + m - 2) }; }
    const q = va / n + vb / m, t = D / Math.sqrt(q), df = (q * q) / ((va / n) ** 2 / (n - 1) + (vb / m) ** 2 / (m - 1)); return { t, df, p: 2 * tTail(Math.abs(t), df) };
  };
  DE.stat.ttest = ttest;
  agg('TTEST T.TEST', 4, 4, (a, b, tails, kind) => { const k = N(kind), [x, y] = k === 1 ? pairs(a, b) : [nums([a]), nums([b])]; return (ttest(x, y, k).p * N(tails)) / 2; });
  agg('ZTEST Z.TEST', 2, 3, (a, x, s) => { const l = nums([a]); return 1 - phi((mean(l) - N(x)) / ((s == null ? Math.sqrt(variance(l)) : N(s)) / Math.sqrt(l.length))); });
  agg('FTEST F.TEST', 2, 2, (a, b) => { const x = nums([a]), y = nums([b]), f = variance(x) / variance(y), p = fTail(f, x.length - 1, y.length - 1); return 2 * Math.min(p, 1 - p); });
  agg('CHITEST CHISQ.TEST', 2, 2, (o, e) => { const x = numGrid(o), y = numGrid(e), df = x.length === 1 || x[0].length === 1 ? x.length * x[0].length - 1 : (x.length - 1) * (x[0].length - 1); return gamQ(df / 2, sum(x.flatMap((r, i) => r.map((v, j) => (v - y[i][j]) ** 2 / y[i][j]))) / 2); });

  // ---- text ----
  const str = (names, min, max, f) => one(names, min, max, (...a) => { const v = f(...a); return typeof v === 'string' && v.length > 32767 ? VAL : v; });
  const opt = (v, d) => { if (v === undefined) return d; const n = toNum(v); return isErr(n) ? n : Math.trunc(n); };
  const chars = (t) => toText(t);
  str('LEFT LEFTB', 1, 2, (t, n) => { const k = opt(n, 1); return isErr(k) ? k : k < 0 ? VAL : chars(t).slice(0, k); }); str('RIGHT RIGHTB', 1, 2, (t, n) => { const k = opt(n, 1), s = chars(t); return isErr(k) ? k : k < 0 ? VAL : k === 0 ? '' : s.slice(-k); }); str('MID MIDB', 3, 3, (t, a, n) => { const i = opt(a), k = opt(n); return isErr(i) ? i : isErr(k) ? k : i < 1 || k < 0 ? VAL : chars(t).substr(i - 1, k); });
  str('LEN LENB', 1, 1, (t) => chars(t).length); str('LOWER', 1, 1, (t) => toText(t).toLowerCase()); str('UPPER', 1, 1, (t) => toText(t).toUpperCase()); str('PROPER', 1, 1, (t) => toText(t).toLowerCase().replace(/(^|[^\p{L}\p{M}])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())); str('TRIM', 1, 1, (t) => toText(t).replace(/ +/g, ' ').replace(/^ | $/g, '')); str('CLEAN', 1, 1, (t) => toText(t).replace(/[\u0000-\u001f]/g, ''));
  const uni1252 = '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';
  one('CHAR', 1, 1, (n) => { n = Math.floor(toNum(n)); return n < 1 || n > 255 || isNaN(n) ? VAL : n >= 128 && n < 160 ? uni1252[n - 128] : String.fromCharCode(n); }); one('CODE', 1, 1, (t) => { const s = toText(t); if (!s) return VAL; const i = uni1252.indexOf(s[0]); return i >= 0 ? 128 + i : s.charCodeAt(0) < 256 ? s.charCodeAt(0) : 63; }); one('UNICHAR', 1, 1, (n) => { n = toNum(n); return n < 1 || n > 0x10ffff ? VAL : String.fromCodePoint(Math.floor(n)); }); one('UNICODE', 1, 1, (t) => (toText(t) ? toText(t).codePointAt(0) : VAL));
  agg('CONCATENATE', 1, 255, function (...a) { return a.map((v) => T(this.bk.one(v, this))).join(''); }); agg('CONCAT', 1, 255, (...a) => { let s = ''; each(a, (v) => { if (isErr(v)) stop(v); s += toText(v); }); return s; });
  agg('TEXTJOIN', 3, 254, (d, skip, ...a) => { const ds = flat(d).map(toText), k = B(skip), l = []; each(a, (v) => { if (isErr(v)) stop(v); const t = toText(v); if (!k || t !== '') l.push(t); }); return l.reduce((s, t, i) => s + (i ? ds[(i - 1) % ds.length] : '') + t, ''); });
  one('EXACT', 2, 2, (a, b) => toText(a) === toText(b)); str('REPT', 2, 2, (t, n) => { n = Math.floor(toNum(n)); return n < 0 || toText(t).length * n > 32767 ? VAL : toText(t).repeat(n); });
  one('FIND FINDB', 2, 3, (a, t, s) => { const k = opt(s, 1), i = k < 1 ? -1 : toText(t).indexOf(toText(a), k - 1); return i < 0 ? VAL : i + 1; }); one('SEARCH SEARCHB', 2, 3, (a, t, s) => { const k = opt(s, 1), p = toText(a), x = toText(t); if (k < 1 || k > x.length + 1) return VAL; if (!/[*?~]/.test(p)) { const i = x.toLowerCase().indexOf(p.toLowerCase(), k - 1); return i < 0 ? VAL : i + 1; } const rx = new RegExp(wild(p).source.slice(1, -1).replace(/\[\^\]\*/g, '[^]*?'), 'i'), m = rx.exec(x.slice(k - 1)); return m ? m.index + k : VAL; });
  str('SUBSTITUTE', 3, 4, (t, a, b, n) => { const s = toText(t), x = toText(a), y = toText(b); if (!x) return s; if (n === undefined) return s.split(x).join(y); let i = -1, k = opt(n); if (k < 1) return VAL; do i = s.indexOf(x, i + 1); while (i >= 0 && --k); return i < 0 ? s : s.slice(0, i) + y + s.slice(i + x.length); }); str('REPLACE REPLACEB', 4, 4, (t, a, n, b) => { const s = toText(t), i = opt(a), k = opt(n); return i < 1 || k < 0 ? VAL : s.slice(0, i - 1) + toText(b) + s.slice(i - 1 + k); });
  one('T', 1, 1, (v) => (typeof v === 'string' ? v : '')); one('VALUE', 1, 1, (v) => { if (typeof v === 'number') return v; if (typeof v === 'boolean') return VAL; const n = textNum(toText(v)); return n == null ? VAL : n; }); one('NUMBERVALUE', 1, 3, (t, d, g) => { let s = toText(t).replace(/\s/g, ''); const D = d === undefined ? '.' : toText(d)[0], G = g === undefined ? ',' : toText(g)[0]; if (!s) return 0; s = s.split(G).join('').replace(D, '.'); let p = 0; while (s.endsWith('%')) { s = s.slice(0, -1); p++; } return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? +s / Math.pow(100, p) : VAL; });
  FN.TEXT = { min: 2, max: 2, one: true, f: (v, f) => { const c = toText(f); if (typeof v === 'string') { const n = textNum(v); if (n != null) v = n; } if (v == null) v = 0; if (c === '') return ''; return DE.formatValue(v, c).text.replace(/\u0001./g, ''); } };
  one('FIXED', 1, 3, (x, d, nc) => { x = toNum(x); if (isErr(x)) return x; const k = opt(d, 2), r = FN.ROUND.f(x, k); return DE.formatValue(r, (nc !== undefined && toBool(nc) === true ? '0' : '#,##0') + (k > 0 ? '.' + '0'.repeat(k) : '')).text; }); one('DOLLAR', 1, 2, (x, d) => { x = toNum(x); if (isErr(x)) return x; const k = opt(d, 2), f = '$#,##0' + (k > 0 ? '.' + '0'.repeat(k) : ''); return DE.formatValue(FN.ROUND.f(x, k), `${f};(${f})`).text; });
  const splitAt = (after) => (t, d, n, mode, end, miss) => {
    const s = T(t), ds = flat(d).map(toText), k = n == null ? 1 : Math.trunc(N(n)), ci = mode != null && N(mode) === 1, h = ci ? s.toLowerCase() : s, L = ds.map((x) => (ci ? x.toLowerCase() : x)), hits = [];
    if (!k) stop(VAL);
    for (let i = 0; i < s.length;) { const m = L.findIndex((x) => x && h.startsWith(x, i)); if (m >= 0) { hits.push([i, ds[m].length]); i += ds[m].length; } else i++; }
    if (end != null && N(end)) { if (k > 0) hits.push([s.length, 0]); else hits.unshift([0, 0]); }
    const q = hits[k > 0 ? k - 1 : hits.length + k];
    return !q ? (miss === undefined ? NA : miss) : after ? s.slice(q[0] + q[1]) : s.slice(0, q[0]);
  };
  agg('TEXTBEFORE', 2, 6, splitAt(false)); agg('TEXTAFTER', 2, 6, splitAt(true));
  agg('TEXTSPLIT', 2, 6, (t, cd, rd, skip, mode, pad) => { const s = T(t), ig = skip != null && B(skip), rx = (d) => new RegExp(flat(d).map(toText).filter(Boolean).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), mode != null && N(mode) ? 'gi' : 'g'), cutBy = (x, d) => (d == null ? [x] : x.split(rx(d)).filter((q) => !ig || q)); const rows = cutBy(s, rd).map((r) => cutBy(r, cd)), w = Math.max(...rows.map((r) => r.length)); return arr(rows.map((r) => [...r, ...new Array(w - r.length).fill(pad === undefined ? NA : pad)])); });
  one('ENCODEURL', 1, 1, (t) => encodeURIComponent(toText(t)));
  def('HYPERLINK', 1, 2, function (u, t) { const v = this.bk.one(t === undefined ? u : t, this); return v == null ? 0 : v; });

  // ---- yes and no ----
  const logic = (f) => (...a) => { const l = []; each(a, (v, cell) => { if (isErr(v)) stop(v); if (typeof v === 'boolean') l.push(v); else if (typeof v === 'number') l.push(v !== 0); else if (!cell && typeof v === 'string') { const b = toBool(v); if (isErr(b)) stop(b); l.push(b); } else if (!cell && v == null) l.push(false); }); return l.length ? f(l) : VAL; };
  agg('AND', 1, 255, logic((l) => l.every(Boolean))); agg('OR', 1, 255, logic((l) => l.some(Boolean))); agg('XOR', 1, 254, logic((l) => l.filter(Boolean).length % 2 === 1)); one('NOT', 1, 1, (v) => { const b = toBool(v); return isErr(b) ? b : !b; }); def('TRUE', 0, 0, () => true); def('FALSE', 0, 0, () => false);
  const zero = (v) => (v === undefined || v === null ? 0 : v);
  raw('IF', (a, ctx, bk) => {
    if (!a.length || a.length > 3) return VAL;
    const c = bk.one(bk.ev(a[0], ctx), ctx);
    if (isBlock(c)) { const y = a[1] ? bk.one(bk.ev(a[1], ctx), ctx) : true, n = a[2] ? bk.one(bk.ev(a[2], ctx), ctx) : false; return DE.CX.lift([c, y, n], ([q, u, w]) => { const b = toBool(q); return isErr(b) ? b : zero(b ? u : w); }, ctx); }
    const b = toBool(c); if (isErr(b)) return b;
    const pickd = b ? (a.length > 1 ? bk.ev(a[1], ctx) : true) : a.length > 2 ? bk.ev(a[2], ctx) : false;
    return pickd === null ? 0 : pickd;
  });
  const orElse = (test) => (a, ctx, bk) => { if (!a.length || a.length > 2) return VAL; const v = bk.one(bk.ev(a[0], ctx), ctx); if (isBlock(v)) { const o = a[1] ? bk.one(bk.ev(a[1], ctx), ctx) : 0; return DE.CX.lift([v, o], ([x, y]) => (test(x) ? zero(y) : x), ctx); } return test(v) ? (a[1] ? zero(bk.ev(a[1], ctx)) : 0) : v; };
  raw('IFERROR', orElse(isErr)); raw('IFNA', orElse((v) => v === NA));
  raw('IFS', (a, ctx, bk) => { for (let i = 0; i + 1 < a.length; i += 2) { const b = toBool(bk.one(bk.ev(a[i], ctx), ctx)); if (isErr(b)) return b; if (b) return zero(bk.ev(a[i + 1], ctx)); } return NA; });
  raw('SWITCH', (a, ctx, bk) => { const v = bk.one(bk.ev(a[0], ctx), ctx); if (isErr(v)) return v; let i = 1; for (; i + 1 < a.length; i += 2) { const w = bk.one(bk.ev(a[i], ctx), ctx); if (DE.CX.binary('=', v, w) === true) return zero(bk.ev(a[i + 1], ctx)); } return i < a.length ? zero(bk.ev(a[i], ctx)) : NA; });
  raw('CHOOSE', (a, ctx, bk) => { const k = bk.one(bk.ev(a[0], ctx), ctx); if (isBlock(k)) { const l = a.slice(1).map((x) => bk.ev(x, ctx)); const g = grid(k); if (g.length === 1) { const cs = g[0].map((q) => grid(l[q - 1])); return arr(cs[0].map((_, r) => cs.map((c) => (c[r] ? c[r][0] : NA)))); } return DE.CX.lift([k], ([q]) => { const x = l[q - 1]; return isBlock(x) ? x.at(0, 0) : x; }, ctx); } const n = toNum(k); if (isErr(n)) return n; const i = Math.trunc(n); return i < 1 || i >= a.length ? VAL : zero(bk.ev(a[i], ctx)); });
  const nameOf = (n) => (n.t === 'name' ? n.v.toLowerCase().replace(/^_xlpm\./, '') : null);
  const scoped = (ctx) => { const m = new Map(); m.up = ctx.scope || null; const g = m.get.bind(m), h = m.has.bind(m); m.get = (k) => g(k.replace(/^_xlpm\./, '')); m.has = (k) => h(k.replace(/^_xlpm\./, '')); return m; };
  raw('LET', (a, ctx, bk) => { if (a.length < 3 || a.length % 2 === 0) return VAL; const c = { ...ctx, scope: scoped(ctx) }; for (let i = 0; i + 1 < a.length; i += 2) { const k = nameOf(a[i]); if (!k) return VAL; c.scope.set(k, bk.ev(a[i + 1], c)); } const v = bk.ev(a[a.length - 1], c); if (c.lifted) ctx.lifted = true; return v; });
  raw('LAMBDA', (a, ctx) => { const names = a.slice(0, -1).map(nameOf); return names.includes(null) ? VAL : new Lambda(names, a[a.length - 1], ctx); });
  const val1 = (v) => (isBlock(v) ? v.at(0, 0) : v);
  agg('MAP', 2, 10, function (...a) { const l = a.pop(), gs = a.map(grid); return arr(gs[0].map((r, i) => r.map((_, j) => val1(this.bk.apply(l, gs.map((g) => g[i][j])))))); }); agg('BYROW', 2, 2, function (a, l) { return arr(grid(a).map((r) => [val1(this.bk.apply(l, [new Arr([r])]))])); }); agg('BYCOL', 2, 2, function (a, l) { const g = grid(a); return arr([g[0].map((_, j) => val1(this.bk.apply(l, [new Arr(g.map((r) => [r[j]]))])))]); });
  agg('REDUCE', 3, 3, function (s, a, l) { let v = s; for (const x of grid(a).flat()) v = this.bk.apply(l, [v, x]); return v; }); agg('SCAN', 3, 3, function (s, a, l) { let v = s; return arr(grid(a).map((r) => r.map((x) => (v = val1(this.bk.apply(l, [v, x])))))); }); agg('MAKEARRAY', 3, 3, function (r, c, l) { return arr(Array.from({ length: N(r) }, (_, i) => Array.from({ length: N(c) }, (__, j) => val1(this.bk.apply(l, [i + 1, j + 1]))))); });
  raw('ISOMITTED', (a, ctx, bk) => bk.ev(a[0], ctx) === null);

  // ---- questions about a cell ----
  const ask = (names, f) => one(names, 1, 1, f, true);
  ask('ISBLANK', (v) => v == null); ask('ISERROR', isErr); ask('ISERR', (v) => isErr(v) && v !== NA); ask('ISNA', (v) => v === NA); ask('ISNUMBER', (v) => typeof v === 'number'); ask('ISTEXT', (v) => typeof v === 'string'); ask('ISNONTEXT', (v) => typeof v !== 'string'); ask('ISLOGICAL', (v) => typeof v === 'boolean');
  math('ISEVEN', 1, 1, (x) => Math.trunc(x) % 2 === 0); math('ISODD', 1, 1, (x) => Math.trunc(x) % 2 !== 0); def('ISREF', 1, 1, (v) => v instanceof Ref); def('NA', 0, 0, () => NA); ask('N', (v) => (isErr(v) ? v : typeof v === 'number' ? v : v === true ? 1 : 0)); ask('ERROR.TYPE', (v) => { const i = ['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A', '#GETTING_DATA', '#SPILL!'].indexOf(v && v.e); return i < 0 ? NA : i + 1; });
  def('TYPE', 1, 1, function (v) { if (isBlock(v) && v.rows * v.cols > 1) return 64; if (isBlock(v)) v = v.at(0, 0); return v == null || typeof v === 'number' ? 1 : typeof v === 'string' ? 2 : typeof v === 'boolean' ? 4 : 16; });
  def('ISFORMULA', 1, 1, (v) => (v instanceof Ref ? v.s.F.has(v.r1 * MAXC + v.c1) : VAL)); def('FORMULATEXT', 1, 1, (v) => { const f = v instanceof Ref && v.s.F.get(v.r1 * MAXC + v.c1); return f ? '=' + f.text.replace(/_xlfn\.|_xlws\.|_xlpm\./gi, '') : NA; });
  def('SHEET', 0, 1, function (v) { const s = v === undefined ? this.s : v instanceof Ref ? v.s : this.bk.sheet(toText(v)); return s ? this.bk.sheets.indexOf(s) + 1 : NA; }); def('SHEETS', 0, 1, function (v) { return v === undefined ? this.bk.sheets.length : 1; });
  def('CELL', 1, 2, function (k, v) { const t = toText(val1(k)).toLowerCase(), r = v instanceof Ref ? v : new Ref(this.bk, this.s, this.r, this.c, this.r, this.c); if (t === 'row') return r.r1 + 1; if (t === 'col') return r.c1 + 1; if (t === 'address') return '$' + DE.colName(r.c1) + '$' + (r.r1 + 1); if (t === 'contents') return zero(r.at(0, 0)); if (t === 'type') { const x = r.at(0, 0); return x == null ? 'b' : typeof x === 'string' ? 'l' : 'v'; } throw SKIP; });

  // ---- looking things up ----
  def('ROW', 0, 1, function (v) { if (v === undefined) return this.r + 1; if (!(v instanceof Ref)) return VAL; return v.rows === 1 || !this.arr ? v.r1 + 1 : arr(Array.from({ length: Math.min(v.rows, Math.max(v.s.rows, 1)) }, (_, i) => [v.r1 + i + 1])); }); def('COLUMN', 0, 1, function (v) { if (v === undefined) return this.c + 1; if (!(v instanceof Ref)) return VAL; return v.cols === 1 || !this.arr ? v.c1 + 1 : arr([Array.from({ length: v.cols }, (_, i) => v.c1 + i + 1)]); });
  def('ROWS', 1, 1, (v) => (isBlock(v) ? v.rows : isErr(v) ? v : 1)); def('COLUMNS', 1, 1, (v) => (isBlock(v) ? v.cols : isErr(v) ? v : 1)); def('AREAS', 1, 1, (v) => (v instanceof Multi ? v.list.length : 1));
  one('ADDRESS', 2, 5, (r, c, k, a1, s) => { r = toNum(r); c = toNum(c); if (r < 1 || c < 1 || r > MAXR || c > MAXC) return VAL; const m = opt(k, 1), pre = s === undefined || s === null ? '' : DE.quoteSheet(toText(s)) + '!'; if (a1 !== undefined && a1 !== null && toBool(a1) === false) return pre + (m === 1 || m === 2 ? 'R' + r : `R[${r}]`) + (m === 1 || m === 3 ? 'C' + c : `C[${c}]`); return pre + (m === 1 || m === 3 ? '$' : '') + DE.colName(c - 1) + (m === 1 || m === 2 ? '$' : '') + r; });
  const eq = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b || (typeof a === 'number' && typeof b === 'number' && DE.CX.same15(a, b)));
  // Finds a value in a row or column. mode: 0 exact, 1 last one that is not larger, -1 last one that is not smaller, 2 wildcards.
  const place = (v, L, mode, get, n) => {
    if (mode === 0 || mode === 2) {
      if (typeof v === 'string' && (mode === 2 || /[*?~]/.test(v))) { const w = wild(v); for (let i = 0; i < n; i++) { const x = get(i); if (typeof x === 'string' && w.test(x)) return i; } return -1; }
      for (let i = 0; i < n; i++) if (eq(get(i), v)) return i;
      return -1;
    }
    if (mode === 1) {
      // The list is expected to be sorted, so halving is enough. Cells of another kind are skipped.
      let lo = 0, hi = n - 1, best = -1; const kind = typeof v;
      while (lo <= hi) { let m = (lo + hi) >> 1, k = m; while (k <= hi && typeof get(k) !== kind) k++; if (k > hi) { hi = m - 1; continue; } if (compare(get(k), v) <= 0) { best = k; lo = k + 1; } else hi = m - 1; }
      return best;
    }
    let best = -1; for (let i = 0; i < n; i++) { const x = get(i); if (typeof x !== typeof v) continue; const c = compare(x, v); if (c === 0) return i; if (c < 0) break; best = i; } return best;
  };
  const line = (L) => { const t = trim(L), row = L.rows === 1 && L.cols > 1; return { n: row ? t.cols : t.rows, get: row ? (i) => t.at(0, i) : (i) => t.at(i, 0) }; };
  const overFirst = (f) => function (v, ...rest) { const x = this.bk.one(v, this); if (isBlock(x)) return DE.CX.lift([x], ([q]) => (isErr(q) ? q : safe(f).apply(this, [q, ...rest])), this); return isErr(x) ? x : safe(f).apply(this, [x, ...rest]); };
  def('MATCH', 2, 3, overFirst((v, L, m) => { if (isErr(L)) return L; if (!isBlock(L)) L = new Arr([[L]]); if (L.rows > 1 && L.cols > 1) return NA; const k = m === undefined ? 1 : m === null ? 0 : Math.sign(N(m)), l = line(L); if (v === null) v = 0; const i = place(v, L, k, l.get, l.n); return i < 0 ? NA : i + 1; }));
  const vh = (vert) => overFirst(function (v, t, k, near) { if (isErr(t)) return t; if (!isBlock(t)) return NA; const i = Math.trunc(N(k)), g = trim(t), n = vert ? g.rows : g.cols, w = vert ? t.cols : t.rows; if (i < 1) return VAL; if (i > w) return REF; if (v === null) v = 0; const p = place(v, t, near === undefined || (near === null ? false : B(near)) ? 1 : 0, vert ? (q) => g.at(q, 0) : (q) => g.at(0, q), n); return p < 0 ? NA : zero(vert ? t.at(p, i - 1) : t.at(i - 1, p)); });
  def('VLOOKUP', 3, 4, vh(true)); def('HLOOKUP', 3, 4, vh(false));
  def('LOOKUP', 2, 3, overFirst((v, L, R) => { if (!isBlock(L)) return isErr(L) ? L : NA; if (R === undefined && L.rows > 1 && L.cols > 1) { const vert = L.rows >= L.cols, g = trim(L), p = place(v, L, 1, vert ? (q) => g.at(q, 0) : (q) => g.at(0, q), vert ? g.rows : g.cols); return p < 0 ? NA : zero(vert ? L.at(p, L.cols - 1) : L.at(L.rows - 1, p)); } const l = line(L), p = place(v, L, 1, l.get, l.n); if (p < 0) return NA; const r = R === undefined ? L : R; return zero(r.rows === 1 && r.cols > 1 ? r.at(0, p) : r.at(p, 0)); }));
  const xfind = (v, L, m, dir) => { const l = line(L), n = l.n, back = dir === -1, get = back ? (i) => l.get(n - 1 - i) : l.get; let i; if (m === 0 || m === 2) { if (m === 2) i = place(v, L, 2, get, n); else { i = -1; if (v === null) { for (let k = 0; k < n; k++) if (get(k) == null) { i = k; break; } } else for (let k = 0; k < n; k++) if (eq(get(k), v)) { i = k; break; } } } else { i = -1; let best = null; for (let k = 0; k < n; k++) { const x = get(k); if (x == null || typeof x !== typeof v) continue; const c = compare(x, v); if (c === 0) { i = k; break; } if ((m === -1 && c < 0 && (best === null || compare(x, best) > 0)) || (m === 1 && c > 0 && (best === null || compare(x, best) < 0))) { best = x; i = k; } } } return i < 0 ? -1 : back ? n - 1 - i : i; };
  raw('XLOOKUP', (a, ctx, bk) => {
    if (a.length < 3 || a.length > 6) return VAL;
    const v = bk.one(bk.ev(a[0], ctx), ctx), L = bk.ev(a[1], ctx), R = bk.ev(a[2], ctx), m = a[4] ? toNum(val1(bk.ev(a[4], ctx))) : 0, d = a[5] ? toNum(val1(bk.ev(a[5], ctx))) : 1;
    if (!isBlock(L) || !isBlock(R)) return isErr(L) ? L : isErr(R) ? R : VAL;
    const miss = () => (a[3] && a[3].t !== 'none' ? bk.ev(a[3], ctx) : NA), row = L.rows === 1 && L.cols > 1;
    const get = (q) => { if (isErr(q)) return q; const i = xfind(q, L, m, d); if (i < 0) return miss(); if (R instanceof Ref) return row ? new Ref(bk, R.s, R.r1, R.c1 + i, R.r2, R.c1 + i) : new Ref(bk, R.s, R.r1 + i, R.c1, R.r1 + i, R.c2); return row ? arr(R.d.map((r) => [r[i]])) : arr([R.d[i]]); };
    if (isBlock(v) && v.rows * v.cols > 1) { ctx.lifted = true; const g = grid(v); if (g[0].length === 1 && !row && R.cols > 1) return arr(g.map(([q]) => { const x = get(q); return isBlock(x) ? grid(x)[0] : [x]; })); return arr(g.map((r) => r.map((q) => zero(val1(get(q)))))); }
    const x = get(val1(v)); return x instanceof Arr && x.rows * x.cols === 1 ? x.at(0, 0) : x;
  });
  def('XMATCH', 2, 4, overFirst((v, L, m, d) => { if (!isBlock(L)) return VAL; const i = xfind(v, L, m == null ? 0 : N(m), d == null ? 1 : N(d)); return i < 0 ? NA : i + 1; }));
  def('INDEX', 1, 4, safe(function (a, r, c, k) {
    if (isErr(a)) return a;
    if (a instanceof Multi) a = a.list[(k == null ? 1 : N(k)) - 1] || stop(REF);
    if (!isBlock(a)) a = new Arr([[a]]);
    if (this.arr && ((isBlock(r) && r.rows * r.cols > 1) || (isBlock(c) && c.rows * c.cols > 1))) { this.lifted = true; const R = r == null ? [[1]] : grid(r), C = c == null ? null : grid(c); if (R[0].length === 1 && C && C.length === 1) return arr(R.map(([i]) => C[0].map((j) => zero(a.at(i - 1, j - 1))))); return DE.CX.lift([r == null ? 1 : r, c == null ? null : c], ([i, j]) => { if (j == null && a.rows === 1) { j = i; i = 1; } const y = i - 1, x = (j == null ? 1 : j) - 1; return y < a.rows && x < a.cols && y >= 0 && x >= 0 ? zero(a.at(y, x)) : REF; }); }
    if (isBlock(r)) r = this.bk.pick(r, this); if (isBlock(c)) c = this.bk.pick(c, this);
    let i = r == null ? 0 : Math.trunc(N(r)), j = c == null ? null : Math.trunc(N(c));
    if (j === null) { if (a.rows === 1 && a.cols > 1) { j = i; i = 1; } else j = a.cols === 1 ? 1 : 0; }
    if (i < 0 || j < 0) return VAL; if (i > a.rows || j > a.cols) return REF;
    if (a instanceof Ref) return new Ref(a.bk, a.s, i ? a.r1 + i - 1 : a.r1, j ? a.c1 + j - 1 : a.c1, i ? a.r1 + i - 1 : a.r2, j ? a.c1 + j - 1 : a.c2);
    if (i && j) return a.at(i - 1, j - 1);
    return i ? arr([a.d[i - 1]]) : j ? arr(a.d.map((x) => [x[j - 1]])) : a;
  }));
  def('OFFSET', 3, 5, safe((a, r, c, h, w) => { if (!(a instanceof Ref)) return VAL; const y = a.r1 + Math.trunc(N(r)), x = a.c1 + Math.trunc(N(c)); let H = h == null ? a.rows : Math.trunc(N(h)), Wd = w == null ? a.cols : Math.trunc(N(w)); if (!H || !Wd) return REF; const r1 = H < 0 ? y + H + 1 : y, c1 = Wd < 0 ? x + Wd + 1 : x; H = Math.abs(H); Wd = Math.abs(Wd); return r1 < 0 || c1 < 0 || r1 + H > MAXR || c1 + Wd > MAXC ? REF : new Ref(a.bk, a.s, r1, c1, r1 + H - 1, c1 + Wd - 1); }));
  def('INDIRECT', 1, 2, safe(function (t, a1) { let s = T(this.bk.one(t, this)).trim(); if (!s) return REF; if (a1 != null && !B(a1)) { const m = /^(?:(.*)!)?R(\[?-?\d*\]?)C(\[?-?\d*\]?)$/i.exec(s); if (!m) return REF; const g = (x, b) => (x === '' ? b : x[0] === '[' ? b + +x.slice(1, -1) : +x - 1); s = (m[1] ? m[1] + '!' : '') + DE.cellName(g(m[2], this.r), g(m[3], this.c)); } let n; try { n = DE.parseFormula(s); } catch (e) { return REF; } const v = this.bk.ev(n, this); return v instanceof Ref ? v : REF; }));
  // ---- working with blocks ----
  const cmpBy = (o) => (a, b) => (a == null ? (b == null ? 0 : 1) : b == null ? -1 : compare(a, b) * o);
  agg('SORT', 1, 4, (a, k, o, byCol) => { let g = grid(a); const col = byCol != null && B(byCol); if (col) g = g[0].map((_, j) => g.map((r) => r[j])); const ks = k == null ? [1] : flat(k).map(N), os = o == null ? [1] : flat(o).map(N); g = [...g].sort((x, y) => { for (let i = 0; i < ks.length; i++) { const c = cmpBy(os[i] || os[0])(x[ks[i] - 1], y[ks[i] - 1]); if (c) return c; } return 0; }); if (col) g = g[0].map((_, j) => g.map((r) => r[j])); return arr(g); });
  agg('SORTBY', 2, 127, (a, ...by) => { const g = grid(a), ks = []; for (let i = 0; i < by.length; i += 2) ks.push([flat(trim(by[i])), by[i + 1] == null ? 1 : N(by[i + 1])]); const row = ks[0][0].length === g[0].length && g.length !== ks[0][0].length, n = ks[0][0].length, ix = Array.from({ length: n }, (_, i) => i).sort((x, y) => { for (const [k, o] of ks) { const c = cmpBy(o)(k[x], k[y]); if (c) return c; } return x - y; }); return row ? arr(g.map((r) => ix.map((i) => r[i]))) : arr(ix.map((i) => g[i])); });
  agg('UNIQUE', 1, 3, (a, byCol, once) => { let g = grid(a); const col = byCol != null && B(byCol); if (col) g = g[0].map((_, j) => g.map((r) => r[j])); const m = new Map(); g.forEach((r) => { const k = JSON.stringify(r.map((x) => (typeof x === 'string' ? x.toLowerCase() : x == null ? null : x))); if (m.has(k)) m.get(k).n++; else m.set(k, { r, n: 1 }); }); let o = [...m.values()].filter((x) => once == null || !B(once) || x.n === 1).map((x) => x.r); if (!o.length) return E['#CALC!']; if (col) o = o[0].map((_, j) => o.map((r) => r[j])); return arr(o); });
  agg('FILTER', 2, 3, (a, k, none) => { const g = grid(a), t = grid(k), row = t.length === 1 && t[0].length > 1 && g[0].length === t[0].length && g.length !== 1, on = (x) => { if (isErr(x)) stop(x); const b = toBool(x); return b === true; }; const o = row ? g.map((r) => r.filter((_, j) => on(t[0][j]))) : g.filter((_, i) => (t.length === 1 ? on(t[0][i]) : t[i] && on(t[i][0]))); return o.length && o[0].length ? arr(o) : none === undefined ? E['#CALC!'] : none; });
  const span = (k, n) => { k = k == null ? n : Math.trunc(N(k)); return k; };
  agg('TAKE', 2, 3, (a, r, c) => { let g = grid(a); const R = span(r, g.length), C = span(c, g[0].length); g = R >= 0 ? g.slice(0, R) : g.slice(R); return arr(g.map((x) => (C >= 0 ? x.slice(0, C) : x.slice(C)))); }); agg('DROP', 2, 3, (a, r, c) => { let g = grid(a); const R = r == null ? 0 : N(r), C = c == null ? 0 : N(c); g = R >= 0 ? g.slice(R) : g.slice(0, R); return arr(g.map((x) => (C >= 0 ? x.slice(C) : x.slice(0, C)))); });
  agg('CHOOSECOLS', 2, 255, (a, ...k) => { const g = grid(a), ix = k.flatMap(flat).map((q) => { q = N(q); return q < 0 ? g[0].length + q : q - 1; }); if (ix.some((i) => i < 0 || i >= g[0].length)) return VAL; return arr(g.map((r) => ix.map((i) => r[i]))); }); agg('CHOOSEROWS', 2, 255, (a, ...k) => { const g = grid(a), ix = k.flatMap(flat).map((q) => { q = N(q); return q < 0 ? g.length + q : q - 1; }); if (ix.some((i) => i < 0 || i >= g.length)) return VAL; return arr(ix.map((i) => g[i])); });
  agg('VSTACK', 1, 255, (...a) => { const gs = a.map(grid), w = Math.max(...gs.map((g) => g[0].length)); return arr(gs.flatMap((g) => g.map((r) => [...r, ...new Array(w - r.length).fill(NA)]))); }); agg('HSTACK', 1, 255, (...a) => { const gs = a.map(grid), h = Math.max(...gs.map((g) => g.length)); return arr(Array.from({ length: h }, (_, i) => gs.flatMap((g) => g[i] || new Array(g[0].length).fill(NA)))); });
  const toLine = (a, ig, byCol) => { let g = grid(a); if (byCol != null && B(byCol)) g = g[0].map((_, j) => g.map((r) => r[j])); const k = ig == null ? 0 : N(ig); return g.flat().filter((x) => !((k & 1 && x == null) || (k & 2 && isErr(x)))).map((x) => (x == null ? 0 : x)); };
  agg('TOCOL', 1, 3, (a, i, b) => arr(toLine(a, i, b).map((x) => [x]))); agg('TOROW', 1, 3, (a, i, b) => arr([toLine(a, i, b)])); const wrapBy = (cols) => (v, n, pad) => { const l = grid(v).flat(), k = Math.floor(N(n)), o = []; for (let i = 0; i < l.length; i += k) { const r = l.slice(i, i + k); while (r.length < k) r.push(pad === undefined ? NA : pad); o.push(r); } return arr(cols ? o[0].map((_, j) => o.map((r) => r[j])) : o); }; agg('WRAPROWS', 2, 3, wrapBy(false)); agg('WRAPCOLS', 2, 3, wrapBy(true));
  agg('EXPAND', 2, 4, (a, r, c, pad) => { const g = grid(a), R = r == null ? g.length : N(r), C = c == null ? g[0].length : N(c); return arr(Array.from({ length: R }, (_, i) => Array.from({ length: C }, (__, j) => (g[i] && j < g[i].length ? g[i][j] : pad === undefined ? NA : pad)))); });
  // Totals that can leave out hidden rows and other totals.
  const SUB = { 1: 'AVERAGE', 2: 'COUNT', 3: 'COUNTA', 4: 'MAX', 5: 'MIN', 6: 'PRODUCT', 7: 'STDEV.S', 8: 'STDEV.P', 9: 'SUM', 10: 'VAR.S', 11: 'VAR.P', 12: 'MEDIAN', 13: 'MODE.SNGL', 14: 'LARGE', 15: 'SMALL', 16: 'PERCENTILE.INC', 17: 'QUARTILE.INC', 18: 'PERCENTILE.EXC', 19: 'QUARTILE.EXC' };
  const visible = (refs, noHidden, noErr, noSub) => { const out = []; const go = (v) => { if (v instanceof Multi) { v.list.forEach(go); return; } if (!(v instanceof Ref)) { flat(v).forEach((x) => { if (!(noErr && isErr(x))) out.push(x); }); return; } const t = v.trim(); for (let r = 0; r < t.rows; r++) { const h = t.s.hiddenRow(t.r1 + r); if (h && (noHidden || h === 2)) continue; for (let c = 0; c < t.cols; c++) { const f = t.s.F.get((t.r1 + r) * MAXC + t.c1 + c); if (noSub && f && /^(\w*\.)?(SUBTOTAL|AGGREGATE)\(/i.test(f.text)) continue; const x = t.at(r, c); if (noErr && isErr(x)) continue; if (x != null) out.push(x); } } }; refs.forEach(go); return new Arr(out.length ? [out] : [[null]]); };
  agg('SUBTOTAL', 2, 255, function (k, ...a) { const n = Math.trunc(N(k)), name = SUB[n % 100]; if (!name || n % 100 > 11) return VAL; return FN[name].f.call(this, visible(a, n > 100, false, true)); });
  agg('AGGREGATE', 3, 255, function (k, o, ...a) { const n = Math.trunc(N(k)), op = o == null ? 0 : N(o), name = SUB[n]; if (!name) return VAL; const noErr = [2, 3, 6, 7].includes(op), hid = [1, 3, 5, 7].includes(op), sub = op < 4; if (n >= 14) return FN[name].f.call(this, visible([a[0]], hid, noErr, sub), a[1]); return FN[name].f.call(this, visible(a, hid, noErr, sub)); });
  // ---- small databases ----
  const db = (name, count) => agg('D' + name, 3, 3, function (d, field, crit) { const g = grid(d), h = g[0].map((x) => toText(x).toLowerCase()), k = grid(crit), kh = k[0].map((x) => h.indexOf(toText(x).toLowerCase())); let col = -1; const f = val1(field); if (f != null && f !== 0) { col = typeof f === 'number' ? f - 1 : h.indexOf(toText(f).toLowerCase()); if (col < 0 || col >= h.length) return VAL; } const ok = (r) => k.slice(1).some((q) => q.every((x, j) => x == null || kh[j] < 0 || criterion(typeof x === 'string' && !/^[<>=]/.test(x) ? x + '*' : x)(r[kh[j]]))); const l = g.slice(1).filter(ok).map((r) => (col < 0 ? 1 : r[col])).filter((x) => x != null); if (name === 'GET') return l.length === 1 ? l[0] : l.length ? NUM : VAL; return FN[count || name].f.call(this, new Arr([l.length ? l : [null]])); });
  ['SUM', 'COUNT', 'COUNTA', 'AVERAGE', 'MAX', 'MIN', 'PRODUCT', 'STDEV', 'STDEVP', 'VAR', 'VARP', 'GET'].forEach((n) => db(n));

  // ---- dates and times ----
  const D = (n) => DE.fromSerial(n), serial = (y, m, d) => DE.toSerial(y, m, d);
  const dnum = (v) => { const n = toNum(v); return isErr(n) ? n : n < 0 ? NUM : n; };
  const part = (names, f) => one(names, 1, 1, (v) => { const n = dnum(v); return isErr(n) ? n : f(D(n)); });
  part('YEAR', (d) => d.y); part('MONTH', (d) => d.m); part('DAY', (d) => d.d); part('HOUR', (d) => Math.floor((d.sec + 0.0005) / 3600) % 24); part('MINUTE', (d) => Math.floor((d.sec + 0.0005) / 60) % 60); part('SECOND', (d) => Math.round(d.sec) % 60);
  math('DATE', 3, 3, (y, m, d) => { y = Math.trunc(y); if (y < 0) return NUM; if (y < 1900) y += 1900; const n = serial(y, Math.trunc(m), 1) + Math.trunc(d) - 1; return n < 0 || y > 9999 ? NUM : n; }); math('TIME', 3, 3, (h, m, s) => { const t = (Math.trunc(h) * 3600 + Math.trunc(m) * 60 + Math.trunc(s)) / 86400; return t < 0 ? NUM : t % 1; });
  const now = () => { const d = new Date(); return serial(d.getFullYear(), d.getMonth() + 1, d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; };
  def('NOW', 0, 0, now); def('TODAY', 0, 0, () => Math.floor(now())); one('DATEVALUE', 1, 1, (t) => { const n = DE.parseDate(toText(t).trim()); return n == null || n < 1 ? VAL : Math.floor(n); }); one('TIMEVALUE', 1, 1, (t) => { const n = DE.parseDate(toText(t).trim()); return n == null ? VAL : n % 1; });
  const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(), addM = (n, k) => { const d = D(n), t = d.y * 12 + d.m - 1 + k, y = Math.floor(t / 12), m = (t % 12) + 1; return [y, m, Math.min(d.d, dim(y, m))]; };
  math('EDATE', 2, 2, (n, k) => { const r = serial(...addM(Math.floor(n), Math.trunc(k))); return r < 0 ? NUM : r; }); math('EOMONTH', 2, 2, (n, k) => { const [y, m] = addM(Math.floor(n), Math.trunc(k)); return serial(y, m, dim(y, m)); }); math('DAYS', 2, 2, (a, b) => Math.floor(a) - Math.floor(b));
  math('WEEKDAY', 1, 2, (n, k = 1) => { const w = D(n).wd; if (k === 1) return w + 1; if (k === 2) return ((w + 6) % 7) + 1; if (k === 3) return (w + 6) % 7; if (k >= 11 && k <= 17) return ((w - (k - 10) + 7) % 7) + 1; return NUM; });
  const isoWeek = (n) => { n = Math.floor(n); const w = (D(n).wd + 6) % 7, th = n - w + 3, y = D(th).y; return Math.floor((th - serial(y, 1, 1)) / 7) + 1; };
  math('ISOWEEKNUM', 1, 1, isoWeek); math('WEEKNUM', 1, 2, (n, k = 1) => { if (k === 21) return isoWeek(n); const st = k === 1 || k === 17 ? 0 : k === 2 || k === 11 ? 1 : k - 10; const a = serial(D(n).y, 1, 1), f = (D(a).wd - st + 7) % 7; return Math.floor((Math.floor(n) - a + f) / 7) + 1; });
  const d360 = (a, b, eu) => { let x = D(a), y = D(b), d1 = x.d, d2 = y.d; if (eu) { d1 = Math.min(d1, 30); d2 = Math.min(d2, 30); } else { if (d1 === dim(x.y, x.m) && x.m === 2) { if (d2 === dim(y.y, y.m) && y.m === 2) d2 = 30; d1 = 30; } if (d2 === 31 && d1 >= 30) d2 = 30; if (d1 === 31) d1 = 30; } return (y.y - x.y) * 360 + (y.m - x.m) * 30 + d2 - d1; };
  one('DAYS360', 2, 3, (a, b, m) => { a = toNum(a); b = toNum(b); return isErr(a) ? a : isErr(b) ? b : d360(a, b, m !== undefined && toBool(m) === true); });
  math('YEARFRAC', 2, 3, (a, b, k = 0) => { a = Math.floor(a); b = Math.floor(b); if (a > b) [a, b] = [b, a]; if (k === 0) return d360(a, b) / 360; if (k === 2) return (b - a) / 360; if (k === 3) return (b - a) / 365; if (k === 4) return d360(a, b, true) / 360; const x = D(a), y = D(b), leap = (q) => dim(q, 2) === 29; if (y.y === x.y || (y.y === x.y + 1 && (y.m < x.m || (y.m === x.m && y.d <= x.d)))) { const l = y.y === x.y ? leap(x.y) : (leap(x.y) && x.m <= 2) || (leap(y.y) && (y.m > 2 || (y.m === 2 && y.d === 29))); return (b - a) / (l ? 366 : 365); } let t = 0; for (let q = x.y; q <= y.y; q++) t += leap(q) ? 366 : 365; return (b - a) / (t / (y.y - x.y + 1)); });
  one('DATEDIF', 3, 3, (a, b, u) => { a = Math.floor(toNum(a)); b = Math.floor(toNum(b)); if (a > b) return NUM; const x = D(a), y = D(b), k = toText(u).toLowerCase(), mo = (y.y - x.y) * 12 + y.m - x.m - (y.d < x.d ? 1 : 0); switch (k) { case 'd': return b - a; case 'm': return mo; case 'y': return Math.floor(mo / 12); case 'ym': return mo % 12; case 'md': return y.d >= x.d ? y.d - x.d : b - serial(...addM(b, -1).slice(0, 2), Math.min(x.d, dim(addM(b, -1)[0], addM(b, -1)[1]))); case 'yd': { let s = serial(y.y, x.m, x.d); if (s > b) s = serial(y.y - 1, x.m, x.d); return b - s; } default: return NUM; } });
  const off = (w) => { if (w == null) return [6, 0]; w = val1(w); if (typeof w === 'string') { if (!/^[01]{7}$/.test(w) || w === '1111111') stop(VAL); return [...w].map((c, i) => (c === '1' ? (i + 1) % 7 : -1)).filter((i) => i >= 0); } const n = N(w); if (n >= 1 && n <= 7) return [(n + 5) % 7, (n + 6) % 7]; if (n >= 11 && n <= 17) return [n - 11]; return stop(NUM); };
  const holi = (h) => new Set(h == null ? [] : nums([h]).map(Math.floor)), netdays = (a, b, w, h) => { a = Math.floor(N(a)); b = Math.floor(N(b)); const O = off(w), H = holi(h), s = a > b ? -1 : 1; let n = 0; for (let d = Math.min(a, b); d <= Math.max(a, b); d++) if (!O.includes(D(d).wd) && !H.has(d)) n++; return n * s; }, workday = (a, k, w, h) => { let d = Math.floor(N(a)), n = Math.trunc(N(k)); const O = off(w), H = holi(h), s = Math.sign(n); while (n) { d += s; if (d < 0) return NUM; if (!O.includes(D(d).wd) && !H.has(d)) n -= s; } return d; };
  agg('NETWORKDAYS', 2, 3, (a, b, h) => netdays(a, b, null, h)); agg('NETWORKDAYS.INTL', 2, 4, netdays); agg('WORKDAY', 2, 3, (a, k, h) => workday(a, k, null, h)); agg('WORKDAY.INTL', 2, 4, workday);

  // ---- money ----
  const pow1 = (r, n) => Math.pow(1 + r, n), fvOf = (r, n, p, v, t) => (r === 0 ? -(v + p * n) : -(v * pow1(r, n) + (p * (1 + r * t) * (pow1(r, n) - 1)) / r)), pmtOf = (r, n, v, f, t) => (r === 0 ? -(v + f) / n : (-(f + v * pow1(r, n)) * r) / ((1 + r * t) * (pow1(r, n) - 1)));
  math('FV', 3, 5, (r, n, p, v = 0, t = 0) => fvOf(r, n, p, v, t ? 1 : 0)); math('PMT', 3, 5, (r, n, v, f = 0, t = 0) => (n === 0 ? NUM : pmtOf(r, n, v, f, t ? 1 : 0))); math('PV', 3, 5, (r, n, p, f = 0, t = 0) => (r === 0 ? -(f + p * n) : -(f + (p * (1 + r * (t ? 1 : 0)) * (pow1(r, n) - 1)) / r) / pow1(r, n)));
  math('NPER', 3, 5, (r, p, v, f = 0, t = 0) => { if (r === 0) return p === 0 ? NUM : -(v + f) / p; const k = (p * (1 + r * (t ? 1 : 0))) / r; return Math.log((k - f) / (v + k)) / Math.log(1 + r); });
  const ipmt = (r, k, n, v, f, t) => { const p = pmtOf(r, n, v, f, t); if (t && k === 1) return 0; const i = fvOf(r, k - 1, p, v, t) * r; return t ? i / (1 + r) : i; }; math('IPMT', 4, 6, (r, k, n, v, f = 0, t = 0) => (k < 1 || k > n ? NUM : ipmt(r, k, n, v, f, t ? 1 : 0))); math('PPMT', 4, 6, (r, k, n, v, f = 0, t = 0) => (k < 1 || k > n ? NUM : pmtOf(r, n, v, f, t ? 1 : 0) - ipmt(r, k, n, v, f, t ? 1 : 0))); math('CUMIPMT', 6, 6, (r, n, v, a, b, t) => sum(range(a, b).map((k) => ipmt(r, k, n, v, 0, t)))); math('CUMPRINC', 6, 6, (r, n, v, a, b, t) => sum(range(a, b).map((k) => pmtOf(r, n, v, 0, t) - ipmt(r, k, n, v, 0, t))));
  // Finds where a function crosses zero, first by slopes, then by halving.
  const root = (f, x) => { for (let i = 0; i < 100; i++) { const y = f(x), h = 1e-6 * Math.max(1, Math.abs(x)), g = (f(x + h) - f(x - h)) / (2 * h); if (!isFinite(y) || !g) break; const n = x - y / g; if (Math.abs(n - x) < 1e-13 * Math.max(1, Math.abs(x))) return n; x = n <= -1 ? (x - 0.999999) / 2 : n; } let lo = -0.999999, hi = 10; if (f(lo) * f(hi) > 0) return NUM; for (let i = 0; i < 300; i++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; } return (lo + hi) / 2; };
  math('RATE', 3, 6, (n, p, v, f = 0, t = 0, g = 0.1) => root((r) => (Math.abs(r) < 1e-12 ? v + p * n + f : -fvOf(r, n, p, v, t ? 1 : 0) + f), g));
  const npv = (r, l) => sum(l.map((c, i) => c / pow1(r, i + 1))); agg('NPV', 2, 255, (r, ...a) => npv(N(r), nums(a))); agg('IRR', 1, 2, (a, g) => { const l = nums([a]); if (!l.some((x) => x > 0) || !l.some((x) => x < 0)) return NUM; return root((r) => npv(r, l) * (1 + r), g == null ? 0.1 : N(g)); }); agg('MIRR', 3, 3, (a, f, r) => { const l = nums([a]), n = l.length, R = N(r), F = N(f); return Math.pow((-npv(R, l.map((x) => Math.max(x, 0))) * pow1(R, n)) / (npv(F, l.map((x) => Math.min(x, 0))) * (1 + F)), 1 / (n - 1)) - 1; });
  const xnpv = (r, v, d) => sum(v.map((x, i) => x / Math.pow(1 + r, (d[i] - d[0]) / 365))); agg('XNPV', 3, 3, (r, v, d) => xnpv(N(r), nums([v]), nums([d]))); agg('XIRR', 2, 3, (v, d, g) => { const a = nums([v]), b = nums([d]); return root((r) => xnpv(r, a, b), g == null ? 0.1 : N(g)); });
  math('SLN', 3, 3, (c, s, n) => (n === 0 ? DIV : (c - s) / n)); math('SYD', 4, 4, (c, s, n, k) => ((c - s) * (n - k + 1) * 2) / (n * (n + 1))); math('DDB', 4, 5, (c, s, n, k, f = 2) => { let b = c, d = 0; for (let i = 1; i <= Math.ceil(k); i++) { d = Math.min(b * Math.min(1, f / n), Math.max(0, b - s)); b -= d; } return d; }); math('DB', 4, 5, (c, s, n, k, m = 12) => { const r = Math.round((1 - Math.pow(s / c, 1 / n)) * 1000) / 1000; let t = 0, d = 0; for (let i = 1; i <= k; i++) { d = i === 1 ? (c * r * m) / 12 : i === n + 1 ? ((c - t) * r * (12 - m)) / 12 : (c - t) * r; t += d; } return d; });
  math('EFFECT', 2, 2, (r, n) => (r <= 0 || n < 1 ? NUM : pow1(r / Math.floor(n), Math.floor(n)) - 1)); math('NOMINAL', 2, 2, (r, n) => (r <= 0 || n < 1 ? NUM : (Math.pow(1 + r, 1 / Math.floor(n)) - 1) * Math.floor(n))); math('RRI', 3, 3, (n, a, b) => Math.pow(b / a, 1 / n) - 1); math('PDURATION', 3, 3, (r, a, b) => (Math.log(b) - Math.log(a)) / Math.log(1 + r)); agg('FVSCHEDULE', 2, 2, (p, s) => nums([s]).reduce((x, r) => x * (1 + r), N(p))); math('ISPMT', 4, 4, (r, k, n, v) => (-v * r * (n - k)) / n);
  math('DOLLARDE', 2, 2, (x, f) => { const i = Math.trunc(x); f = Math.floor(f); return i + ((x - i) * Math.pow(10, Math.ceil(Math.log10(f)))) / f; }); math('DOLLARFR', 2, 2, (x, f) => { const i = Math.trunc(x); f = Math.floor(f); return i + ((x - i) * f) / Math.pow(10, Math.ceil(Math.log10(f))); });

  // ---- number bases, bits and units ----
  const LIM = { BIN: [2, 10, 512], OCT: [8, 10, 536870912], HEX: [16, 10, 549755813888] };
  const from = (t, k) => { const s = toText(t).trim().toUpperCase(), [b, n, h] = LIM[k]; if (s === '') return 0; if (s.length > n || !(b === 2 ? /^[01]+$/ : b === 8 ? /^[0-7]+$/ : /^[0-9A-F]+$/).test(s)) return NUM; const v = parseInt(s, b); return v >= h ? v - 2 * h : v; }, to = (v, k, p) => { const [b, , h] = LIM[k]; v = Math.trunc(v); if (v < -h || v >= h) return NUM; const s = (v < 0 ? v + 2 * h : v).toString(b).toUpperCase(); if (p === undefined || v < 0) return s; p = Math.trunc(toNum(p)); return p < s.length ? NUM : s.padStart(p, '0'); };
  for (const a of Object.keys(LIM)) { one(a + '2DEC', 1, 1, (t) => from(t, a)); one('DEC2' + a, 1, 2, (n, p) => { n = toNum(n); return isErr(n) ? n : to(n, a, p); }); for (const b of Object.keys(LIM)) if (a !== b) one(a + '2' + b, 1, 2, (t, p) => { const v = from(t, a); return isErr(v) ? v : to(v, b, p); }); }
  const bits = (f) => (a, b) => (a < 0 || b < 0 ? NUM : Number(f(BigInt(Math.floor(a)), BigInt(Math.floor(b))))); math('BITAND', 2, 2, bits((a, b) => a & b)); math('BITOR', 2, 2, bits((a, b) => a | b)); math('BITXOR', 2, 2, bits((a, b) => a ^ b)); math('BITLSHIFT', 2, 2, (a, n) => Math.floor(a * Math.pow(2, n))); math('BITRSHIFT', 2, 2, (a, n) => Math.floor(a / Math.pow(2, n))); math('DELTA', 1, 2, (a, b = 0) => (a === b ? 1 : 0)); math('GESTEP', 1, 2, (a, b = 0) => (a >= b ? 1 : 0));
  const UNIT = { g: ['m', 1, 1], lbm: ['m', 453.59237], ozm: ['m', 28.349523125], u: ['m', 1.66053906660e-24], stone: ['m', 6350.29318], ton: ['m', 907184.74], grain: ['m', 0.06479891], m: ['l', 1, 1], mi: ['l', 1609.344], Nmi: ['l', 1852], in: ['l', 0.0254], ft: ['l', 0.3048], yd: ['l', 0.9144], ang: ['l', 1e-10, 1], ly: ['l', 9460730472580800], pc: ['l', 3.0856775814913673e16], sec: ['t', 1, 1], s: ['t', 1, 1], mn: ['t', 60], min: ['t', 60], hr: ['t', 3600], day: ['t', 86400], d: ['t', 86400], yr: ['t', 31557600], Pa: ['p', 1, 1], p: ['p', 1, 1], atm: ['p', 101325, 1], at: ['p', 101325, 1], mmHg: ['p', 133.322, 1], psi: ['p', 6894.757293168361], Torr: ['p', 133.32236842105263], N: ['f', 1, 1], dyn: ['f', 1e-5, 1], lbf: ['f', 4.4482216152605], J: ['e', 1, 1], e: ['e', 1e-7, 1], c: ['e', 4.184, 1], cal: ['e', 4.1868, 1], eV: ['e', 1.602176634e-19, 1], ev: ['e', 1.602176634e-19, 1], HPh: ['e', 2684519.5376961732], Wh: ['e', 3600, 1], wh: ['e', 3600, 1], BTU: ['e', 1055.05585262], W: ['w', 1, 1], w: ['w', 1, 1], HP: ['w', 745.6998715822702], T: ['b', 1, 1], ga: ['b', 1e-4, 1], l: ['v', 1e-3, 1], L: ['v', 1e-3, 1], lt: ['v', 1e-3, 1], tsp: ['v', 4.92892159375e-6], tbs: ['v', 1.478676478125e-5], oz: ['v', 2.95735295625e-5], cup: ['v', 2.365882365e-4], pt: ['v', 4.73176473e-4], qt: ['v', 9.46352946e-4], gal: ['v', 3.785411784e-3], m3: ['v', 1], ft3: ['v', 0.028316846592], in3: ['v', 1.6387064e-5], m2: ['a', 1], ft2: ['a', 0.09290304], in2: ['a', 6.4516e-4], ha: ['a', 10000], us_acre: ['a', 4046.872609874252], uk_acre: ['a', 4046.8564224], mi2: ['a', 2589988.110336], 'm/s': ['s', 1, 1], mph: ['s', 0.44704], kn: ['s', 0.514444444444444], bit: ['i', 1, 1], byte: ['i', 8, 1] };
  const PRE = { Y: 1e24, Z: 1e21, E: 1e18, P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, h: 1e2, da: 10, e: 10, d: 0.1, c: 0.01, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18, z: 1e-21, y: 1e-24, ki: 1024, Mi: 1048576, Gi: 1073741824, Ti: 1099511627776 };
  const unit = (u) => { if (UNIT[u]) return UNIT[u]; for (const l of [2, 1]) { const p = PRE[u.slice(0, l)], b = UNIT[u.slice(l)]; if (p && b && b[2]) return [b[0], b[1] * p]; } return null; }, TEMP = { C: [(x) => x + 273.15, (k) => k - 273.15], cel: [(x) => x + 273.15, (k) => k - 273.15], F: [(x) => ((x + 459.67) * 5) / 9, (k) => (k * 9) / 5 - 459.67], fah: [(x) => ((x + 459.67) * 5) / 9, (k) => (k * 9) / 5 - 459.67], K: [(x) => x, (k) => k], kel: [(x) => x, (k) => k] };
  one('CONVERT', 3, 3, (x, a, b) => { x = toNum(x); if (isErr(x)) return x; a = toText(a); b = toText(b); if (TEMP[a] && TEMP[b]) return a === b ? x : +TEMP[b][1](TEMP[a][0](x)).toPrecision(14); const p = unit(a), q = unit(b); return !p || !q || p[0] !== q[0] ? NA : (x * p[1]) / q[1]; });

  // These always work on whole blocks, even inside ordinary formulas.
  'SUMPRODUCT MMULT MDETERM MINVERSE TRANSPOSE LOOKUP FREQUENCY SUMX2MY2 SUMX2PY2 SUMXMY2 CORREL PEARSON RSQ SLOPE INTERCEPT STEYX COVAR FORECAST LINEST LOGEST TREND GROWTH TTEST PROB SERIESSUM MODE IRR MIRR XNPV XIRR FILTER SORT SORTBY UNIQUE TAKE DROP CHOOSECOLS CHOOSEROWS VSTACK HSTACK TOCOL TOROW WRAPROWS WRAPCOLS EXPAND MAP BYROW BYCOL REDUCE SCAN TEXTJOIN CONCAT T.TEST XMATCH'.split(' ').forEach((n) => { if (FN[n]) FN[n].wide = true; });

  // Functions that files should carry with a prefix, so that older programs know they are newer ones.
  const NEW = 'ACOT ACOTH AGGREGATE ARABIC BASE BETA.DIST BETA.INV BINOM.DIST BINOM.DIST.RANGE BINOM.INV BITAND BITLSHIFT BITOR BITRSHIFT BITXOR BYCOL BYROW CEILING.MATH CHISQ.DIST CHISQ.DIST.RT CHISQ.INV CHISQ.INV.RT CHISQ.TEST CHOOSECOLS CHOOSEROWS COMBINA CONCAT CONFIDENCE.NORM CONFIDENCE.T COT COTH COVARIANCE.P COVARIANCE.S CSC CSCH DAYS DECIMAL DROP ENCODEURL ERF.PRECISE ERFC.PRECISE EXPAND EXPON.DIST F.DIST F.DIST.RT F.INV F.INV.RT F.TEST FLOOR.MATH FORECAST.LINEAR FORMULATEXT GAMMA GAMMA.DIST GAMMA.INV GAMMALN.PRECISE GAUSS HSTACK HYPGEOM.DIST IFNA IFS ISFORMULA ISOMITTED ISOWEEKNUM LAMBDA LET LOGNORM.DIST LOGNORM.INV MAKEARRAY MAP MAXIFS MINIFS MODE.MULT MODE.SNGL MUNIT NEGBINOM.DIST NORM.DIST NORM.INV NORM.S.DIST NORM.S.INV NUMBERVALUE PDURATION PERCENTILE.EXC PERCENTILE.INC PERCENTRANK.EXC PERCENTRANK.INC PERMUTATIONA PHI POISSON.DIST QUARTILE.EXC QUARTILE.INC RANDARRAY RANK.AVG RANK.EQ REDUCE RRI SCAN SEC SECH SEQUENCE SHEET SHEETS SKEW.P SORTBY STDEV.P STDEV.S SWITCH T.DIST T.DIST.2T T.DIST.RT T.INV T.INV.2T T.TEST TAKE TEXTAFTER TEXTBEFORE TEXTJOIN TEXTSPLIT TOCOL TOROW UNICHAR UNICODE UNIQUE VAR.P VAR.S VSTACK WEIBULL.DIST WRAPCOLS WRAPROWS XLOOKUP XMATCH XOR Z.TEST';
  const prefix = new Map(NEW.split(' ').map((n) => [n, '_xlfn.' + n])); prefix.set('SORT', '_xlfn._xlws.SORT'); prefix.set('FILTER', '_xlfn._xlws.FILTER');
  DE.toFile = (text) => { let names = null; const m = DE.formulaTokens(text); if (m.some((t) => t.t === 'fn' && /^(LET|LAMBDA)$/i.test(t.v))) { names = new Set(); m.forEach((t, i) => { if (t.t === 'name' || t.t === 'cell') { let j = i - 1; while (m[j] && m[j].t === 'ws') j--; let k = i + 1; while (m[k] && m[k].t === 'ws') k++; if (t.t === 'name' && m[j] && /^[(,]$/.test(m[j].v) && m[k] && m[k].v === ',') names.add(t.v.toLowerCase()); } }); } return m.map((t) => (t.t === 'fn' ? prefix.get(t.v.toUpperCase()) || (names && names.has(t.v.toLowerCase()) ? '_xlpm.' + t.v : t.v) : t.t === 'name' && names && names.has(t.v.toLowerCase()) ? '_xlpm.' + t.v : t.v)).join(''); };
  DE.toShow = (text) => (text.includes('_xl') ? DE.formulaTokens(text).map((t) => (t.t === 'fn' || t.t === 'name' ? t.v.replace(/^(_xlfn\.|_xlws\.|_xlpm\.)+/i, '') : t.v)).join('') : text);

  // Short help lines shown while typing a formula.
  const HELP = { SUM: 'number1, number2, ...|Adds numbers', AVERAGE: 'number1, number2, ...|The mean', IF: 'test, if yes, if no|Chooses between two results', COUNT: 'value1, ...|Counts the numbers', COUNTA: 'value1, ...|Counts cells that are not empty', COUNTIF: 'range, condition|Counts cells that match', COUNTIFS: 'range1, condition1, ...|Counts rows that match every condition', SUMIF: 'range, condition, [add these]|Adds cells that match', SUMIFS: 'add these, range1, condition1, ...|Adds rows that match every condition', AVERAGEIF: 'range, condition, [average these]|Mean of cells that match', VLOOKUP: 'find, table, column number, [near match]|Looks down the first column', XLOOKUP: 'find, look here, return from, [if missing], [match], [order]|Finds a value and returns the one beside it', INDEX: 'range, row, [column]|The value at a position', MATCH: 'find, look here, [kind]|The position of a value', MAX: 'number1, ...|The largest', MIN: 'number1, ...|The smallest', MEDIAN: 'number1, ...|The middle value', ROUND: 'number, digits|Rounds a number', IFERROR: 'value, if error|Replaces errors', TEXT: 'value, format|Turns a number into text', CONCAT: 'text1, ...|Joins text', TEXTJOIN: 'between, skip empty, text1, ...|Joins text with something in between', LEFT: 'text, [count]|First characters', RIGHT: 'text, [count]|Last characters', MID: 'text, start, count|Characters from the middle', LEN: 'text|Number of characters', TRIM: 'text|Removes extra spaces', UNIQUE: 'range, [by column], [only once]|Each different value once', FILTER: 'range, keep where, [if none]|Rows that match', SORT: 'range, [column], [1 or -1]|Sorted copy', SORTBY: 'range, by, [1 or -1], ...|Sorted by another range', 'STDEV.S': 'number1, ...|Standard deviation of a sample', 'STDEV.P': 'number1, ...|Standard deviation of everything', 'T.TEST': 'group 1, group 2, tails, kind|p-value of a t-test (kind: 1 paired, 2 equal spread, 3 unequal)', CORREL: 'range1, range2|Correlation', SLOPE: 'known y, known x|Slope of the fitted line', INTERCEPT: 'known y, known x|Where the fitted line crosses zero', LINEST: 'known y, known x, [intercept], [details]|Fits a straight line', TODAY: '|Today', NOW: '|Date and time now', DATE: 'year, month, day|Makes a date', LET: 'name, value, ..., result|Names parts of a formula', LAMBDA: 'name, ..., formula|Makes your own function', SEQUENCE: 'rows, [columns], [start], [step]|A list of numbers', SUMPRODUCT: 'range1, range2, ...|Multiplies pairs and adds them', AND: 'test1, ...|True if all are true', OR: 'test1, ...|True if any is true', 'PERCENTILE.INC': 'range, share|Value below which a share of the data lies', PMT: 'rate, payments, amount|Loan payment', LOG10: 'number|Logarithm base 10', LOG: 'number, [base]|Logarithm', EXP: 'number|e to a power', SQRT: 'number|Square root', POWER: 'number, power|Raises to a power', ABS: 'number|Without the minus sign', RANK: 'number, range, [order]|Position in the list', LARGE: 'range, k|k-th largest', SMALL: 'range, k|k-th smallest', INDIRECT: 'text|Turns text into a reference', OFFSET: 'start, rows, columns, [height], [width]|A shifted range', SUBSTITUTE: 'text, old, new, [which]|Swaps text', TEXTSPLIT: 'text, between columns, [between rows]|Splits text into cells' };
  DE.fnHelp = (n) => { const h = HELP[n]; return h ? { args: h.split('|')[0], what: h.split('|')[1] } : null; };
})();
