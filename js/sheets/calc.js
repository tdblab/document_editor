// The formula engine: reads formulas, works them out, and keeps track of what depends on what.
// Written from scratch for this app.
(function () {
  const DE = window.DE;
  const MAXR = 1048576, MAXC = 16384;
  const E = {};
  for (const e of ['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A', '#SPILL!', '#CALC!', '#CIRC!', '#GETTING_DATA', '#BUSY!']) E[e] = Object.freeze({ e });
  const NA = E['#N/A'], VAL = E['#VALUE!'], DIV = E['#DIV/0!'], NUM = E['#NUM!'], REF = E['#REF!'], NAME = E['#NAME?'];
  const isErr = (v) => v !== null && typeof v === 'object' && v.e !== undefined;
  const err = (t) => E[t] || (E[t] = Object.freeze({ e: t }));

  // ---- cell names ----
  const colName = (c) => { let s = ''; for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
  const colNum = (s) => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const cellName = (r, c) => colName(c) + (r + 1);
  const parseCell = (s) => { const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(s); if (!m) return null; const r = +m[2] - 1, c = colNum(m[1]); return r >= 0 && r < MAXR && c < MAXC ? { r, c } : null; };
  const parseRange = (s) => {
    s = s.replace(/\$/g, '');
    let m = /^([A-Za-z]{1,3}):([A-Za-z]{1,3})$/.exec(s);
    if (m) return { r1: 0, c1: colNum(m[1]), r2: MAXR - 1, c2: colNum(m[2]) };
    m = /^(\d+):(\d+)$/.exec(s);
    if (m) return { r1: +m[1] - 1, c1: 0, r2: +m[2] - 1, c2: MAXC - 1 };
    const [a, b] = s.split(':'), p = parseCell(a), q = b ? parseCell(b) : p;
    return p && q ? { r1: Math.min(p.r, q.r), c1: Math.min(p.c, q.c), r2: Math.max(p.r, q.r), c2: Math.max(p.c, q.c) } : null;
  };
  const rangeName = (g) => {
    if (g.r1 === 0 && g.r2 === MAXR - 1) return colName(g.c1) + ':' + colName(g.c2);
    if (g.c1 === 0 && g.c2 === MAXC - 1) return g.r1 + 1 + ':' + (g.r2 + 1);
    return cellName(g.r1, g.c1) + (g.r1 === g.r2 && g.c1 === g.c2 ? '' : ':' + cellName(g.r2, g.c2));
  };
  const quoteSheet = (n) => (/^[A-Za-z_\u0080-\uffff][\w.\u0080-\uffff]*$/.test(n) && !parseCell(n) && !/^(R|C|RC|R\d*C?\d*)$/i.test(n) ? n : "'" + n.replace(/'/g, "''") + "'");

  // ---- splitting a formula into pieces ----
  const RX = {
    ws: /\s+/y, num: /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y, str: /"(?:[^"]|"")*"/y,
    err: /#(?:NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|SPILL!|CALC!|GETTING_DATA)/iy,
    sheet: /(?:'(?:[^']|'')+'|(?:\[\d+\])?[A-Za-z_\u0080-\uffff\\][\w.\u0080-\uffff]*(?::[A-Za-z_\u0080-\uffff][\w.\u0080-\uffff]*)?|\[\d+\])!/y,
    cell: /\$?[A-Za-z]{1,3}\$?[1-9]\d{0,6}(?![\w(.\u0080-\uffff\[])/y, cols: /\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}(?![\w(.])/y, rows: /\$?\d{1,7}:\$?\d{1,7}(?![\w(.])/y,
    fn: /[A-Za-z_\u0080-\uffff][\w.\u0080-\uffff]*(?=\s*\()/y, name: /[A-Za-z_\\\u0080-\uffff][\w.?\\\u0080-\uffff]*/y, op: /<=|>=|<>|[-+*\/^&=<>%(){},;:#@!]/y,
  };
  const take = (k, s, i) => { RX[k].lastIndex = i; const m = RX[k].exec(s); return m ? m[0] : null; };
  function tokens(s) {
    const out = []; let i = 0;
    const push = (t, v, x) => { out.push({ t, v, i, n: i + v.length, ...x }); i += v.length; };
    while (i < s.length) {
      let m;
      if ((m = take('ws', s, i))) { push('ws', m); continue; }
      if ((m = take('str', s, i))) { push('str', m); continue; }
      if ((m = take('sheet', s, i))) { push('sheet', m, { name: m[0] === "'" ? m.slice(1, -2).replace(/''/g, "'") : m.slice(0, -1) }); continue; }
      if ((m = take('cols', s, i)) || (m = take('rows', s, i))) { push('span', m); continue; }
      if ((m = take('num', s, i))) { push('num', m); continue; }
      if ((m = take('err', s, i))) { push('err', m); continue; }
      if ((m = take('cell', s, i)) && parseCell(m)) { push('cell', m); continue; }
      if ((m = take('fn', s, i))) { push('fn', m); continue; }
      if ((m = take('name', s, i))) { push('name', m); if (s[i] === '[') struct(); continue; }
      if (s[i] === '[') { struct(); continue; }
      if ((m = take('op', s, i))) { push('op', m); continue; }
      push('bad', s[i]);
    }
    function struct() { let d = 0, j = i; for (; j < s.length; j++) { if (s[j] === "'") { j++; continue; } if (s[j] === '[') d++; if (s[j] === ']' && --d === 0) { j++; break; } } push('struct', s.slice(i, j)); }
    return out;
  }

  // Rewrites every cell reference in a formula. "fn" gets the reference and returns the new one, or null when it is gone.
  function mapRefs(s, fn, onSheet) {
    const tk = tokens(s); let out = '', sheet = null;
    const abs = (p) => { const m = /^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(p); return { ca: m[1], c: colNum(m[2]), ra: m[3], r: +m[4] - 1 }; };
    const show = (a) => a.ca + colName(a.c) + a.ra + (a.r + 1);
    for (let i = 0; i < tk.length; i++) {
      const t = tk[i];
      if (t.t === 'sheet') { sheet = t.name; out += onSheet ? onSheet(t.name, t.v) : t.v; continue; }
      if (t.t === 'cell') {
        const a = abs(t.v);
        if (tk[i + 1] && tk[i + 1].v === ':' && tk[i + 2] && tk[i + 2].t === 'cell') {
          const b = abs(tk[i + 2].v), g = fn({ a, b, area: true }, sheet);
          out += g ? show(g.a) + ':' + show(g.b) : '#REF!'; i += 2;
        } else { const g = fn({ a, b: a, area: false }, sheet); out += g ? show(g.a) : '#REF!'; }
      } else if (t.t === 'span') {
        const [x, y] = t.v.split(':'), col = /[A-Za-z]/.test(x);
        const P = (p) => { const d = p[0] === '$' ? '$' : ''; p = p.replace('$', ''); return col ? { ca: d, c: colNum(p), ra: '', r: 0 } : { ra: d, r: +p - 1, ca: '', c: 0 }; };
        const a = P(x), b = P(y); if (col) b.r = MAXR - 1; else b.c = MAXC - 1;
        const g = fn({ a, b, area: true, span: col ? 'col' : 'row' }, sheet);
        out += !g ? '#REF!' : col ? g.a.ca + colName(g.a.c) + ':' + g.b.ca + colName(g.b.c) : g.a.ra + (g.a.r + 1) + ':' + g.b.ra + (g.b.r + 1);
      } else out += t.v;
      if (t.t !== 'ws' && t.t !== 'sheet') sheet = null;
    }
    return out;
  }
  // Moves the relative references, as when a formula is copied to another cell.
  const moveFormula = (s, dr, dc) => (!dr && !dc ? s : mapRefs(s, (g) => {
    const m = (p) => ({ ...p, r: p.ra ? p.r : p.r + dr, c: p.ca ? p.c : p.c + dc });
    const a = m(g.a), b = m(g.b);
    if (g.span === 'col') { a.r = 0; b.r = 0; } if (g.span === 'row') { a.c = 0; b.c = 0; }
    return [a, b].some((p) => p.r < 0 || p.c < 0 || p.r >= MAXR || p.c >= MAXC) ? null : { a, b };
  }));

  // ---- turning the pieces into a tree ----
  const PREC = { '=': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '<>': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };
  function parse(s) {
    const raw = tokens(s), tk = [];
    // A space between two references means "where they cross". Other spaces are ignored.
    raw.forEach((t, i) => {
      if (t.t !== 'ws') { tk.push(t); return; }
      const a = raw[i - 1], b = raw[i + 1], ends = a && (['cell', 'span', 'name', 'struct'].includes(a.t) || a.v === ')'), begins = b && ['cell', 'span', 'sheet', 'name', 'struct'].includes(b.t);
      if (ends && begins) tk.push({ t: 'op', v: ' ' });
    });
    let p = 0;
    const peek = (v) => tk[p] && tk[p].t === 'op' && tk[p].v === v, eat = (v) => { if (!peek(v)) throw new Error('Expected ' + v); p++; };
    const expr = (min) => {
      let l = unary();
      for (;;) {
        const t = tk[p];
        if (!t || t.t !== 'op' || !PREC[t.v] || PREC[t.v] < min) return l;
        p++; l = { t: 'bin', op: t.v, a: l, b: expr(PREC[t.v] + 1) };
      }
    };
    const unary = () => {
      if (peek('-') || peek('+')) { const op = tk[p++].v; const x = unary(); return op === '-' ? { t: 'neg', a: x } : { t: 'pos', a: x }; }
      if (peek('@')) { p++; return { t: 'one', a: unary() }; }
      let x = range();
      while (peek('%') || peek('#')) x = tk[p++].v === '%' ? { t: 'pct', a: x } : { t: 'spill', a: x };
      return x;
    };
    const range = () => {
      let l = atom();
      for (;;) {
        if (peek(':')) { p++; l = { t: 'join', a: l, b: atom() }; } else if (peek(' ')) { p++; l = { t: 'cross', a: l, b: atom() }; } else return l;
      }
    };
    const ref = (sheet) => {
      const t = tk[p++];
      if (!t) throw new Error('Unfinished formula');
      if (t.t === 'err') return { t: 'err', v: err(t.v.toUpperCase()) };
      if (t.t === 'name') return { t: 'name', v: t.v, sheet };
      if (t.t === 'span') { const g = parseRange(t.v); return { t: 'area', sheet, ...norm(g) }; }
      if (t.t !== 'cell') throw new Error('Unexpected ' + t.v);
      const a = parseCell(t.v);
      if (peek(':') && tk[p + 1] && tk[p + 1].t === 'cell') { const b = parseCell(tk[p + 1].v); p += 2; return { t: 'area', sheet, r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) }; }
      return { t: 'cell', sheet, r: a.r, c: a.c };
    };
    const norm = (g) => ({ r1: Math.min(g.r1, g.r2), r2: Math.max(g.r1, g.r2), c1: Math.min(g.c1, g.c2), c2: Math.max(g.c1, g.c2) });
    const args = () => {
      const list = [];
      if (peek(')')) { p++; return list; }
      for (;;) {
        if (peek(',') || peek(')') || peek(';')) list.push({ t: 'none' }); else list.push(expr(1));
        if (peek(')')) { p++; return list; }
        if (peek(';')) p++; else eat(',');
      }
    };
    const atom = () => {
      const t = tk[p];
      if (!t) throw new Error('Unfinished formula');
      if (t.t === 'num') { p++; return { t: 'num', v: +t.v }; }
      if (t.t === 'str') { p++; return { t: 'str', v: t.v.slice(1, -1).replace(/""/g, '"') }; }
      if (t.t === 'sheet') { p++; return ref(t.name); }
      if (t.t === 'cell' || t.t === 'span' || t.t === 'err') return ref(null);
      if (t.t === 'fn') {
        p++; eat('(');
        const name = t.v.toUpperCase().replace(/^(_XLFN\.|_XLWS\.|_XLL\.|_XLUDF\.)+/, '');
        let node = { t: 'fn', name, args: args() };
        while (peek('(')) { p++; node = { t: 'call', f: node, args: args() }; }
        return node;
      }
      if (t.t === 'name') {
        p++;
        if (tk[p] && tk[p].t === 'struct') return { t: 'table', name: t.v, spec: tk[p++].v };
        if (/^true$/i.test(t.v)) return { t: 'bool', v: true };
        if (/^false$/i.test(t.v)) return { t: 'bool', v: false };
        return { t: 'name', v: t.v, sheet: null };
      }
      if (t.t === 'struct') { p++; return { t: 'table', name: null, spec: t.v }; }
      if (peek('(')) {
        p++; const x = expr(1);
        if (peek(',')) { const list = [x]; while (peek(',')) { p++; list.push(expr(1)); } eat(')'); return { t: 'union', list }; }
        eat(')'); return x;
      }
      if (peek('{')) {
        p++; const rows = [[]];
        for (;;) {
          let sign = 1; while (peek('-') || peek('+')) { if (tk[p].v === '-') sign = -sign; p++; }
          const x = atom(); rows[rows.length - 1].push(x.t === 'num' ? sign * x.v : x.v);
          if (peek('}')) { p++; break; }
          if (peek(';')) { p++; rows.push([]); } else eat(',');
        }
        return { t: 'arr', v: new Arr(rows) };
      }
      throw new Error('Unexpected ' + t.v);
    };
    const x = expr(1);
    if (p < tk.length) throw new Error('Unexpected ' + tk[p].v);
    return x;
  }

  // ---- values ----
  class Arr {
    constructor(d) { this.d = d; this.rows = d.length; this.cols = d[0] ? d[0].length : 0; }
    at(r, c) { return this.d[r][c]; }
  }
  // A block of cells. Values are looked up only when needed.
  class Ref {
    constructor(bk, sheet, r1, c1, r2, c2) { this.bk = bk; this.s = sheet; this.r1 = r1; this.c1 = c1; this.r2 = r2; this.c2 = c2; this.rows = r2 - r1 + 1; this.cols = c2 - c1 + 1; }
    at(r, c) { return this.bk.value(this.s, this.r1 + r, this.c1 + c); }
    // The part that can hold data, so whole columns stay fast.
    trim() { const s = this.s, r2 = Math.min(this.r2, s.rows - 1), c2 = Math.min(this.c2, s.cols - 1); return r2 === this.r2 && c2 === this.c2 ? this : new Ref(this.bk, s, this.r1, this.c1, Math.max(this.r1 - 1, r2), Math.max(this.c1 - 1, c2)); }
  }
  class Multi { constructor(l) { this.list = l; } }
  class Lambda { constructor(names, body, scope) { this.names = names; this.body = body; this.scope = scope; } }
  const isBlock = (v) => v instanceof Arr || v instanceof Ref;

  const toNum = (v) => {
    if (typeof v === 'number') return v;
    if (v == null) return 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') { const n = textNum(v); return n == null ? VAL : n; }
    return isErr(v) ? v : VAL;
  };
  // Text that plainly is a number, a percentage, a date or a time.
  const textNum = (s) => {
    const t = s.trim();
    if (!t) return null;
    if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return +t;
    let m = /^([-+]?)[$€£]?(\d{1,3}(?:,\d{3})+|\d+)(\.\d*)?(%?)$/.exec(t);
    if (m) return (m[1] === '-' ? -1 : 1) * +(m[2].replace(/,/g, '') + (m[3] || '')) / (m[4] ? 100 : 1);
    if ((m = /^\(([\d.,]+)\)$/.exec(t))) return -+m[1].replace(/,/g, '');
    return DE.parseDate(t);
  };
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const dayFirst = () => !/^m/.test(DE.shortDate);
  DE.parseDate = (t) => {
    const time = (h, m, s, ap) => { h = +h; if (ap) h = (h % 12) + (/p/i.test(ap) ? 12 : 0); return (h * 3600 + +m * 60 + +(s || 0)) / 86400; };
    let m = /^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?\s*([ap]m)?$/i.exec(t);
    if (m && +m[2] < 60) return time(m[1], m[2], m[3], m[4]);
    let tail = 0; const tm = /[ T](\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?\s*([ap]m)?Z?$/i.exec(t);
    if (tm) { tail = time(tm[1], tm[2], tm[3], tm[4]); t = t.slice(0, tm.index).trim(); }
    let y, mo, d;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t))) [y, mo, d] = [+m[1], +m[2], +m[3]];
    else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(t))) { [d, mo] = dayFirst() ? [+m[1], +m[2]] : [+m[2], +m[1]]; if (mo > 12 && d <= 12) [d, mo] = [mo, d]; y = +m[3]; } else if ((m = /^(\d{1,2})[- ]([A-Za-z]{3,9})\.?,?[- ](\d{4}|\d{2})$/.exec(t))) { d = +m[1]; mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1; y = +m[3]; } else if ((m = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/.exec(t))) { d = +m[2]; mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1; y = +m[3]; } else return null;
    if (y < 100) y += y < 30 ? 2000 : 1900;
    if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate() || y < 1900) return null;
    return DE.toSerial(y, mo, d) + tail;
  };
  const toText = (v) => (v == null ? '' : typeof v === 'string' ? v : typeof v === 'number' ? numText(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v);
  const numText = (n) => { const a = Math.abs(n); if (a && (a >= 1e21 || a < 1e-9)) { const [m, x] = String(+n.toPrecision(15)).split('e'); return x ? m + 'E' + x[0] + x.slice(1).padStart(2, '0') : m; } return String(+n.toPrecision(15)); };
  const toBool = (v) => { if (typeof v === 'boolean') return v; if (v == null) return false; if (typeof v === 'number') return v !== 0; if (typeof v === 'string') return /^true$/i.test(v) ? true : /^false$/i.test(v) ? false : VAL; return isErr(v) ? v : VAL; };
  const rank = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
  const collate = new Intl.Collator('en', { sensitivity: 'accent' });
  const cmpText = (a, b) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x === y ? 0 : collate.compare(x, y) || (x < y ? -1 : 1); };
  // Compares two values the way sheets do: numbers, then text, then TRUE and FALSE.
  const compare = (a, b) => {
    if (a == null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
    if (b == null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
    const x = rank(a), y = rank(b);
    if (x !== y) return x - y;
    if (x === 1) return cmpText(a, b);
    return a === b ? 0 : a < b ? -1 : 1;
  };
  const near = (x, a, b) => (x !== 0 && Math.abs(x) < 1e-15 * Math.max(Math.abs(a), Math.abs(b)) * 4 ? 0 : x);
  const same15 = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && +a.toPrecision(15) === +b.toPrecision(15));
  function binary(op, a, b) {
    if (isErr(a)) return a; if (isErr(b)) return b;
    switch (op) {
      case '&': return toText(a) + toText(b);
      case '=': return same15(a, b) || compare(a, b) === 0;
      case '<>': return !(same15(a, b) || compare(a, b) === 0);
      case '<': return !same15(a, b) && compare(a, b) < 0;
      case '>': return !same15(a, b) && compare(a, b) > 0;
      case '<=': return same15(a, b) || compare(a, b) <= 0;
      case '>=': return same15(a, b) || compare(a, b) >= 0;
    }
    a = toNum(a); b = toNum(b);
    if (isErr(a)) return a; if (isErr(b)) return b;
    let x;
    switch (op) {
      case '+': x = near(a + b, a, b); break;
      case '-': x = near(a - b, a, b); break;
      case '*': x = a * b; break;
      case '/': if (b === 0) return DIV; x = a / b; break;
      case '^': if (a === 0 && b === 0) return NUM; if (a === 0 && b < 0) return DIV; x = Math.pow(a, b); break;
    }
    return isFinite(x) ? x : NUM;
  }
  // Runs a one-value function over whole blocks when a block is given.
  function lift(vals, f, ctx) {
    let R = 0, C = 0;
    for (const v of vals) if (isBlock(v)) { R = Math.max(R, v.rows); C = Math.max(C, v.cols); }
    if (!R) return f(vals);
    if (ctx) ctx.lifted = true;
    const vs = vals.map((v) => (v instanceof Ref ? v : v));
    const d = new Array(R);
    for (let r = 0; r < R; r++) {
      const row = (d[r] = new Array(C));
      for (let c = 0; c < C; c++) {
        let bad = false;
        const xs = vs.map((v) => { if (!isBlock(v)) return v; const i = v.rows === 1 ? 0 : r, j = v.cols === 1 ? 0 : c; if (i >= v.rows || j >= v.cols) { bad = true; return NA; } return v.at(i, j); });
        const y = bad ? NA : f(xs);
        row[c] = isBlock(y) ? y.at(0, 0) : y;
      }
    }
    return new Arr(d);
  }

  const FN = (DE.FN = {}); // filled in functions.js
  const VOLATILE = new Set(['NOW', 'TODAY', 'RAND', 'RANDBETWEEN', 'RANDARRAY', 'OFFSET', 'INDIRECT', 'CELL', 'INFO']);

  class TooDeep { constructor(f) { this.f = f; } }

  // ---- the book of sheets as seen by the engine ----
  class Calc {
    constructor() { this.sheets = []; this.names = new Map(); this.tables = new Map(); this.d1904 = false; this.watch = new Map(); this.volatile = new Set(); this.depth = 0; this.stuck = new Set(); }
    sheet(name) { const low = name.toLowerCase(); return this.sheets.find((s) => s.name.toLowerCase() === low) || null; }
    value(s, r, c) {
      const f = s.F.size ? s.F.get(r * MAXC + c) : null;
      if (f && f.dirty) this.work(f);
      const v = s.get(r, c);
      return v !== null && typeof v === 'object' && v.t !== undefined ? v.t : v === undefined ? null : v;
    }

    // Sets up a formula: works out which cells it needs.
    add(s, r, c, text, opts = {}) {
      const f = { s, r, c, text, dirty: false, ast: null, deps: [], arr: !!opts.arr, ref: opts.ref || null, typed: !!opts.typed, bad: null };
      try { f.ast = parse(text); } catch (e) { f.bad = e.message; }
      if (f.ast) this.link(f);
      s.F.set(r * MAXC + c, f);
      return f;
    }
    drop(s, r, c) {
      const f = s.F.get(r * MAXC + c);
      if (!f) return;
      this.unlink(f); s.F.delete(r * MAXC + c);
    }
    link(f) {
      let vol = false;
      const seen = new Set();
      const add = (sh, r1, c1, r2, c2) => {
        const s = sh == null ? f.s : typeof sh === 'string' ? this.sheet(sh) : sh;
        if (!s) return;
        f.deps.push([s, r1, c1, r2, c2]);
        for (let c = c1; c <= Math.min(c2, c1 + 2000); c++) {
          const k = s.id * MAXC + c; let w = this.watch.get(k);
          if (!w) this.watch.set(k, (w = { one: new Map(), many: new Set() }));
          if (r1 === r2) { let l = w.one.get(r1); if (!l) w.one.set(r1, (l = new Set())); l.add(f); } else w.many.add({ f, r1, r2 });
        }
      };
      const walk = (n, scope) => {
        if (!n) return;
        switch (n.t) {
          case 'cell': if (n.sheet && n.sheet.includes(':')) { for (const s of this.between(n.sheet)) add(s, n.r, n.c, n.r, n.c); } else add(n.sheet, n.r, n.c, n.r, n.c); break;
          case 'area': if (n.sheet && n.sheet.includes(':')) { for (const s of this.between(n.sheet)) add(s, n.r1, n.c1, n.r2, n.c2); } else add(n.sheet, n.r1, n.c1, n.r2, n.c2); break;
          case 'name': { const nm = this.findName(n.v, n.sheet, f.s); if (nm && nm.ast && !seen.has(nm)) { seen.add(nm); walk(this.nameTree(nm, f.r, f.c)); } break; }
          case 'table': { const g = this.tableRef(n, f); if (g && g.r1 != null) add(g.s, g.r1, g.c1, g.r2, g.c2); break; }
          case 'bin': walk(n.a); walk(n.b); break;
          case 'join': if (n.a.t === 'cell' && n.b.t === 'cell') add(n.a.sheet, Math.min(n.a.r, n.b.r), Math.min(n.a.c, n.b.c), Math.max(n.a.r, n.b.r), Math.max(n.a.c, n.b.c)); walk(n.a); walk(n.b); break;
          case 'cross': walk(n.a); walk(n.b); break;
          case 'neg': case 'pos': case 'pct': case 'one': walk(n.a); break;
          case 'spill': vol = true; walk(n.a); break;
          case 'union': n.list.forEach(walk); break;
          case 'fn': if (VOLATILE.has(n.name)) vol = true; n.args.forEach(walk); break;
          case 'call': walk(n.f); n.args.forEach(walk); break;
          default: void scope;
        }
      };
      walk(f.ast);
      if (vol) this.volatile.add(f);
      f.vol = vol;
    }
    unlink(f) {
      for (const [s, r1, c1, r2, c2] of f.deps) for (let c = c1; c <= Math.min(c2, c1 + 2000); c++) {
        const w = this.watch.get(s.id * MAXC + c);
        if (!w) continue;
        if (r1 === r2) { const l = w.one.get(r1); if (l) { l.delete(f); if (!l.size) w.one.delete(r1); } } else for (const x of w.many) if (x.f === f) { w.many.delete(x); break; }
      }
      f.deps = []; this.volatile.delete(f); this.stuck.delete(f);
    }
    relink() {
      this.watch.clear(); this.volatile.clear();
      for (const s of this.sheets) for (const f of s.F.values()) { f.deps = []; if (f.ast) this.link(f); }
    }

    // Marks everything that depends on the changed cells and works it all out again.
    changed(list) {
      let ranges = 0; for (const w of this.watch.values()) ranges += w.many.size;
      if (list.length * (1 + ranges / 50) > 3e6) return this.all();
      const queue = [...list], dirty = [];
      const mark = (f) => { if (!f.dirty) { f.dirty = true; dirty.push(f); queue.push([f.s, f.r, f.c]); if (f.ref) for (let r = f.ref.r1; r <= f.ref.r2; r++) for (let c = f.ref.c1; c <= f.ref.c2; c++) if (r !== f.r || c !== f.c) queue.push([f.s, r, c]); } };
      for (const f of this.volatile) mark(f);
      for (const [s, r, c] of list) { const f = s.F.get(r * MAXC + c); if (f) mark(f); }
      for (let i = 0; i < queue.length; i++) {
        const [s, r, c] = queue[i], w = this.watch.get(s.id * MAXC + c);
        if (!w) continue;
        const l = w.one.get(r);
        if (l) l.forEach(mark);
        for (const x of w.many) if (r >= x.r1 && r <= x.r2) mark(x.f);
      }
      this.finish(dirty);
      return dirty;
    }
    all() {
      const dirty = [];
      for (const s of this.sheets) for (const f of s.F.values()) { f.dirty = true; dirty.push(f); }
      this.finish(dirty);
      return dirty;
    }
    finish(dirty) {
      for (const f of dirty) {
        if (!f.dirty) continue;
        const stack = [f];
        let guard = 0;
        while (stack.length) {
          const g = stack[stack.length - 1];
          if (!g.dirty) { stack.pop(); continue; }
          this.depth = 0;
          try { this.work(g); stack.pop(); } catch (e) {
            if (!(e instanceof TooDeep)) throw e;
            if (stack.includes(e.f) || ++guard > 1e6) { e.f.dirty = false; e.f.s.put(e.f.r, e.f.c, E['#CIRC!']); } else stack.push(e.f);
          }
        }
      }
    }
    work(f) {
      if (f.busy) { this.loop = true; return; }
      if (this.depth > 400) throw new TooDeep(f);
      f.busy = true; this.depth++;
      const outer = this.loop; this.loop = false;
      try {
        let v = f.ast ? this.run(f) : f.bad ? NAME : null;
        if (v === undefined) { f.dirty = false; this.stuck.add(f); return; } // uses something the app cannot work out: the stored result stays
        this.stuck.delete(f);
        if (this.loop) v = E['#CIRC!'];
        this.store(f, v); f.dirty = false;
      } finally { f.busy = false; this.depth--; this.loop = outer; }
    }
    run(f) {
      const ctx = { bk: this, s: f.s, r: f.r, c: f.c, arr: f.arr, f, lifted: false };
      let v;
      try { v = this.ev(f.ast, ctx); } catch (e) { if (e instanceof TooDeep) throw e; if (e === SKIP) return f.typed && !f.cm ? NAME : undefined; if (e instanceof RangeError) return NUM; throw e; }
      if (v instanceof Multi) v = VAL;
      if (v instanceof Lambda) v = E['#CALC!'];
      if (v instanceof Ref) { if (!f.arr) v = this.pick(v, ctx); else if (v.rows * v.cols === 1) v = v.at(0, 0); }
      f.lifted = ctx.lifted;
      return v;
    }
    // Puts the result in the cell. A block of results spreads into the cells beside it.
    store(f, v) {
      const s = f.s;
      if (f.spread) for (const k of f.spread) { if (s.owner.get(k) === f) { s.owner.delete(k); s.put(Math.floor(k / MAXC), k % MAXC, null); } }
      f.spread = null;
      if (isBlock(v)) {
        if (!f.arr) v = v.rows && v.cols ? v.at(0, 0) : E['#CALC!'];
        else {
          let R = v.rows, C = v.cols;
          if (f.ref && !f.typed) { R = f.ref.r2 - f.ref.r1 + 1; C = f.ref.c2 - f.ref.c1 + 1; }
          if (!v.rows || !v.cols) v = E['#CALC!'];
          else if (R * C > 1) {
            const own = [];
            let blocked = f.r + R > MAXR || f.c + C > MAXC;
            for (let r = 0; r < R && !blocked; r++) for (let c = 0; c < C; c++) if (r || c) {
              const k = (f.r + r) * MAXC + f.c + c;
              if (f.typed && (s.F.has(k) || (s.get(f.r + r, f.c + c) != null && s.owner.get(k) !== f))) { blocked = true; break; }
              own.push(k);
            }
            if (blocked) v = E['#SPILL!'];
            else {
              for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
                const i = v.rows === 1 ? 0 : r, j = v.cols === 1 ? 0 : c, x = i < v.rows && j < v.cols ? v.at(i, j) : NA;
                s.put(f.r + r, f.c + c, x == null ? 0 : x);
              }
              for (const k of own) s.owner.set(k, f);
              f.spread = own; f.ref = { r1: f.r, c1: f.c, r2: f.r + R - 1, c2: f.c + C - 1 };
              return;
            }
          } else v = v.at(0, 0);
        }
        if (f.typed) f.ref = null;
      } else if (f.arr && f.ref && !f.typed && (f.ref.r2 > f.ref.r1 || f.ref.c2 > f.ref.c1)) {
        // An old-style block formula with one result fills its whole block.
        const own = [];
        for (let r = f.ref.r1; r <= f.ref.r2; r++) for (let c = f.ref.c1; c <= f.ref.c2; c++) { s.put(r, c, v == null ? 0 : v); if (r !== f.r || c !== f.c) { own.push(r * MAXC + c); s.owner.set(r * MAXC + c, f); } }
        f.spread = own; return;
      } else if (f.typed) f.ref = null;
      s.put(f.r, f.c, v == null ? 0 : typeof v === 'number' && !isFinite(v) ? NUM : v);
    }

    // In ordinary formulas a block next to the cell means "the value in my row (or column)".
    pick(v, ctx) {
      if (v instanceof Arr) return v.rows && v.cols ? v.at(0, 0) : E['#CALC!'];
      if (v.rows === 1 && v.cols === 1) return v.at(0, 0);
      if (v.cols === 1 && ctx.r >= v.r1 && ctx.r <= v.r2) return v.at(ctx.r - v.r1, 0);
      if (v.rows === 1 && ctx.c >= v.c1 && ctx.c <= v.c2) return v.at(0, ctx.c - v.c1);
      return VAL;
    }
    // Makes a value ready for a one-value operation.
    one(v, ctx) {
      if (v instanceof Ref) { if (v.rows === 1 && v.cols === 1) return v.at(0, 0); return ctx.arr ? v.trim().rows * v.trim().cols && v.rows === MAXR ? v.trim() : v : this.pick(v, ctx); }
      if (v instanceof Multi || v instanceof Lambda) return VAL;
      return v;
    }
    ev(n, ctx) {
      switch (n.t) {
        case 'num': case 'str': case 'bool': case 'err': case 'arr': return n.v;
        case 'none': return null;
        case 'cell': { if (n.sheet && n.sheet.includes(':') && !this.sheet(n.sheet)) return new Multi(this.between(n.sheet).map((q) => new Ref(this, q, n.r, n.c, n.r, n.c))); const s = n.sheet ? this.need(n.sheet) : ctx.s; return s ? new Ref(this, s, n.r, n.c, n.r, n.c) : REF; }
        case 'area': {
          if (n.sheet && n.sheet.includes(':') && !this.sheet(n.sheet)) return new Multi(this.between(n.sheet).map((s) => new Ref(this, s, n.r1, n.c1, n.r2, n.c2)));
          const s = n.sheet ? this.need(n.sheet) : ctx.s; return s ? new Ref(this, s, n.r1, n.c1, n.r2, n.c2) : REF;
        }
        case 'bin': {
          const a = this.one(this.ev(n.a, ctx), ctx), b = this.one(this.ev(n.b, ctx), ctx);
          return isBlock(a) || isBlock(b) ? lift([a, b], ([x, y]) => binary(n.op, x, y), ctx) : binary(n.op, a, b);
        }
        case 'neg': return lift([this.one(this.ev(n.a, ctx), ctx)], ([x]) => { const v = toNum(x); return isErr(v) ? v : -v; }, ctx);
        case 'pos': return this.ev(n.a, ctx);
        case 'pct': return lift([this.one(this.ev(n.a, ctx), ctx)], ([x]) => { const v = toNum(x); return isErr(v) ? v : v / 100; }, ctx);
        case 'one': { const v = this.ev(n.a, ctx); return isBlock(v) ? this.pick(v, ctx) : v; }
        case 'spill': { const v = this.ev(n.a, ctx); if (!(v instanceof Ref)) return REF; const f = v.s.F.get(v.r1 * MAXC + v.c1); if (f && f.dirty) this.work(f); return f && f.ref ? new Ref(this, v.s, f.ref.r1, f.ref.c1, f.ref.r2, f.ref.c2) : REF; }
        case 'join': { const a = this.ev(n.a, ctx), b = this.ev(n.b, ctx); if (isErr(a)) return a; if (isErr(b)) return b; if (!(a instanceof Ref && b instanceof Ref)) return REF; return new Ref(this, a.s, Math.min(a.r1, b.r1), Math.min(a.c1, b.c1), Math.max(a.r2, b.r2), Math.max(a.c2, b.c2)); }
        case 'cross': {
          const a = this.ev(n.a, ctx), b = this.ev(n.b, ctx);
          if (!(a instanceof Ref && b instanceof Ref) || a.s !== b.s) return REF;
          const r1 = Math.max(a.r1, b.r1), c1 = Math.max(a.c1, b.c1), r2 = Math.min(a.r2, b.r2), c2 = Math.min(a.c2, b.c2);
          return r1 > r2 || c1 > c2 ? E['#NULL!'] : new Ref(this, a.s, r1, c1, r2, c2);
        }
        case 'union': { const l = n.list.map((x) => this.ev(x, ctx)); return l.find(isErr) || new Multi(l.flatMap((x) => (x instanceof Multi ? x.list : [x]))); }
        case 'name': {
          const low = n.v.toLowerCase();
          if (n.sheet && n.sheet[0] === '[') throw SKIP;
          for (let s = ctx.scope; s; s = s.up) if (s.has(low)) return s.get(low);
          const nm = this.findName(n.v, n.sheet, ctx.s);
          if (!nm) return this.tables.has(low) ? this.table({ t: 'table', name: n.v, spec: '[#Data]' }, ctx) : NAME;
          if (!nm.ast) throw SKIP;
          if (nm.busy) return E['#CIRC!'];
          nm.busy = true;
          try { return this.ev(this.nameTree(nm, ctx.r, ctx.c), { ...ctx, arr: true, scope: null }); } finally { nm.busy = false; }
        }
        case 'table': return this.table(n, ctx);
        case 'fn': {
          if (ctx.scope) for (let s = ctx.scope; s; s = s.up) if (s.has(n.name.toLowerCase())) return this.apply(s.get(n.name.toLowerCase()), n.args.map((a) => this.ev(a, ctx)));
          const f = FN[n.name];
          if (!f) { const nm = this.findName(n.name, null, ctx.s); if (nm && nm.ast) { const l = this.ev(nm.ast, { ...ctx, arr: true, scope: null }); if (l instanceof Lambda) return this.apply(l, n.args.map((a) => this.ev(a, ctx))); } if (ctx.f) ctx.f.unknown = n.name; throw SKIP; }
          if (f.raw) return f.raw(n.args, ctx, this);
          if (n.args.length < f.min || n.args.length > f.max) return VAL;
          const inner = f.wide && !ctx.arr ? { ...ctx, arr: true } : ctx;
          const args = n.args.map((a) => this.ev(a, inner));
          if (f.one) {
            const xs = args.map((v) => this.one(v, ctx));
            return lift(xs, (vs) => { for (const v of vs) if (isErr(v) && !f.err) return v; return f.f(...vs); }, ctx);
          }
          return f.f.apply(ctx, args);
        }
        case 'call': { const l = this.ev(n.f, ctx); return this.apply(l, n.args.map((a) => this.ev(a, ctx))); }
      }
      throw SKIP;
    }
    apply(l, vals) {
      if (!(l instanceof Lambda)) return isErr(l) ? l : VAL;
      if (vals.length > l.names.length) return VAL;
      const scope = new Map(); scope.up = l.scope.scope;
      l.names.forEach((k, i) => scope.set(k, vals[i] === undefined ? null : vals[i]));
      return this.ev(l.body, { ...l.scope, scope, arr: true });
    }
    need(name) { if (/^\[\d+\]/.test(name) || /\[[^\]]*\]/.test(name)) throw SKIP; return this.sheet(name); }
    between(n) { const [a, b] = n.split(':').map((x) => this.sheets.findIndex((s) => s.name.toLowerCase() === x.toLowerCase())); return a < 0 || b < 0 ? [] : this.sheets.slice(Math.min(a, b), Math.max(a, b) + 1); }
    findName(n, sheet, here) {
      const low = n.toLowerCase(), s = sheet ? this.sheet(sheet) : here;
      return (s && this.names.get(s.id + '!' + low)) || this.names.get(low) || null;
    }
    // A name can hold a reference that is relative to the cell using it.
    nameTree(nm, r, c) { if (!nm.rel || (!r && !c)) return nm.ast; try { return parse(moveFormula(nm.text, r, c)); } catch (e) { return nm.ast; } }
    setName(name, text, sheetId) {
      const o = { name, text, sheetId, ast: null };
      try { o.ast = parse(text); o.rel = tokens(text).some((t) => t.t === 'cell' && !/^\$[A-Z]+\$/i.test(t.v)); } catch (e) { /* shown as it is */ }
      this.names.set((sheetId != null ? sheetId + '!' : '') + name.toLowerCase(), o);
      return o;
    }

    // Names like Sales[Amount] and Sales[[#Headers],[Amount]].
    tableRef(n, at) {
      let t = null;
      if (n.name) t = this.tables.get(n.name.toLowerCase());
      else for (const x of this.tables.values()) if (x.s === at.s && at.r >= x.r1 && at.r <= x.r2 && at.c >= x.c1 && at.c <= x.c2) t = x;
      if (!t) return null;
      const inner = n.spec.slice(1, -1).trim(), parts = [];
      if (inner.startsWith('[')) { const rx = /\[((?:[^\[\]']|'.)*)\]|([:,])/g; for (let m; (m = rx.exec(inner));) parts.push(m[2] || { v: m[1] }); } else if (inner) parts.push(...(inner[0] === '@' ? [{ v: '#This Row' }, { v: inner.slice(1).replace(/^\[|\]$/g, '') }] : [{ v: inner }]));
      const items = [], cols = [];
      parts.forEach((q, i) => {
        if (typeof q === 'string') return;
        let v = q.v.replace(/'(.)/g, '$1');
        if (v[0] === '@') { items.push('#this row'); v = v.slice(1); if (!v) return; }
        if (v[0] === '#') { items.push(v.toLowerCase()); return; }
        const c = t.columns.findIndex((x) => x.toLowerCase() === v.toLowerCase());
        cols.push({ c, to: parts[i - 1] === ':' });
      });
      if (inner[0] === '@' && inner.length === 1) { items.length = 0; items.push('#this row'); cols.length = 0; }
      if (cols.some((x) => x.c < 0)) return { bad: true };
      const c1 = t.c1 + (cols.length ? Math.min(...cols.map((x) => x.c)) : 0), c2 = cols.length ? t.c1 + Math.max(...cols.map((x) => x.c)) : t.c2;
      const h = t.r1 + (t.head ? 1 : 0), e = t.r2 - (t.total ? 1 : 0);
      let r1 = h, r2 = e;
      if (items.includes('#all')) { r1 = t.r1; r2 = t.r2; } else if (items.includes('#this row')) { r1 = r2 = at.r; if (at.r < h || at.r > e) return { bad: true }; } else if (items.includes('#headers')) { r1 = t.r1; r2 = items.includes('#data') ? e : t.r1; if (!t.head) return { bad: true }; } else if (items.includes('#totals')) { r1 = items.includes('#data') ? h : t.r2; r2 = t.r2; if (!t.total) return { bad: true }; }
      return { s: t.s, r1, c1, r2, c2 };
    }
    table(n, ctx) { const g = this.tableRef(n, ctx); return !g ? NAME : g.bad ? (/#this row|@/i.test(n.spec) ? VAL : REF) : new Ref(this, g.s, g.r1, g.c1, g.r2, g.c2); }
  }
  const SKIP = { skip: true };

  Object.assign(DE, { Calc, CX: { E, NA, VAL, DIV, NUM, REF, NAME, isErr, err, Arr, Ref, Multi, Lambda, isBlock, toNum, toText, toBool, textNum, compare, cmpText, binary, lift, SKIP, MAXR, MAXC, same15 },
    cellName, colName, colNum, parseCell, parseRange, rangeName, quoteSheet, formulaTokens: tokens, mapRefs, moveFormula, parseFormula: parse, MAXR, MAXC });
})();
