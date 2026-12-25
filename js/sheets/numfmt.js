// Turns a stored number into the text a cell shows, following the cell's number format.
(function () {
  const DE = window.DE;
  const order = (() => { try { return new Intl.DateTimeFormat().formatToParts(new Date(2020, 10, 22)).filter((p) => /year|month|day/.test(p.type)).map((p) => p.type[0]).join(''); } catch (e) { return 'dmy'; } })();
  const SHORT = { mdy: 'm/d/yyyy', dmy: 'd/m/yyyy', ymd: 'yyyy-mm-dd' }[order] || 'd/m/yyyy';
  const BUILTIN = (DE.BUILTIN_FMT = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '$#,##0;-$#,##0', 6: '$#,##0;[Red]-$#,##0', 7: '$#,##0.00;-$#,##0.00', 8: '$#,##0.00;[Red]-$#,##0.00',
    9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: SHORT, 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: SHORT + ' h:mm',
    27: SHORT, 30: SHORT, 36: SHORT, 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 41: '_(* #,##0_);_(* (#,##0);_(* "-"_);_(@_)', 42: '_($* #,##0_);_($* (#,##0);_($* "-"_);_(@_)',
    43: '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)', 44: '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@' });
  DE.shortDate = SHORT;
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const COLORS = { black: '#000000', blue: '#0000ff', cyan: '#00ffff', green: '#00a000', magenta: '#ff00ff', red: '#ff0000', white: '#ffffff', yellow: '#c8a800' };

  // Day numbers count from 1900. Day 60 (29 February 1900) never existed but the file format counts it.
  DE.fromSerial = (n, d1904) => {
    let day = Math.floor(n), sec = Math.round((n - day) * 86400000) / 1000;
    if (sec >= 86400) { sec -= 86400; day++; }
    if (d1904) day += 1462;
    if (day === 60) return { y: 1900, m: 2, d: 29, wd: 3, sec };
    if (day === 0) return { y: 1900, m: 1, d: 0, wd: 6, sec };
    const t = new Date(Date.UTC(1899, 11, day > 60 ? 30 : 31) + day * 86400000);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), wd: (day + 6) % 7, sec };
  };
  DE.toSerial = (y, m, d, d1904) => {
    const t = new Date(0); t.setUTCFullYear(y, m - 1, d);
    let n = Math.round(t.getTime() / 86400000) + 25569;
    if (n < 61) n--;
    return d1904 ? n - 1462 : n;
  };

  const cache = new Map();
  function parse(code) {
    if (cache.has(code)) return cache.get(code);
    const parts = []; let cur = '', q = false;
    for (let i = 0; i < code.length; i++) {
      const c = code[i];
      if (c === '\\' && !q) { cur += c + (code[++i] || ''); continue; }
      if (c === '"') q = !q;
      if (c === '[' && !q) { const j = code.indexOf(']', i); if (j > 0) { cur += code.slice(i, j + 1); i = j; continue; } }
      if (c === ';' && !q) { parts.push(cur); cur = ''; } else cur += c;
    }
    parts.push(cur);
    const res = parts.map(section);
    cache.set(code, res);
    return res;
  }
  function section(s) {
    const o = { tok: [], color: null, cond: null, date: false, text: false, general: false };
    let i = 0;
    const lit = (v) => { const l = o.tok[o.tok.length - 1]; if (l && l.t === 'lit') l.v += v; else o.tok.push({ t: 'lit', v }); };
    while (i < s.length) {
      const c = s[i], rest = s.slice(i);
      let m;
      if (c === '"') { const j = s.indexOf('"', i + 1); lit(s.slice(i + 1, j < 0 ? s.length : j)); i = j < 0 ? s.length : j + 1; continue; }
      if (c === '\\') { lit(s[i + 1] || ''); i += 2; continue; }
      if (c === '_') { lit(' '); i += 2; continue; }
      if (c === '*') { o.tok.push({ t: 'fill', v: s[i + 1] || ' ' }); i += 2; continue; }
      if (c === '[') {
        const j = s.indexOf(']', i), b = s.slice(i + 1, j < 0 ? s.length : j); i = j < 0 ? s.length : j + 1;
        const low = b.toLowerCase();
        if (COLORS[low]) o.color = COLORS[low];
        else if ((m = /^color\s*(\d+)$/i.exec(b))) o.color = null;
        else if ((m = /^([<>=]+)\s*(-?[\d.]+(?:e[+-]?\d+)?)$/i.exec(b))) o.cond = [m[1], +m[2]];
        else if (b[0] === '$') { const cur = b.slice(1).split('-')[0]; if (cur) lit(cur); }
        else if (/^h+$/i.test(b) || /^m+$/i.test(b) || /^s+$/i.test(b)) { o.tok.push({ t: 'el', v: low[0], n: b.length }); o.date = true; }
        continue;
      }
      if ((m = /^general/i.exec(rest))) { o.tok.push({ t: 'gen' }); o.general = true; i += 7; continue; }
      if ((m = /^(AM\/PM|A\/P)/i.exec(rest))) { o.tok.push({ t: 'ap', v: m[1] }); o.date = o.ap = true; i += m[1].length; continue; }
      if ((m = /^(y+|m+|d+|h+|s+|b+|e+(?![+-])|g+)/i.exec(rest))) { const k = m[1][0].toLowerCase(); o.tok.push({ t: 'dt', v: k === 'e' ? 'y' : k, n: k === 'e' ? 4 : m[1].length }); o.date = true; i += m[1].length; continue; }
      if (c === '@') { o.tok.push({ t: 'at' }); o.text = true; i++; continue; }
      if ('0#?'.includes(c)) { o.tok.push({ t: 'd', v: c }); i++; continue; }
      if (c === '.') { if (o.date && (m = /^\.(0+)/.exec(rest))) { o.tok.push({ t: 'ms', n: m[1].length }); i += m[0].length; continue; } o.tok.push({ t: '.' }); i++; continue; }
      if (c === ',') { o.tok.push({ t: ',' }); i++; continue; }
      if (c === '%') { o.tok.push({ t: '%' }); i++; continue; }
      if ((m = /^E([+-])/i.exec(rest))) { o.tok.push({ t: 'E', v: m[1] }); i += 2; continue; }
      if (c === '/' && !o.date && o.tok.some((t) => t.t === 'd')) { o.tok.push({ t: '/' }); i++; continue; }
      lit(c); i++;
    }
    if (o.date) {
      // "m" means minutes right after hours or right before seconds, otherwise months.
      const d = o.tok.filter((t) => t.t === 'dt' || t.t === 'el');
      d.forEach((t, k) => { if (t.v === 'm' && t.t === 'dt' && t.n < 3 && ((d[k - 1] && d[k - 1].v === 'h') || (d[k + 1] && d[k + 1].v === 's'))) t.v = 'min'; });
      o.tok = o.tok.map((t) => (t.t === 'd' || t.t === '.' || t.t === ',' ? { t: 'lit', v: t.t === 'd' ? t.v : t.t } : t));
    } else {
      const ds = o.tok.map((t, k) => (t.t === 'd' ? k : -1)).filter((k) => k >= 0);
      o.frac = o.tok.some((t) => t.t === '/');
      o.pct = o.tok.filter((t) => t.t === '%').length;
      const first = ds[0], last = ds[ds.length - 1], dot = o.tok.findIndex((t) => t.t === '.');
      o.group = false; o.scale = 0;
      const intEnd = dot >= 0 ? Math.max(-1, ...ds.filter((k) => k < dot)) : last;
      o.tok.forEach((t, k) => { if (t.t === ',') { if (k > first && k < intEnd) o.group = true; else if (k > first) o.scale++; else t.keep = true; } });
      o.tok = o.tok.filter((t) => t.t !== ',' || t.keep).map((t) => (t.t === ',' ? { t: 'lit', v: ',' } : t));
    }
    return o;
  }

  DE.general = (n) => {
    if (Object.is(n, -0)) n = 0;
    const a = Math.abs(n);
    if (a === 0) return '0';
    if (a >= 1e11 || a < 1e-4) return exp(n, 5);
    const ints = a >= 1 ? Math.floor(Math.log10(a)) + 1 : 1;
    const s = String(+n.toFixed(Math.max(0, Math.min(10, 10 - ints))));
    return s;
  };
  const exp = (n, d) => { const [m, e] = n.toExponential(d).split('e'); return String(+m) + 'E' + e[0] + e.slice(1).padStart(2, '0'); };

  // Rounds the way people expect: 1.005 to two places gives 1.01.
  const fixed = (x, d) => {
    if (x >= 1e21) return BigInt(Math.round(x)).toString();
    const r = +x.toPrecision(15);
    let s = r.toFixed(Math.min(d, 100));
    const e = Math.pow(10, d);
    if (d < 12 && r < 1e12) { const y = Math.round(+(r * e).toPrecision(15)) / e; s = y.toFixed(d); }
    return s;
  };

  function number(n, o) {
    const neg = n < 0; let x = Math.abs(n);
    x = x * Math.pow(100, o.pct) / Math.pow(1000, o.scale);
    const tok = o.tok, ds = tok.filter((t) => t.t === 'd');
    if (o.frac) return fraction(x, o);
    const E = tok.findIndex((t) => t.t === 'E');
    if (E >= 0) {
      const before = tok.slice(0, E), dot = before.findIndex((t) => t.t === '.');
      const ip = before.filter((t, k) => t.t === 'd' && (dot < 0 || k < dot)).length || 1, dp = dot < 0 ? 0 : before.filter((t, k) => t.t === 'd' && k > dot).length;
      let e = x ? Math.floor(Math.log10(x) + 1e-12) : 0;
      e = Math.floor(e / ip) * ip;
      let m = fixed(x / Math.pow(10, e), dp);
      if (+m >= Math.pow(10, ip)) { e += ip; m = fixed(x / Math.pow(10, e), dp); }
      const ed = tok.slice(E + 1).filter((t) => t.t === 'd').length;
      const head = fill(before, m.split('.')[0], m.split('.')[1] || '', o.group);
      const tail = tok.slice(E + 1).filter((t) => t.t === 'lit').map((t) => t.v).join('');
      return head + 'E' + (e < 0 ? '-' : tok[E].v === '+' ? '+' : '') + String(Math.abs(e)).padStart(ed, '0') + tail;
    }
    if (!ds.length) return tok.map((t) => (t.t === 'lit' ? t.v : t.t === '%' ? '%' : t.t === 'gen' ? DE.general(x) : '')).join('');
    const dot = tok.findIndex((t) => t.t === '.');
    const dp = dot < 0 ? 0 : tok.filter((t, k) => t.t === 'd' && k > dot).length;
    const [i, f = ''] = fixed(x, dp).split('.');
    void neg;
    return fill(tok, i, f, o.group);
  }
  function fill(tok, int, frac, group) {
    const dot = tok.findIndex((t) => t.t === '.');
    const ip = []; tok.forEach((t, k) => { if (t.t === 'd' && (dot < 0 || k < dot)) ip.push(k); });
    let digits = int === '0' ? '' : int;
    const need = ip.filter((k) => tok[k].v === '0').length ? ip.length - ip.findIndex((k) => tok[k].v === '0') : 0;
    digits = digits.padStart(need, '0');
    const at = new Map(); let left = digits;
    for (let k = ip.length - 1; k >= 0; k--) {
      if (k === 0) { at.set(ip[k], left || (tok[ip[k]].v === '?' ? ' ' : '')); break; }
      const c = left.slice(-1); left = left.slice(0, -1);
      at.set(ip[k], c || (tok[ip[k]].v === '?' ? ' ' : ''));
    }
    if (group) {
      let n = 0;
      for (let k = ip.length - 1; k >= 0; k--) { let s = at.get(ip[k]), r = ''; for (let j = s.length - 1; j >= 0; j--) { if (n && n % 3 === 0 && /\d/.test(s[j])) r = ',' + r; r = s[j] + r; n++; } at.set(ip[k], r); }
    }
    let out = '', fi = 0;
    const fp = tok.filter((t, k) => t.t === 'd' && dot >= 0 && k > dot);
    let keep = frac.length;
    while (keep > 0 && frac[keep - 1] === '0' && fp[keep - 1] && fp[keep - 1].v !== '0') keep--;
    if (!ip.length && dot >= 0 && int !== '0') out = int;
    tok.forEach((t, k) => {
      if (t.t === 'lit') out += t.v;
      else if (t.t === '%') out += '%';
      else if (t.t === '.') out += '.';
      else if (t.t === 'fill') out += '\u0001' + t.v;
      else if (t.t === 'd') { if (dot >= 0 && k > dot) { if (fi < keep) out += frac[fi]; else if (t.v === '?') out += ' '; fi++; } else out += at.get(k); }
    });
    return out;
  }
  function fraction(x, o) {
    const s = o.tok.findIndex((t) => t.t === '/');
    let a = s - 1; while (a >= 0 && o.tok[a].t === 'd') a--;
    const whole = o.tok.slice(0, a + 1).some((t) => t.t === 'd');
    const after = o.tok.slice(s + 1), fixedDen = after.filter((t) => t.t === 'lit' && /^\d+$/.test(t.v))[0];
    const nd = after.filter((t) => t.t === 'd').length || 1;
    let w = whole ? Math.floor(x + 1e-12) : 0, f = x - w, best = [0, 1];
    if (fixedDen) best = [Math.round(f * +fixedDen.v), +fixedDen.v];
    else { let err = Infinity; for (let q = 1; q < Math.pow(10, Math.min(nd, 4)); q++) { const p = Math.round(f * q), e = Math.abs(f - p / q); if (e < err - 1e-13) { err = e; best = [p, q]; if (e < 1e-13) break; } } }
    if (whole && best[0] === best[1]) { w++; best = [0, 1]; }
    if (whole && !best[0]) return String(w) + ' '.repeat(nd * 2 + 2);
    return (whole ? (w ? w + ' ' : '') : '') + String(best[0]).padStart(whole ? nd : 1) + '/' + String(best[1]).padEnd(nd);
  }
  function date(n, o, d1904) {
    const ms = o.tok.find((t) => t.t === 'ms');
    const hasSec = o.tok.some((t) => t.v === 's');
    if (!ms && hasSec) n = Math.round(n * 86400) / 86400 + 1e-9; else n += 1e-9;
    const D = DE.fromSerial(n, d1904), S = Math.floor(D.sec + 1e-4), h = Math.floor(S / 3600), mi = Math.floor(S / 60) % 60, s = S % 60;
    const p2 = (v, k) => (k > 1 ? String(v).padStart(2, '0') : String(v));
    return o.tok.map((t) => {
      if (t.t === 'lit') return t.v;
      if (t.t === 'ms') return '.' + String(Math.floor((D.sec - S + 1e-6) * 1000)).padStart(3, '0').slice(0, t.n);
      if (t.t === 'ap') return t.v.length > 3 ? (h < 12 ? 'AM' : 'PM') : h < 12 ? t.v[0] : t.v[2];
      if (t.t === 'el') { const tot = Math.floor(n * 86400 + 1e-4); return String(Math.floor(tot / { h: 3600, m: 60, s: 1 }[t.v])).padStart(t.n, '0'); }
      if (t.t !== 'dt') return '';
      switch (t.v) {
        case 'y': return t.n > 2 ? String(D.y).padStart(4, '0') : String(D.y % 100).padStart(2, '0');
        case 'b': return String(D.y + 543);
        case 'm': return t.n > 4 ? MON[D.m - 1][0] : t.n === 4 ? MON[D.m - 1] : t.n === 3 ? MON[D.m - 1].slice(0, 3) : p2(D.m, t.n);
        case 'd': return t.n > 3 ? DAY[D.wd] : t.n === 3 ? DAY[D.wd].slice(0, 3) : p2(D.d, t.n);
        case 'h': return p2(o.ap ? h % 12 || 12 : h, t.n);
        case 'min': return p2(mi, t.n);
        case 's': return p2(s, t.n);
        default: return '';
      }
    }).join('');
  }

  // The text and color for a value. Text values pass through unless the format has a text part.
  DE.formatValue = (v, code, d1904) => {
    if (v == null) return { text: '' };
    if (typeof v === 'boolean') return { text: v ? 'TRUE' : 'FALSE' };
    if (typeof v === 'object') return { text: v.e || v.t || '' };
    if (!code || code === 'General') return { text: typeof v === 'number' ? DE.general(v) : v };
    const secs = parse(code);
    if (typeof v === 'string') {
      const s = secs[3] || (secs.length === 1 && secs[0].text ? secs[0] : null) || secs.find((x) => x.text);
      if (!s || !s.text) return { text: v };
      return { text: s.tok.map((t) => (t.t === 'at' ? v : t.t === 'lit' ? t.v : t.t === 'fill' ? '\u0001' + t.v : '')).join(''), color: s.color };
    }
    const num = secs.filter((s, i) => i < 3 && !(s.text && !s.tok.some((t) => t.t === 'd')));
    let s = null, x = v;
    if (secs.some((q) => q.cond)) {
      const ok = ([op, c]) => ({ '<': v < c, '>': v > c, '=': v === c, '<=': v <= c, '>=': v >= c, '<>': v !== c }[op]);
      s = secs.find((q) => q.cond && ok(q.cond)) || secs.find((q) => !q.cond) || null;
      if (!s) return { text: '#'.repeat(8) };
      if (v < 0) { x = -v; const r = one(x, s, d1904); return { text: (s === secs[1] && s.cond ? '' : '-') + r, color: s.color }; }
    } else if (v < 0 && secs.length > 1 && num[1]) { s = secs[1]; x = -v; } else if (v === 0 && secs.length > 2 && num[2]) s = secs[2];
    else { s = secs[0]; if (secs[0].text && !secs[0].tok.some((t) => t.t === 'd') && !secs[0].date) return { text: secs[0].tok.map((t) => (t.t === 'at' ? DE.general(v) : t.t === 'lit' ? t.v : '')).join('') }; }
    if (!s.tok.length) return { text: secs.length === 1 ? DE.general(v) : '', color: s.color };
    if (s.date) return v < 0 && !s.tok.some((t) => t.t === 'el') ? { text: '#######' } : { text: (x < 0 ? '-' : '') + date(Math.abs(x), s, d1904), color: s.color };
    let t = one(x, s, d1904);
    // A negative shown with the first section needs its own minus sign, unless it rounds to zero.
    if (x < 0 && /[1-9]/.test(t)) t = '-' + t;
    return { text: t, color: s.color };
  };
  const one = (x, s) => (s.general ? s.tok.map((t) => (t.t === 'gen' ? DE.general(Math.abs(x)) : t.t === 'lit' ? t.v : t.t === '%' ? '%' : '')).join('') : number(x, s));
  DE.isDateFormat = (code) => !!code && code !== 'General' && parse(code)[0].date;
  DE.formatKind = (code) => { if (!code || code === 'General') return 'general'; if (code === '@') return 'text'; const s = parse(code)[0]; return s.date ? 'date' : s.pct ? 'percent' : 'number'; };
})();
