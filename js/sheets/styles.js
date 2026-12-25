// Cell looks: fonts, fills, borders, number formats and theme colors of a workbook.
(function () {
  const DE = window.DE;
  const S = (DE.NS.S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'), A = DE.NS.A;
  const kids = (el, n) => { const o = []; if (el) for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (!n || c.localName === n) o.push(c); return o; };
  const kid = (el, n) => { if (el) for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === n) return c; return null; };
  const on = (e) => !!e && !['0', 'false', 'none'].includes(e.getAttribute('val') || '1');
  Object.assign(DE, { xKids: kids, xKid: kid });

  // The 64 standard colors of the older palette, built from their pattern.
  const PAL = (() => {
    const base = '000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF'.split(' ');
    return [...base, ...base, ...'800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ')];
  })();
  const toHsl = (h) => { const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m; if (!d) return [0, 0, l]; const s = l > 0.5 ? d / (2 - M - m) : d / (M + m); const x = M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [x / 6, s, l]; };
  const fromHsl = ([h, s, l]) => { const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return (f(0) + f(8) + f(4)).toUpperCase(); };
  DE.tint = (hex, t) => { if (!t) return hex; const c = toHsl(hex); c[2] = t < 0 ? c[2] * (1 + t) : c[2] * (1 - t) + t; c[2] = Math.max(0, Math.min(1, c[2])); return fromHsl(c); };
  Object.assign(DE, { toHsl, fromHsl });

  class Styles {
    constructor(pkg, path, themePath) {
      this.pkg = pkg; this.path = path; this.cache = []; this.made = new Map(); this.dx = [];
      this.x = path && pkg.xml(path);
      this.theme = ['FFFFFF', '000000', 'EEECE1', '1F497D', '4F81BD', 'C0504D', '9BBB59', '8064A2', '4BACC6', 'F79646', '0000FF', '800080'];
      const t = themePath && pkg.xml(themePath), cs = t && t.getElementsByTagNameNS(A, 'clrScheme')[0];
      if (cs) { const v = (n) => { const e = kid(kid(cs, n), 'srgbClr') || kid(kid(cs, n), 'sysClr'); return e ? (e.getAttribute('lastClr') || e.getAttribute('val') || '000000').toUpperCase() : '000000'; }; this.theme = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].map(v); }
      const mf = t && t.getElementsByTagNameNS(A, 'minorFont')[0]; this.minor = (mf && kid(mf, 'latin') && kid(mf, 'latin').getAttribute('typeface')) || 'Calibri';
      const Mf = t && t.getElementsByTagNameNS(A, 'majorFont')[0]; this.major = (Mf && kid(Mf, 'latin') && kid(Mf, 'latin').getAttribute('typeface')) || 'Cambria';
      if (!this.x) { this.path = path || 'xl/styles.xml'; this.x = DE.parseXml(`<styleSheet xmlns="${S}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>`); this.fresh = true; }
      this.root = this.x.documentElement;
      this.load();
    }
    load() {
      const r = this.root;
      this.fmts = new Map(kids(kid(r, 'numFmts')).map((e) => [+e.getAttribute('numFmtId'), e.getAttribute('formatCode')]));
      const ix = kids(kid(kid(r, 'colors'), 'indexedColors')); this.pal = ix.length ? ix.map((e) => (e.getAttribute('rgb') || '').slice(-6)) : PAL;
      this.fonts = kids(kid(r, 'fonts')).map((e) => this.font(e)); this.fills = kids(kid(r, 'fills')).map((e) => this.fill(e)); this.borders = kids(kid(r, 'borders')).map((e) => this.border(e));
      this.xfs = kids(kid(r, 'cellXfs')); this.dxfs = kids(kid(r, 'dxfs'));
      this.base = this.fonts[0] || { name: 'Calibri', size: 11 };
    }
    color(e, dflt) {
      if (!e) return dflt || null;
      let h = null;
      if (e.hasAttribute('rgb')) h = e.getAttribute('rgb').slice(-6).toUpperCase();
      else if (e.hasAttribute('theme')) h = this.theme[+e.getAttribute('theme')] || '000000';
      else if (e.hasAttribute('indexed')) { const i = +e.getAttribute('indexed'); h = i === 64 ? '000000' : i === 65 ? 'FFFFFF' : this.pal[i] || PAL[i] || '000000'; } else return dflt || null;
      if (!/^[0-9A-F]{6}$/.test(h)) return dflt || null;
      return DE.tint(h, +e.getAttribute('tint') || 0);
    }
    font(e) { const g = (n) => kid(e, n), sc = g('scheme') && g('scheme').getAttribute('val'); const u = g('u'); return { name: sc === 'minor' ? this.minor : sc === 'major' ? this.major : (g('name') || g('rFont') || { getAttribute: () => null }).getAttribute('val') || undefined, size: g('sz') ? +g('sz').getAttribute('val') : undefined, bold: g('b') ? on(g('b')) : undefined, italic: g('i') ? on(g('i')) : undefined, strike: g('strike') ? on(g('strike')) : undefined, ul: u ? (u.getAttribute('val') || 'single') : undefined, color: this.color(g('color')) || undefined, vert: g('vertAlign') ? g('vertAlign').getAttribute('val') : undefined }; }
    fill(e, dxf) {
      const p = kid(e, 'patternFill');
      if (p) { const t = p.getAttribute('patternType'); if (t === 'none' || (!t && !dxf)) return null; const fg = this.color(kid(p, 'fgColor')), bg = this.color(kid(p, 'bgColor')); if (dxf) return bg || fg; if (t === 'solid') return fg || 'FFFFFF'; const k = { gray125: 0.125, gray0625: 0.0625, lightGray: 0.25, mediumGray: 0.5, darkGray: 0.75 }[t] ?? 0.35; return mix(bg || 'FFFFFF', fg || '000000', k); }
      const g = kid(e, 'gradientFill'); if (g) { const s = kids(g, 'stop'); return s.length ? this.color(kid(s[s.length - 1], 'color')) : null; }
      return null;
    }
    border(e) { const o = {}; for (const [n, alt] of [['left', 'start'], ['right', 'end'], ['top'], ['bottom']]) { const b = kid(e, n) || kid(e, alt); const s = b && b.getAttribute('style'); if (s && s !== 'none') o[n[0]] = { style: s, color: this.color(kid(b, 'color'), '000000') }; } const d = kid(e, 'diagonal'), ds = d && d.getAttribute('style'); if (ds && ds !== 'none') o.d = { style: ds, color: this.color(kid(d, 'color'), '000000'), up: e.getAttribute('diagonalUp') === '1', down: e.getAttribute('diagonalDown') === '1' }; return o; }
    align(a) { return a ? { h: a.getAttribute('horizontal') || undefined, v: a.getAttribute('vertical') || undefined, wrap: a.getAttribute('wrapText') === '1' || a.getAttribute('wrapText') === 'true', indent: +a.getAttribute('indent') || 0, rot: +a.getAttribute('textRotation') || 0, shrink: a.getAttribute('shrinkToFit') === '1' } : {}; }
    code(id) { return this.fmts.get(id) || DE.BUILTIN_FMT[id] || 'General'; }
    // Everything about one cell look.
    get(i) {
      i = i || 0;
      if (this.cache[i]) return this.cache[i];
      const x = this.xfs[i] || this.xfs[0];
      const s = x ? { font: this.fonts[+x.getAttribute('fontId') || 0] || this.base, fill: this.fills[+x.getAttribute('fillId') || 0] || null, border: this.borders[+x.getAttribute('borderId') || 0] || {}, fmt: this.code(+x.getAttribute('numFmtId') || 0), align: this.align(kid(x, 'alignment')), quote: x.getAttribute('quotePrefix') === '1' } : { font: this.base, fill: null, border: {}, fmt: 'General', align: {} };
      s.css = `${s.font.italic ? 'italic ' : ''}${s.font.bold ? '700 ' : ''}`; s.family = DE.cssFont(s.font.name);
      s.date = DE.isDateFormat(s.fmt);
      return (this.cache[i] = s);
    }
    dxf(i) { if (this.dx[i] !== undefined) return this.dx[i]; const d = this.dxfs[i]; return (this.dx[i] = d ? { font: kid(d, 'font') ? this.font(kid(d, 'font')) : null, fill: kid(d, 'fill') ? this.fill(kid(d, 'fill'), true) : null, border: kid(d, 'border') ? this.border(kid(d, 'border')) : null, fmt: kid(d, 'numFmt') ? kid(d, 'numFmt').getAttribute('formatCode') : null } : null); }

    list(name, before) {
      let e = kid(this.root, name);
      if (!e) { e = this.x.createElementNS(S, name); const order = ['numFmts', 'fonts', 'fills', 'borders', 'cellStyleXfs', 'cellXfs', 'cellStyles', 'dxfs', 'tableStyles', 'colors', 'extLst'], at = order.indexOf(name); this.root.insertBefore(e, kids(this.root).find((c) => order.indexOf(c.localName) > at) || null); }
      void before; return e;
    }
    add(name, xml) {
      const l = this.list(name), txt = xml.replace(/^<(\w+)/, `<$1 xmlns="${S}"`), e = this.x.importNode(DE.parseXml(txt).documentElement, true), same = new XMLSerializer().serializeToString(e), all = kids(l);
      const i = all.length < 3000 ? all.findIndex((x) => new XMLSerializer().serializeToString(x) === same) : -1;
      if (i >= 0) return i;
      l.append(e); l.setAttribute('count', all.length + 1); this.changed = true;
      return all.length;
    }
    fmtId(code) {
      for (const k in DE.BUILTIN_FMT) if (DE.BUILTIN_FMT[k] === code && !this.fmts.has(+k) && ![14, 22, 27, 30, 36].includes(+k)) return +k;
      if (code === DE.shortDate) return 14;
      for (const [k, c] of this.fmts) if (c === code) return k;
      const id = Math.max(163, ...this.fmts.keys()) + 1, l = this.list('numFmts'), e = this.x.createElementNS(S, 'numFmt');
      e.setAttribute('numFmtId', id); e.setAttribute('formatCode', code); l.append(e); l.setAttribute('count', kids(l).length); this.fmts.set(id, code); this.changed = true;
      return id;
    }
    // Gives the number of a look that is the old one plus the changes.
    change(i, ch) {
      i = i || 0;
      const key = i + JSON.stringify(ch);
      if (this.made.has(key)) return this.made.get(key);
      if (!this.xfs.length || !kids(kid(this.root, 'fonts')).length || !kids(kid(this.root, 'fills')).length || !kids(kid(this.root, 'borders')).length) this.seed();
      const old = this.xfs[i] || this.xfs[0], x = old.cloneNode(true);
      if (ch.font) {
        const l = kids(kid(this.root, 'fonts')), f = (l[+x.getAttribute('fontId') || 0] || l[0]).cloneNode(true), order = ['b', 'i', 'strike', 'condense', 'extend', 'outline', 'shadow', 'u', 'vertAlign', 'sz', 'color', 'name', 'family', 'charset', 'scheme'];
        const set = (n, v) => { const o = kid(f, n); if (o) o.remove(); if (v === null) return; const e = this.x.createElementNS(S, n); for (const k in v) e.setAttribute(k, v[k]); f.insertBefore(e, kids(f).find((c) => order.indexOf(c.localName) > order.indexOf(n)) || null); };
        const c = ch.font;
        if ('bold' in c) set('b', c.bold ? {} : null); if ('italic' in c) set('i', c.italic ? {} : null); if ('strike' in c) set('strike', c.strike ? {} : null); if ('ul' in c) set('u', c.ul ? {} : null); if ('size' in c) set('sz', { val: c.size }); if ('color' in c) set('color', c.color ? { rgb: 'FF' + c.color } : null); if ('name' in c) { set('name', { val: c.name }); set('scheme', null); set('family', null); } if ('vert' in c) set('vertAlign', c.vert ? { val: c.vert } : null);
        x.setAttribute('fontId', this.push('fonts', f)); x.setAttribute('applyFont', 1);
      }
      if ('fill' in ch) { x.setAttribute('fillId', ch.fill ? this.add('fills', `<fill><patternFill patternType="solid"><fgColor rgb="FF${ch.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0); x.setAttribute('applyFill', 1); }
      if (ch.border) {
        const l = kids(kid(this.root, 'borders')), b = (l[+x.getAttribute('borderId') || 0] || l[0]).cloneNode(true);
        for (const [k, n] of [['l', 'left'], ['r', 'right'], ['t', 'top'], ['b', 'bottom']]) if (k in ch.border) { let e = kid(b, n); if (!e) { e = this.x.createElementNS(S, n); b.insertBefore(e, kids(b).find((c) => ['left', 'right', 'top', 'bottom', 'diagonal'].indexOf(c.localName) > ['left', 'right', 'top', 'bottom'].indexOf(n)) || null); } e.textContent = ''; const v = ch.border[k]; if (v) { e.setAttribute('style', v.style || 'thin'); const c = this.x.createElementNS(S, 'color'); c.setAttribute('rgb', 'FF' + (v.color || '000000')); e.append(c); } else e.removeAttribute('style'); }
        x.setAttribute('borderId', this.push('borders', b)); x.setAttribute('applyBorder', 1);
      }
      if ('fmt' in ch) { x.setAttribute('numFmtId', this.fmtId(ch.fmt)); x.setAttribute('applyNumberFormat', 1); }
      if (ch.align) { let a = kid(x, 'alignment'); if (!a) { a = this.x.createElementNS(S, 'alignment'); x.prepend(a); } const N = { h: 'horizontal', v: 'vertical', wrap: 'wrapText', indent: 'indent', rot: 'textRotation' }; for (const k in ch.align) { const v = ch.align[k]; if (v == null || v === false || v === 0) a.removeAttribute(N[k]); else a.setAttribute(N[k], v === true ? 1 : v); } x.setAttribute('applyAlignment', 1); }
      if ('quote' in ch) { if (ch.quote) x.setAttribute('quotePrefix', 1); else x.removeAttribute('quotePrefix'); }
      const same = new XMLSerializer().serializeToString(x); let j = this.xfs.findIndex((e) => (e._s || (e._s = new XMLSerializer().serializeToString(e))) === same);
      if (j < 0) { const l = kid(this.root, 'cellXfs'); l.append(x); j = this.xfs.push(x) - 1; l.setAttribute('count', this.xfs.length); this.changed = true; }
      this.made.set(key, j);
      return j;
    }
    // Some programs leave the list of looks empty. The plain look is added so that others can build on it.
    seed() {
      const put = (n, x) => { if (!kids(this.list(n)).length) { this.list(n).append(...[...DE.parseXml(`<a xmlns="${S}">${x}</a>`).documentElement.childNodes].map((e) => this.x.importNode(e, true))); this.list(n).setAttribute('count', kids(this.list(n)).length); } };
      put('fonts', '<font><sz val="11"/><name val="Calibri"/></font>'); put('fills', '<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'); put('borders', '<border><left/><right/><top/><bottom/><diagonal/></border>'); put('cellXfs', '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>');
      this.xfs = kids(kid(this.root, 'cellXfs')); this.fonts = kids(kid(this.root, 'fonts')).map((e) => this.font(e)); this.borders = kids(kid(this.root, 'borders')).map((e) => this.border(e)); this.fills = kids(kid(this.root, 'fills')).map((e) => this.fill(e)); this.changed = true;
    }
    push(name, el) { const l = kid(this.root, name), s = new XMLSerializer().serializeToString(el), all = kids(l); let i = all.findIndex((e) => new XMLSerializer().serializeToString(e) === s); if (i < 0) { l.append(el); i = all.length; l.setAttribute('count', i + 1); this.changed = true; if (name === 'fonts') this.fonts.push(this.font(el)); else this.borders.push(this.border(el)); } return i; }
    addDxf(xml) { const i = this.add('dxfs', xml); this.dxfs = kids(kid(this.root, 'dxfs')); this.dx.length = 0; return i; }
  }
  const mix = (a, b, k) => [0, 2, 4].map((i) => Math.round(parseInt(a.substr(i, 2), 16) * (1 - k) + parseInt(b.substr(i, 2), 16) * k).toString(16).padStart(2, '0')).join('').toUpperCase();
  DE.mix = mix;
  const fixFill = Styles.prototype.change;
  Styles.prototype.change = function (i, ch) { const j = fixFill.call(this, i, ch); if (this.fills.length !== kids(kid(this.root, 'fills')).length) this.fills = kids(kid(this.root, 'fills')).map((e) => this.fill(e)); return j; };
  DE.Styles = Styles;
})();
