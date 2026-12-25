// The opened Word file: its parts, styles, list numbering and page setup.
(function () {
  const DE = window.DE;
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const XMLNS = 'http://www.w3.org/2000/xmlns/';
  const NS = (DE.NS = { W, R, PR, CT, A });

  // ---- small XML helpers ----
  const kids = (el, name) => {
    const out = [];
    if (el) for (let c = el.firstElementChild; c; c = c.nextElementSibling)
      if (c.namespaceURI === W && (!name || c.localName === name)) out.push(c);
    return out;
  };
  const kid = (el, name) => {
    if (el) for (let c = el.firstElementChild; c; c = c.nextElementSibling)
      if (c.namespaceURI === W && c.localName === name) return c;
    return null;
  };
  const at = (el, name) => (el ? el.getAttributeNS(W, name) : null);
  const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : null; };
  const isOn = (el) => !!el && !['0', 'false', 'off'].includes(at(el, 'val') || '1');
  function mk(doc, name, attrs, ...children) {
    const el = doc.createElementNS(W, 'w:' + name);
    if (attrs) for (const k in attrs) if (attrs[k] != null) el.setAttributeNS(W, 'w:' + k, attrs[k]);
    el.append(...children);
    return el;
  }
  function parseXml(text) {
    const d = new DOMParser().parseFromString(text.replace(/^\uFEFF/, ''), 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('This file is damaged and could not be read.');
    return d;
  }
  function toXml(doc) {
    const s = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, '');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s;
  }
  Object.assign(DE, { kids, kid, at, num, isOn, mk, parseXml, toXml });

  // ---- values shared by reading, showing and saving ----
  const px = (DE.px = (twips) => Math.round((twips / 15) * 100) / 100);
  const HEX = /^[0-9a-f]{6}$/i;
  const HIGHLIGHT = (DE.HIGHLIGHT = {
    yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000',
    darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000',
    darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff', none: 'transparent',
  });

  // No fonts ship with the app. If a computer lacks a font, a freely available
  // font with similar letter widths is used when it is installed.
  const SUBST = {
    calibri: 'Carlito', 'calibri light': 'Carlito', cambria: 'Caladea', 'times new roman': 'Liberation Serif',
    arial: 'Liberation Sans', helvetica: 'Liberation Sans', 'courier new': 'Liberation Mono', aptos: 'Carlito',
    'aptos display': 'Carlito', georgia: 'Gelasio',
  };
  const LINE = { calibri: 1.22, 'calibri light': 1.22, cambria: 1.17, 'times new roman': 1.15, arial: 1.15, aptos: 1.22, 'courier new': 1.13, georgia: 1.14, verdana: 1.22 };
  const SERIF = /times|cambria|georgia|garamond|serif|roman|book|palatino|minion|caslon|song|ming|mincho|batang/i;
  const MONO = /courier|consolas|mono|menlo|typewriter/i;
  const cleanFont = (n) => String(n || '').replace(/["'\\;{}<>()]/g, '').slice(0, 80).trim();
  DE.cssFont = (name, east) => {
    const n = cleanFont(name);
    const list = [];
    if (n) list.push(n);
    if (SUBST[n.toLowerCase()]) list.push(SUBST[n.toLowerCase()]);
    const e = cleanFont(east);
    if (e && e !== n) list.push(e);
    const generic = MONO.test(n) ? 'monospace' : SERIF.test(n) && !/sans/i.test(n) ? 'serif' : 'sans-serif';
    return list.map((x) => `"${x}"`).concat(generic).join(', ');
  };
  const lineFactor = (font) => LINE[String(font || '').toLowerCase()] || 1.18;
  DE.lineCss = (line, font) => {
    if (!line) return '';
    const [v, rule] = String(line).split('/');
    const n = num(v);
    if (!n || n < 0) return '';
    if (rule === 'exact' || rule === 'atLeast') return px(n) + 'px';
    return String(Math.round((n / 240) * lineFactor(font) * 1000) / 1000);
  };

  function borderCss(b, none) {
    if (!b) return '';
    const val = at(b, 'val');
    if (!val || val === 'nil' || val === 'none') return none || 'none';
    const w = Math.max(1, Math.round(((num(at(b, 'sz')) || 4) / 8) * (4 / 3) * 10) / 10);
    const c = at(b, 'color');
    const style = /^dash|dotDash/i.test(val) ? 'dashed' : /^dot/i.test(val) ? 'dotted' : /double|thinThick|thickThin/i.test(val) ? 'double' : 'solid';
    return `${style === 'double' ? Math.max(3, w) : w}px ${style} ${HEX.test(c) ? '#' + c : '#000'}`;
  }
  const shadeCss = (el) => {
    const s = kid(el, 'shd');
    if (!s) return '';
    const f = at(s, 'fill');
    if (HEX.test(f)) return '#' + f;
    if (at(s, 'val') === 'solid' && HEX.test(at(s, 'color'))) return '#' + at(s, 'color');
    return '';
  };
  Object.assign(DE, { borderCss, shadeCss });

  class DocFile {
    static async open(buffer, name) {
      const zip = await DE.openZip(buffer);
      const d = new DocFile();
      d.zip = zip; d.name = name || 'Document.docx'; d.parts = new Map(); d.touched = new Set(); d.urls = [];
      const root = await zip.text('_rels/.rels');
      if (!root) throw new Error('This does not look like a Word .docx file.');
      let main = null;
      for (const r of parseXml(root).getElementsByTagNameNS(PR, 'Relationship'))
        if (/\/officeDocument$/.test(r.getAttribute('Type'))) {
          main = r.getAttribute('Target').replace(/^\//, '');
        }
      if (!main || !zip.has(main)) throw new Error('This does not look like a Word .docx file.');
      d.main = main;
      d.xml = parseXml(await zip.text(main));
      const rootNs = d.xml.documentElement.namespaceURI;
      if (rootNs !== W) throw new Error(/spreadsheet|presentation/.test(rootNs || '') ? 'This is not a Word file. Only .docx files can be opened for now.' : 'This does not look like a Word .docx file.');
      d.body = kid(d.xml.documentElement, 'body');
      if (!d.body) throw new Error('This file is damaged and could not be read.');
      d.dir = main.includes('/') ? main.slice(0, main.lastIndexOf('/') + 1) : '';
      d.rels = await d.loadRels(main);
      d.types = await d.part('[Content_Types].xml');
      if (!d.types) throw new Error('This file is damaged and could not be read.');
      for (const [key, kind] of [['styles', 'styles'], ['numbering', 'numbering'], ['footnotes', 'footnotes'], ['endnotes', 'endnotes'], ['comments', 'comments'], ['theme', 'theme'], ['settings', 'settings']]) {
        const p = d.relTarget(kind);
        d[key + 'Path'] = p;
        try { d[key] = p ? await d.part(p) : null; } catch (e) { d[key] = null; d[key + 'Path'] = null; }
      }
      for (const k of ['commentsExtended', 'commentsIds']) { const p = d.relTarget(k); d[k + 'Path'] = p; try { d[k] = p ? await d.part(p) : null; } catch (e) { d[k] = null; } }
      d.relMaps = new Map([[main, d.rels]]);
      await d.loadHeaders();
      for (const k of ['footnotes', 'endnotes']) if (d[k + 'Path']) d.relMaps.set(d[k + 'Path'], await d.loadRels(d[k + 'Path']));
      await d.loadDrawings();
      await d.loadMedia();
      d.readTheme(); d.readStyles(); d.readNumbering(); d.readSection();
      return d;
    }

    async part(path) {
      if (this.parts.has(path)) return this.parts.get(path);
      const t = await this.zip.text(path);
      if (t == null) return null;
      const x = parseXml(t);
      this.parts.set(path, x);
      return x;
    }
    relPath(path) { const i = path.lastIndexOf('/'); return path.slice(0, i + 1) + '_rels/' + path.slice(i + 1) + '.rels'; }
    async loadRels(path) {
      const file = this.relPath(path), map = new Map();
      const x = await this.part(file);
      const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
      if (x) for (const r of x.getElementsByTagNameNS(PR, 'Relationship')) {
        const external = r.getAttribute('TargetMode') === 'External';
        let target = r.getAttribute('Target') || '';
        if (!external) target = new URL(target, 'http://x/' + dir).pathname.slice(1);
        try { if (!external) target = decodeURIComponent(target); } catch (e) { /* keep as is */ }
        map.set(r.getAttribute('Id'), { type: (r.getAttribute('Type') || '').split('/').pop(), target, external });
      }
      return map;
    }
    relTarget(type) { for (const r of this.rels.values()) if (r.type === type && !r.external && this.zip.has(r.target)) return r.target; return null; }

    // Adds a link from the document to another part (or to a web address).
    // "here" is the header, footer or note being edited; otherwise the main text.
    addRel(type, target, external, path, fullType) {
      path = path || this.here || this.main;
      if (!this.relMaps.has(path)) this.relMaps.set(path, new Map());
      const rels = this.relMaps.get(path);
      for (const [id, r] of rels) if (r.type === type && r.target === target && !!r.external === !!external) return id;
      let n = 1;
      while (rels.has('rId' + n)) n++;
      const id = 'rId' + n, file = this.relPath(path);
      let x = this.parts.get(file);
      if (!x) { x = parseXml(`<Relationships xmlns="${PR}"/>`); this.parts.set(file, x); }
      const el = x.createElementNS(PR, 'Relationship');
      el.setAttribute('Id', id);
      el.setAttribute('Type', fullType || `${R}/${type}`);
      el.setAttribute('Target', external ? target : target.startsWith(this.dir) ? target.slice(this.dir.length) : '/' + target);
      if (external) el.setAttribute('TargetMode', 'External');
      x.documentElement.append(el);
      rels.set(id, { type, target, external: !!external });
      this.touched.add(file);
      return id;
    }
    addType(kind, key, type) {
      const x = this.types, attr = kind === 'Default' ? 'Extension' : 'PartName';
      for (const e of x.getElementsByTagNameNS(CT, kind)) if (e.getAttribute(attr).toLowerCase() === key.toLowerCase()) return;
      const el = x.createElementNS(CT, kind);
      el.setAttribute(attr, key); el.setAttribute('ContentType', type);
      if (kind === 'Default') x.documentElement.prepend(el); else x.documentElement.append(el);
      this.touched.add('[Content_Types].xml');
    }
    addPart(key, file, xml, o = {}) {
      const path = this.dir + file;
      this[key] = parseXml(xml); this[key + 'Path'] = path;
      this.parts.set(path, this[key]); this.touched.add(path);
      this.zip.set(path, xml);
      this.addRel(o.rel || key, path, false, this.main, o.fullType);
      this.addType('Override', '/' + path, `application/vnd.openxmlformats-officedocument.wordprocessingml.${o.rel || key}+xml`);
      return path;
    }

    // ---- pictures ----
    async loadMedia() {
      this.media = new Map();
      this.byTarget = new Map(); // picture file -> address the browser can show
      for (const [path, rels] of this.relMaps) for (const [id, r] of rels) {
        if (r.type !== 'image' || r.external) continue;
        if (this.byTarget.has(r.target)) { this.media.set(path + '|' + id, this.byTarget.get(r.target)); continue; }
        const ext = r.target.split('.').pop().toLowerCase();
        const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' }[ext];
        let bytes = null;
        if (mime) try { bytes = await this.zip.bytes(r.target); } catch (e) { /* shown as a placeholder */ }
        if (bytes) { const u = this.url(new Blob([bytes], { type: mime })); this.byTarget.set(r.target, u); this.media.set(path + '|' + id, u); }
      }
    }
    // Charts and diagrams live in their own parts. They are read once so that they can be drawn.
    async loadDrawings() {
      const todo = [...this.relMaps.values()].flatMap((m) => [...m.values()]);
      for (const r of todo) if (/^(chart|diagramData|diagramDrawing)$/.test(r.type) && !r.external && !this.parts.has(r.target)) {
        try { if (await this.part(r.target)) this.relMaps.set(r.target, await this.loadRels(r.target)); } catch (e) { /* shown as a placeholder */ }
      }
    }
    url(blob) { const u = URL.createObjectURL(blob); this.urls.push(u); return u; }
    mediaUrl(id, path) { return this.media.get((path || this.here || this.main) + '|' + id) || null; }
    addImage(bytes, ext, mime) {
      let n = 1;
      while (this.zip.has(`${this.dir}media/image${n}.${ext}`)) n++;
      const path = `${this.dir}media/image${n}.${ext}`;
      this.zip.set(path, bytes);
      this.addType('Default', ext, mime);
      const id = this.addRel('image', path);
      this.media.set((this.here || this.main) + '|' + id, this.url(new Blob([bytes], { type: mime })));
      return id;
    }
    close() { this.urls.forEach((u) => URL.revokeObjectURL(u)); }

    async loadHeaders() {
      this.hf = new Map();
      for (const [id, r] of this.rels) if ((r.type === 'header' || r.type === 'footer') && !r.external) {
        try {
          const xml = await this.part(r.target);
          if (xml) { const rels = await this.loadRels(r.target); this.relMaps.set(r.target, rels); this.hf.set(id, { path: r.target, xml, rels }); }
        } catch (e) { /* a damaged header is kept in the file but not shown */ }
      }
    }

    // ---- fonts, styles ----
    readTheme() {
      this.fonts = { major: 'Cambria', minor: 'Calibri' };
      if (!this.theme) return;
      for (const k of ['major', 'minor']) {
        const f = this.theme.getElementsByTagNameNS(A, k + 'Font')[0];
        const l = f && f.getElementsByTagNameNS(A, 'latin')[0];
        if (l && l.getAttribute('typeface')) this.fonts[k] = l.getAttribute('typeface');
      }
    }
    fontName(rFonts) {
      if (!rFonts) return null;
      const t = at(rFonts, 'asciiTheme') || at(rFonts, 'hAnsiTheme');
      if (t) return t.startsWith('major') ? this.fonts.major : this.fonts.minor;
      return at(rFonts, 'ascii') || at(rFonts, 'hAnsi') || null;
    }

    // Reads the run (text) settings we understand.
    runProps(rPr) {
      const p = {};
      if (!rPr) return p;
      for (const e of kids(rPr)) switch (e.localName) {
        case 'rFonts': { const f = this.fontName(e); if (f) p.font = f; if (at(e, 'eastAsia')) p.east = at(e, 'eastAsia'); break; }
        case 'b': p.bold = isOn(e); break;
        case 'i': p.italic = isOn(e); break;
        case 'strike': case 'dstrike': p.strike = isOn(e); break;
        case 'caps': p.caps = isOn(e); break;
        case 'smallCaps': p.smallCaps = isOn(e); break;
        case 'vanish': p.hidden = isOn(e); break;
        case 'u': p.ul = at(e, 'val') || 'single'; break;
        case 'color': { const c = at(e, 'val'); p.color = HEX.test(c) ? c.toUpperCase() : 'auto'; break; }
        case 'sz': { const n = num(at(e, 'val')); if (n) p.size = n / 2; break; }
        case 'highlight': p.hl = at(e, 'val'); break;
        case 'vertAlign': p.vert = at(e, 'val'); break;
        case 'spacing': { const n = num(at(e, 'val')); if (n != null) p.track = n; break; }
        case 'position': { const n = num(at(e, 'val')); if (n) p.raise = n / 2; break; }
        case 'shd': { const s = shadeCss(rPr); if (s) p.shade = s; break; }
      }
      return p;
    }
    // Reads the paragraph settings we understand.
    paraProps(pPr) {
      const p = {};
      if (!pPr) return p;
      for (const e of kids(pPr)) switch (e.localName) {
        case 'jc': p.align = { start: 'left', end: 'right', both: 'justify', distribute: 'justify' }[at(e, 'val')] || (['left', 'center', 'right'].includes(at(e, 'val')) ? at(e, 'val') : 'left'); break;
        case 'ind': {
          const l = num(at(e, 'left') ?? at(e, 'start')), r = num(at(e, 'right') ?? at(e, 'end')), h = num(at(e, 'hanging')), f = num(at(e, 'firstLine'));
          if (l != null) p.indL = l; if (r != null) p.indR = r;
          if (h != null) p.indF = -h; else if (f != null) p.indF = f;
          break;
        }
        case 'spacing': {
          const b = num(at(e, 'before')), a = num(at(e, 'after')), l = num(at(e, 'line'));
          if (at(e, 'beforeAutospacing') && isOnVal(at(e, 'beforeAutospacing'))) p.before = 280; else if (b != null) p.before = b;
          if (at(e, 'afterAutospacing') && isOnVal(at(e, 'afterAutospacing'))) p.after = 280; else if (a != null) p.after = a;
          if (l != null) p.line = l + '/' + (at(e, 'lineRule') || 'auto');
          break;
        }
        case 'numPr': {
          const id = kid(e, 'numId'), lv = kid(e, 'ilvl');
          if (id) p.numId = at(id, 'val');
          if (lv) p.ilvl = num(at(lv, 'val')) || 0;
          break;
        }
        case 'pageBreakBefore': p.pbb = isOn(e); break;
        case 'keepNext': p.keepNext = isOn(e); break;
        case 'contextualSpacing': p.ctx = isOn(e); break;
        case 'outlineLvl': { const n = num(at(e, 'val')); if (n != null && n < 9) p.outline = n; break; }
      }
      return p;
    }
    // Borders, shading: not editable, but shown.
    paraExtraCss(pPr) {
      let css = '';
      const b = kid(pPr, 'pBdr');
      if (b) for (const s of ['top', 'left', 'bottom', 'right']) {
        const e = kid(b, s);
        if (e) css += `border-${s}:${borderCss(e)};padding-${s}:${((num(at(e, 'space')) || 0) * 4) / 3}px;`;
      }
      const sh = shadeCss(pPr);
      if (sh) css += `background:${sh};`;
      return css;
    }

    readStyles() {
      this.styleMap = new Map(); this.defP = ''; this.defaults = { p: {}, r: { font: 'Times New Roman', size: 10 } };
      this.styleCache = new Map();
      if (!this.styles) return;
      const dd = kid(this.styles.documentElement, 'docDefaults');
      if (dd) {
        Object.assign(this.defaults.r, this.runProps(kid(kid(dd, 'rPrDefault'), 'rPr')));
        this.defaults.p = this.paraProps(kid(kid(dd, 'pPrDefault'), 'pPr'));
      }
      for (const s of kids(this.styles.documentElement, 'style')) {
        const id = at(s, 'styleId');
        if (!id) continue;
        const type = at(s, 'type') || 'paragraph';
        this.styleMap.set(id, {
          id, type, el: s, name: at(kid(s, 'name'), 'val') || id, base: at(kid(s, 'basedOn'), 'val'), next: at(kid(s, 'next'), 'val'),
          q: !!kid(s, 'qFormat'), hidden: isOn(kid(s, 'semiHidden')),
        });
        if (type === 'paragraph' && ['1', 'true', 'on'].includes(at(s, 'default'))) this.defP = id;
      }
    }
    chain(id) {
      const out = [], seen = new Set();
      while (id && this.styleMap.has(id) && !seen.has(id)) { seen.add(id); out.unshift(this.styleMap.get(id)); id = this.styleMap.get(id).base; }
      return out;
    }
    // All settings a style gives, including the styles it is based on.
    resolve(id) {
      id = id || this.defP;
      if (this.styleCache.has(id)) return this.styleCache.get(id);
      const p = {}, r = {}; let extra = '';
      for (const s of this.chain(id)) {
        const pPr = kid(s.el, 'pPr');
        const own = this.paraProps(pPr);
        if (own.numId && own.ilvl == null) own.ilvl = this.levelForStyle(own.numId, s.id);
        Object.assign(p, own);
        if (own.indL != null || own.indF != null) p.ownInd = own.numId ? 'same' : 'later';
        Object.assign(r, this.runProps(kid(s.el, 'rPr')));
        extra += this.paraExtraCss(pPr);
      }
      const res = { p, r, extra };
      this.styleCache.set(id, res);
      return res;
    }
    levelForStyle(numId, styleId) {
      const n = this.nums && this.nums.get(String(numId));
      const a = n && this.abs.get(n.abs);
      if (a) for (const [i, l] of a.levels) if (l.pStyle === styleId) return i;
      return 0;
    }
    styleByName(name) {
      const low = name.toLowerCase();
      for (const s of this.styleMap.values()) if (s.type === 'paragraph' && s.name.toLowerCase() === low) return s;
      return null;
    }
    // Creates one of the basic heading styles if the file does not have it.
    ensureStyle(name) {
      const have = this.styleByName(name);
      if (have) return have.id;
      if (!this.styles) this.addPart('styles', 'styles.xml', `<w:styles xmlns:w="${W}"/>`);
      const D = this.styles, lvl = /^heading (\d)$/.exec(name);
      const id = name.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/ /g, '');
      const size = lvl ? [16, 13, 12, 11, 11, 11][lvl[1] - 1] || 11 : name === 'Title' ? 26 : null;
      const el = mk(D, 'style', { type: 'paragraph', styleId: id }, mk(D, 'name', { val: name }));
      if (name === 'Normal') el.setAttributeNS(W, 'w:default', '1');
      else {
        if (this.defP) el.append(mk(D, 'basedOn', { val: this.defP }), mk(D, 'next', { val: this.defP }));
      }
      el.append(mk(D, 'qFormat'));
      if (name === 'List Paragraph') el.append(mk(D, 'pPr', null, mk(D, 'ind', { left: 720 }), mk(D, 'contextualSpacing')));
      if (size) {
        const pPr = mk(D, 'pPr', null, mk(D, 'keepNext'), mk(D, 'keepLines'), mk(D, 'spacing', { before: lvl ? 240 : 0, after: lvl ? 80 : 160 }));
        if (lvl) pPr.append(mk(D, 'outlineLvl', { val: lvl[1] - 1 }));
        const rPr = mk(D, 'rPr');
        if (lvl) rPr.append(mk(D, 'b'));
        rPr.append(mk(D, 'sz', { val: size * 2 }), mk(D, 'szCs', { val: size * 2 }));
        el.append(pPr, rPr);
      }
      D.documentElement.append(el);
      this.touched.add(this.stylesPath);
      const nums = this.styleCache; nums.clear();
      const keep = this.defP;
      this.readStyles();
      if (!this.defP) this.defP = keep;
      if (this.onStyles) this.onStyles();
      return id;
    }

    // ---- lists ----
    readNumbering() {
      this.abs = new Map(); this.nums = new Map();
      if (!this.numbering) return;
      const root = this.numbering.documentElement;
      const level = (l) => ({
        start: num(at(kid(l, 'start'), 'val')) ?? 1, fmt: at(kid(l, 'numFmt'), 'val') || (l.getElementsByTagNameNS(W, 'numFmt')[0] ? at(l.getElementsByTagNameNS(W, 'numFmt')[0], 'val') : 'decimal'),
        text: at(kid(l, 'lvlText'), 'val') ?? '', suff: at(kid(l, 'suff'), 'val') || 'tab', pStyle: at(kid(l, 'pStyle'), 'val'),
        restart: num(at(kid(l, 'lvlRestart'), 'val')), legal: isOn(kid(l, 'isLgl')),
        p: this.paraProps(kid(l, 'pPr')), r: this.runProps(kid(l, 'rPr')), sym: at(kid(kid(l, 'rPr'), 'rFonts'), 'ascii') || '',
      });
      for (const a of kids(root, 'abstractNum')) {
        const levels = new Map();
        for (const l of kids(a, 'lvl')) levels.set(num(at(l, 'ilvl')) || 0, level(l));
        this.abs.set(at(a, 'abstractNumId'), { levels, link: at(kid(a, 'numStyleLink'), 'val') });
      }
      for (const n of kids(root, 'num')) {
        const over = new Map();
        for (const o of kids(n, 'lvlOverride')) {
          const l = kid(o, 'lvl');
          over.set(num(at(o, 'ilvl')) || 0, { start: num(at(kid(o, 'startOverride'), 'val')), level: l ? level(l) : null });
        }
        this.nums.set(at(n, 'numId'), { abs: at(kid(n, 'abstractNumId'), 'val'), over });
      }
      for (const a of this.abs.values()) if (a.link && !a.levels.size) {
        const st = this.styleMap.get(a.link);
        const n = st && this.nums.get(at(kid(kid(kid(st.el, 'pPr'), 'numPr'), 'numId'), 'val'));
        const t = n && this.abs.get(n.abs);
        if (t) a.levels = t.levels;
      }
      this.styleCache.clear();
    }
    level(numId, ilvl) {
      const n = this.nums.get(String(numId));
      if (!n) return null;
      const o = n.over.get(ilvl || 0);
      if (o && o.level) return o.level;
      const a = this.abs.get(n.abs);
      return (a && a.levels.get(ilvl || 0)) || null;
    }
    // The list a paragraph belongs to, from its own settings or its style.
    listOf(attrs) {
      const s = this.resolve(attrs.style).p;
      let id = attrs.numId, fromStyle = false;
      if (id == null) { id = s.numId; fromStyle = true; }
      if (id == null || id === '0') return null;
      const ilvl = attrs.ilvl ?? s.ilvl ?? 0;
      const lvl = this.level(id, ilvl);
      return lvl ? { numId: String(id), ilvl, lvl, fromStyle } : null;
    }
    // Starts a fresh bullet or numbered list and returns its id.
    makeList(kind) {
      if (!this.numbering) { this.addPart('numbering', 'numbering.xml', `<w:numbering xmlns:w="${W}"/>`); }
      const D = this.numbering, root = D.documentElement;
      const next = (ids) => { let n = 1; while (ids.has(String(n))) n++; return String(n); };
      const absId = next(this.abs), numId = next(this.nums);
      const a = mk(D, 'abstractNum', { abstractNumId: absId }, mk(D, 'multiLevelType', { val: 'hybridMultilevel' }));
      const fmts = ['decimal', 'lowerLetter', 'lowerRoman'], dots = ['\u2022', '\u25e6', '\u25aa'];
      for (let i = 0; i < 9; i++) a.append(mk(D, 'lvl', { ilvl: i }, mk(D, 'start', { val: 1 }), mk(D, 'numFmt', { val: kind === 'bullet' ? 'bullet' : fmts[i % 3] }),
        mk(D, 'lvlText', { val: kind === 'bullet' ? dots[i % 3] : `%${i + 1}.` }), mk(D, 'lvlJc', { val: 'left' }),
        mk(D, 'pPr', null, mk(D, 'ind', { left: 720 * (i + 1), hanging: 360 }))));
      const firstNum = kid(root, 'num');
      root.insertBefore(a, firstNum || kids(root).find((e) => e.localName === 'numIdMacAtCleanup') || null);
      root.insertBefore(mk(D, 'num', { numId }, mk(D, 'abstractNumId', { val: absId })), kids(root).find((e) => e.localName === 'numIdMacAtCleanup') || null);
      this.touched.add(this.numberingPath);
      this.readNumbering();
      return numId;
    }

    // ---- page size, margins, headers and footers ----
    // Each section of a document can have its own page setup.
    readSect(s) {
      const g = kid(s, 'pgSz'), m = kid(s, 'pgMar'), c = kid(s, 'cols'), n = kid(s, 'pgNumType');
      const v = (e, k, d) => num(at(e, k)) ?? d;
      const p = {
        w: v(g, 'w', 11906), h: v(g, 'h', 16838), top: Math.abs(v(m, 'top', 1440)), bottom: Math.abs(v(m, 'bottom', 1440)),
        left: v(m, 'left', 1440) + v(m, 'gutter', 0), right: v(m, 'right', 1440), header: v(m, 'header', 708), footer: v(m, 'footer', 708),
        titlePg: isOn(kid(s, 'titlePg')), refs: {}, start: num(at(n, 'start')), fmt: at(n, 'fmt') || 'decimal', type: at(kid(s, 'type'), 'val') || 'nextPage',
        cols: Math.max(1, num(at(c, 'num')) || kids(c, 'col').length || 1),
      };
      if (p.w - p.left - p.right < 1440) Object.assign(p, { left: 720, right: 720 });
      for (const k of ['header', 'footer']) for (const e of kids(s, k + 'Reference')) p.refs[k + '-' + (at(e, 'type') || 'default')] = e.getAttributeNS(R, 'id');
      return p;
    }
    // All sections of the document as it is now, including page setup changes made here.
    sectionList(doc) {
      const els = [];
      const walk = (n) => n.forEach((c) => { if (c.type.name === 'paragraph') { const e = c.attrs.ppr && kid(DE.Store.get(c.attrs.ppr), 'sectPr'); if (e) els.push(e); } else if (c.type.name === 'wrapper') walk(c); });
      walk(doc); els.push(doc.attrs.sect ? DE.Store.get(doc.attrs.sect) : this.sectPr);
      let refs = {};
      return els.map((e) => {
        const p = this.readSect(e);
        // A section without its own header uses the one from the section before it.
        refs = { ...refs, ...p.refs }; p.refs = refs; p.el = e;
        return p;
      });
    }
    readSection() {
      this.sectPr = kid(this.body, 'sectPr');
      this.page = this.readSect(this.sectPr);
      const set = this.settings && this.settings.documentElement;
      this.evenOdd = isOn(kid(set, 'evenAndOddHeaders'));
      this.tabStop = num(at(kid(set, 'defaultTabStop'), 'val')) || 720;
      this.noteFmt = { f: at(kid(kid(set, 'footnotePr'), 'numFmt'), 'val') || at(kid(kid(this.sectPr, 'footnotePr'), 'numFmt'), 'val') || 'decimal', e: at(kid(kid(set, 'endnotePr'), 'numFmt'), 'val') || at(kid(kid(this.sectPr, 'endnotePr'), 'numFmt'), 'val') || 'lowerRoman' };
    }

    // ---- comments and notes, shown in the side panel ----
    notes() {
      const text = (el) => kids(el, 'p').map((p) => [...p.getElementsByTagNameNS(W, 't')].map((t) => t.textContent).join('')).join('\n').trim();
      const out = { comments: [], footnotes: [], endnotes: [] };
      if (this.comments) for (const c of kids(this.comments.documentElement, 'comment'))
        out.comments.push({ id: at(c, 'id'), author: at(c, 'author') || 'Unknown', date: at(c, 'date') || '', text: text(c) });
      for (const k of ['footnote', 'endnote']) if (this[k + 's']) for (const c of kids(this[k + 's'].documentElement, k))
        if (!at(c, 'type') || at(c, 'type') === 'normal') out[k + 's'].push({ id: at(c, 'id'), text: text(c) });
      return out;
    }
  }
  const isOnVal = (v) => !['0', 'false', 'off'].includes(v);
  DE.DocFile = DocFile;

  // ---- list labels ----
  const roman = (n) => {
    let s = '';
    for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { s += r; n -= v; }
    return s;
  };
  const letters = (n) => (n < 1 ? '' : String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1));
  DE.formatNumber = (n, fmt) => {
    switch (fmt) {
      case 'lowerLetter': return letters(n);
      case 'upperLetter': return letters(n).toUpperCase();
      case 'lowerRoman': return roman(n);
      case 'upperRoman': return roman(n).toUpperCase();
      case 'decimalZero': return String(n).padStart(2, '0');
      case 'ordinal': { const t = n % 100, u = n % 10; return n + (t > 10 && t < 14 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'); }
      case 'none': return '';
      default: return String(n);
    }
  };
  // Symbol-type fonts store pictures in place of letters. These are the Unicode equivalents.
  const GREEK = { a: 'α', b: 'β', c: 'χ', d: 'δ', e: 'ε', f: 'φ', g: 'γ', h: 'η', i: 'ι', j: 'ϕ', k: 'κ', l: 'λ', m: 'μ', n: 'ν', o: 'ο', p: 'π', q: 'θ', r: 'ρ', s: 'σ', t: 'τ', u: 'υ', w: 'ω', x: 'ξ', y: 'ψ', z: 'ζ',
    A: 'Α', B: 'Β', C: 'Χ', D: 'Δ', E: 'Ε', F: 'Φ', G: 'Γ', H: 'Η', I: 'Ι', K: 'Κ', L: 'Λ', M: 'Μ', N: 'Ν', O: 'Ο', P: 'Π', Q: 'Θ', R: 'Ρ', S: 'Σ', T: 'Τ', U: 'Υ', W: 'Ω', X: 'Ξ', Y: 'Ψ', Z: 'Ζ' };
  const SYMBOL = { 0xa2: '′', 0xa3: '≤', 0xa5: '∞', 0xab: '↔', 0xac: '←', 0xad: '↑', 0xae: '→', 0xaf: '↓', 0xb0: '°', 0xb1: '±', 0xb2: '″', 0xb3: '≥', 0xb4: '×', 0xb5: '∝', 0xb6: '∂', 0xb7: '•', 0xb8: '÷', 0xb9: '≠', 0xba: '≡', 0xbb: '≈', 0xbc: '…', 0xc6: '∅', 0xc7: '∩', 0xc8: '∪', 0xce: '∈', 0xd1: '∇', 0xd6: '√', 0xd7: '⋅', 0xde: '⇒', 0xe5: '∑', 0xf2: '∫' };
  const WING = { 0xa7: '▪', 0xa8: '□', 0xd8: '➢', 0xfc: '✓', 0xfb: '✗', 0x76: '❖', 0x71: '❑', 0x6c: '●', 0x6e: '■', 0x6f: '□', 0xe0: '→', 0x9f: '•', 0xfe: '☑', 0x4a: '☺' };
  DE.symbolChar = (code, font) => {
    const c = code >= 0xf000 && code <= 0xf0ff ? code - 0xf000 : code;
    if (/wingdings|webdings/i.test(font)) return WING[c] || '•';
    if (/symbol/i.test(font)) return SYMBOL[c] || GREEK[String.fromCharCode(c)] || String.fromCharCode(c);
    return code >= 0xe000 && code <= 0xf8ff ? '•' : String.fromCodePoint(code);
  };
  // Walks the paragraphs in order and works out each list label.
  DE.Labels = class {
    constructor(doc) { this.d = doc; this.count = new Map(); this.used = new Set(); }
    next(attrs) {
      const l = this.d.listOf(attrs);
      if (!l) return null;
      const n = this.d.nums.get(l.numId);
      let c = this.count.get(n.abs);
      if (!c) this.count.set(n.abs, (c = []));
      if (!this.used.has(l.numId)) {
        this.used.add(l.numId);
        for (const [i, o] of n.over) if (o.start != null) c[i] = o.start - 1;
      }
      const start = (i) => { const x = this.d.level(l.numId, i); return x ? x.start : 1; };
      for (let i = 0; i < l.ilvl; i++) if (c[i] == null) c[i] = start(i);
      c[l.ilvl] = c[l.ilvl] == null ? start(l.ilvl) : c[l.ilvl] + 1;
      for (let i = l.ilvl + 1; i < 10; i++) { const x = this.d.level(l.numId, i); if (!(x && x.restart === 0)) c[i] = null; }
      let text;
      if (l.lvl.fmt === 'bullet') text = [...l.lvl.text].map((ch) => DE.symbolChar(ch.codePointAt(0), l.lvl.sym)).join('') || '•';
      else text = l.lvl.text.replace(/%(\d)/g, (_, k) => { const x = this.d.level(l.numId, k - 1); return DE.formatNumber(c[k - 1] ?? start(k - 1), l.lvl.legal ? 'decimal' : x ? x.fmt : 'decimal'); });
      return { text, ...l };
    }
  };
})();
