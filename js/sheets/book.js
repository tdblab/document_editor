// A workbook in memory: reads .xlsx and .csv files, holds the cells, and writes changes back.
(function () {
  const DE = window.DE, { NS, xKid: kid, xKids: kids, MAXR, MAXC } = DE;
  const S = NS.S, R = NS.R;

  const ent = (s) => {
    if (s.includes('&')) s = s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[n] ?? m));
    if (s.includes('_x')) s = s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    return s.includes('\r') ? s.replace(/\r\n?/g, '\n') : s;
  };
  const esc = (s) => { s = String(s); if (/[&<>]/.test(s)) s = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); if (/_x[0-9A-Fa-f]{4}_/.test(s)) s = s.replace(/_(x[0-9A-Fa-f]{4}_)/g, '_x005F_$1'); return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, (c) => `_x${c.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase()}_`).replace(/\r/g, '&#13;'); };
  const escA = (s) => esc(s).replace(/"/g, '&quot;');
  const attr = (tag, n) => { const k = tag.indexOf(' ' + n + '="'); if (k < 0) { const q = tag.indexOf(' ' + n + "='"); if (q < 0) return null; const a = q + n.length + 3; return tag.slice(a, tag.indexOf("'", a)); } const a = k + n.length + 3; return tag.slice(a, tag.indexOf('"', a)); };
  Object.assign(DE, { xmlText: esc, xmlAttr: escA });

  let nextId = 1;
  class Sheet {
    constructor(book, name) { this.book = book; this.name = name; this.id = nextId++; this.data = []; this.F = new Map(); this.owner = new Map(); this.rowInfo = new Map(); this.colInfo = []; this.merges = []; this.extra = new Map(); this.rows = 0; this.cols = 0; this.state = 'visible'; this.freeze = { r: 0, c: 0 }; this.defW = 64; this.defH = 20; this.grid = true; this.links = new Map(); this.edited = false; }
    // ---- cells ----
    col(c) { return this.data[c] || (this.data[c] = { v: [], s: [], x: null }); }
    get(r, c) { const d = this.data[c]; if (!d) return null; const v = d.v[r]; return v === undefined ? null : v; }
    put(r, c, v) { const d = this.col(c); if (v == null) { if (r < d.v.length) d.v[r] = undefined; } else { d.v[r] = v; if (r >= this.rows) this.rows = r + 1; if (c >= this.cols) this.cols = c + 1; } if (d.x && d.x[r] !== undefined) d.x[r] = undefined; }
    style(r, c) { const d = this.data[c], s = d && d.s[r]; if (s !== undefined) return s; const w = this.rowInfo.get(r); if (w && w.s) return w.s; const k = this.colInfo[c]; return (k && k.s) || 0; }
    setStyle(r, c, i) { this.col(c).s[r] = i; if (r >= this.rows) this.rows = r + 1; if (c >= this.cols) this.cols = c + 1; }
    raw(r, c) { const d = this.data[c]; return d && d.x ? d.x[r] : undefined; }
    // ---- sizes ----
    colW(c) { const k = this.colInfo[c]; return k ? (k.hidden ? 0 : k.w ?? this.defW) : this.defW; }
    rowH(r) { const k = this.rowInfo.get(r); return k ? (k.hidden ? 0 : k.h ?? this.defH) : this.defH; }
    hiddenRow(r) { const k = this.rowInfo.get(r); return k && k.hidden ? (k.filtered ? 2 : 1) : 0; }
    info(r) { let k = this.rowInfo.get(r); if (!k) this.rowInfo.set(r, (k = {})); return k; }
    mergeAt(r, c) { if (!this.merges.length) return null; if (!this.mIndex) { this.mIndex = new Map(); for (const m of this.merges) for (let y = m.r1; y <= Math.min(m.r2, m.r1 + 5000); y++) for (let x = m.c1; x <= Math.min(m.c2, m.c1 + 500); x++) this.mIndex.set(y * MAXC + x, m); } return this.mIndex.get(r * MAXC + c) || null; }
    // The part of the sheet that has something in it.
    used() { let r2 = -1, c2 = -1; this.data.forEach((d, c) => { let n = d.v.length; while (n > 0 && d.v[n - 1] === undefined) n--; if (n) { r2 = Math.max(r2, n - 1); c2 = c; } }); return { r1: 0, c1: 0, r2: Math.max(0, r2), c2: Math.max(0, c2) }; }
    display(r, c) { const x = this.raw(r, c); if (x !== undefined) return { text: x }; const v = this.get(r, c); return v == null ? { text: '' } : DE.formatValue(v, this.book.styles.get(this.style(r, c)).fmt, this.book.calc.d1904); }
  }

  class Book {
    static async open(buffer, name) {
      const b = new Book(); b.name = name;
      const pkg = (b.pkg = await DE.Pkg.open(buffer));
      const wb = (b.wb = pkg.xml(pkg.main));
      if (!wb || wb.documentElement.localName !== 'workbook') throw new Error(/\.xlsb$/i.test(name) ? 'The .xlsb type cannot be opened yet. Save it as .xlsx and try again.' : 'This is not a sheet file this app can open.');
      await b.load();
      return b;
    }
    async load() {
      const { pkg, wb } = this, root = wb.documentElement, calc = (this.calc = new DE.Calc());
      calc.d1904 = /^(1|true)$/.test((kid(root, 'workbookPr') || root).getAttribute('date1904') || '');
      this.styles = new DE.Styles(pkg, pkg.relOf(pkg.main, 'styles'), pkg.relOf(pkg.main, 'theme'));
      if (this.styles.fresh) { this.styles.path = 'xl/styles.xml'; }
      this.loadStrings();
      this.sheets = [];
      const rels = pkg.rels(pkg.main);
      for (const e of kids(kid(root, 'sheets'), 'sheet')) {
        const rel = rels.get(e.getAttributeNS(R, 'id')), s = new Sheet(this, e.getAttribute('name'));
        s.el = e; s.state = e.getAttribute('state') || 'visible'; s.path = rel && rel.target; s.kind = rel ? rel.type : '';
        this.sheets.push(s);
      }
      calc.sheets = this.sheets;
      for (const s of this.sheets) {
        if (s.kind !== 'worksheet' || !pkg.has(s.path)) { s.dead = true; continue; }
        this.readSheet(s); this.readTables(s);
        await new Promise((ok) => setTimeout(ok, 0));
      }
      kids(kid(root, 'definedNames'), 'definedName').forEach((e) => { const l = e.getAttribute('localSheetId'), s = l != null && l !== '' ? this.sheets[+l] : null; const n = calc.setName(e.getAttribute('name'), e.textContent, s ? s.id : null); n.el = e; });
      this.link();
      // Files made by other programs may hold formulas without results. Those are worked out now, and so is anything that changes with the date.
      const todo = []; for (const q of this.sheets) if (!q.dead) for (const f of q.F.values()) if (!f.keep && q.get(f.r, f.c) == null) todo.push([q, f.r, f.c]);
      if (/^(1|true)$/.test((kid(root, 'calcPr') || root).getAttribute('fullCalcOnLoad') || '')) calc.all(); else if (todo.length || calc.volatile.size) calc.changed(todo);
      const v = kid(kid(root, 'bookViews'), 'workbookView');
      this.active = Math.min(this.sheets.length - 1, v ? +v.getAttribute('activeTab') || 0 : 0);
      if (!this.sheets[this.active] || this.sheets[this.active].dead || this.sheets[this.active].state !== 'visible') this.active = Math.max(0, this.sheets.findIndex((s) => !s.dead && s.state === 'visible'));
      await pkg.loadMedia();
    }
    link() { for (const s of this.sheets) if (s.pending) { for (const p of s.pending) { const f = this.calc.add(s, p.r, p.c, p.text, p); if (p.keep) { f.keep = p.keep; f.ast = null; this.calc.unlink(f); } if (p.cm) { f.cm = p.cm; f.typed = true; } if (f.ref && p.arr) { f.spread = []; for (let r = f.ref.r1; r <= f.ref.r2; r++) for (let c = f.ref.c1; c <= f.ref.c2; c++) if (r !== p.r || c !== p.c) { f.spread.push(r * MAXC + c); s.owner.set(r * MAXC + c, f); } } } s.pending = null; } }

    loadStrings() {
      const { pkg } = this; this.sstPath = pkg.relOf(pkg.main, 'sharedStrings'); this.sst = []; this.sstIndex = new Map(); this.sstNew = []; this.sstText = '';
      if (!this.sstPath) return;
      const t = (this.sstText = pkg.text(this.sstPath) || ''), rx = /<(\w+:)?si\b[^>]*?(?:\/>|>([^]*?)<\/(?:\w+:)?si>)/g;
      for (let m; (m = rx.exec(t));) {
        const body = m[2] || '', i = this.sst.length;
        const plain = /^\s*<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<\/(?:\w+:)?t>\s*$/.exec(body);
        if (plain) { const s = ent(plain[1]); this.sst.push(s); if (!this.sstIndex.has(s)) this.sstIndex.set(s, i); } else {
          let s = ''; const q = body.replace(/<(?:\w+:)?rPh\b[^]*?<\/(?:\w+:)?rPh>/g, ''), tx = /<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<\//g; for (let k; (k = tx.exec(q));) s += ent(k[1]);
          this.sst.push(/<(?:\w+:)?r>/.test(q) ? { t: s, i, xml: q } : s);
        }
      }
    }
    str(v) { let i = this.sstIndex.get(v); if (i === undefined) { i = this.sst.length; this.sst.push(v); this.sstIndex.set(v, i); this.sstNew.push(v); } return i; }

    readSheet(s) {
      const t = this.pkg.text(s.path);
      const a = /<((?:\w+:)?)sheetData\b[^>]*?(\/?)>/.exec(t);
      let body = '';
      if (a) {
        s.px = a[1]; const end = a[2] ? a.index + a[0].length : t.indexOf(`</${a[1]}sheetData>`, a.index);
        body = a[2] ? '' : t.slice(a.index + a[0].length, end);
        s.skel = DE.parseXml(t.slice(0, a.index) + `<${a[1]}sheetData/>` + t.slice(a[2] ? end : end + a[1].length + 12));
      } else { s.px = ''; s.skel = DE.parseXml(t); }
      this.pkg.texts.delete(s.path); s.source = t.length < 5e7 ? null : null;
      const root = s.skel.documentElement, fp = kid(root, 'sheetFormatPr');
      if (fp) { const h = +fp.getAttribute('defaultRowHeight'); if (h) s.defH = Math.round((h * 4) / 3); const w = +fp.getAttribute('defaultColWidth'); if (w) s.defW = chPx(w); else { const b = +fp.getAttribute('baseColWidth'); if (b && b !== 8) s.defW = b * 7 + 8; } if (fp.getAttribute('zeroHeight') === '1') s.zero = true; }
      for (const e of kids(kid(root, 'cols'), 'col')) { const x = { w: e.getAttribute('width') ? chPx(+e.getAttribute('width')) : undefined, hidden: /^(1|true)$/.test(e.getAttribute('hidden') || ''), s: +e.getAttribute('style') || 0, lv: +e.getAttribute('outlineLevel') || 0, el: true }; for (let c = +e.getAttribute('min') - 1; c <= Math.min(+e.getAttribute('max') - 1, MAXC - 1); c++) s.colInfo[c] = { ...x }; }
      s.merges = kids(kid(root, 'mergeCells'), 'mergeCell').map((e) => DE.parseRange(e.getAttribute('ref'))).filter(Boolean);
      this.readView(s); this.readCells(s, body);
      for (const e of kids(kid(root, 'hyperlinks'), 'hyperlink')) { const g = DE.parseRange(e.getAttribute('ref') || ''), rel = this.pkg.rels(s.path).get(e.getAttributeNS(R, 'id')); if (g) for (let r = g.r1; r <= Math.min(g.r2, g.r1 + 999); r++) for (let c = g.c1; c <= Math.min(g.c2, g.c1 + 99); c++) s.links.set(r * MAXC + c, { href: rel ? rel.target : '', place: e.getAttribute('location') || '', tip: e.getAttribute('tooltip') || '' }); }
      s.notes = this.readNotes(s);
      const tc = kid(kid(root, 'sheetPr'), 'tabColor'); s.tab = tc ? this.styles.color(tc) : null;
    }
    readView(s) {
      const v = kid(kid(s.skel.documentElement, 'sheetViews'), 'sheetView'); s.freeze = { r: 0, c: 0 };
      if (!v) return;
      s.grid = !/^(0|false)$/.test(v.getAttribute('showGridLines') || ''); s.zoom = (+v.getAttribute('zoomScale') || 100) / 100; s.rtl = v.getAttribute('rightToLeft') === '1';
      const p = kid(v, 'pane'); if (p && /^frozen/.test(p.getAttribute('state') || '')) s.freeze = { r: Math.round(+p.getAttribute('ySplit')) || 0, c: Math.round(+p.getAttribute('xSplit')) || 0 };
      const a = kids(v, 'selection').pop(), g = a && DE.parseCell(a.getAttribute('activeCell') || ''); s.sel = g || { r: 0, c: 0 };
    }
    readNotes(s) {
      const m = new Map(), p = this.pkg.relOf(s.path, 'comments'), x = p && this.pkg.xml(p); s.notesPath = p;
      const txt = (e) => [...e.getElementsByTagName('*')].filter((q) => q.localName === 't' && q.parentNode.localName !== 'rPh').map((q) => q.textContent).join('');
      if (x) { const who = kids(kid(x.documentElement, 'authors')).map((e) => e.textContent); for (const c of kids(kid(x.documentElement, 'commentList'))) { const g = DE.parseCell(c.getAttribute('ref') || ''); if (g) m.set(g.r * MAXC + g.c, { who: who[+c.getAttribute('authorId')] || '', text: txt(c) }); } }
      for (const r of this.pkg.rels(s.path).values()) if (r.type === 'threadedComment' && this.pkg.has(r.target)) { const seen = new Set(); for (const c of kids(this.pkg.xml(r.target).documentElement)) { const g = DE.parseCell(c.getAttribute('ref') || ''); if (!g) continue; const k = g.r * MAXC + g.c, t = kid(c, 'text'); const o = seen.has(k) ? m.get(k) : { who: '', text: '' }; seen.add(k); o.text += (o.text ? '\n' : '') + (t ? t.textContent : ''); o.thread = true; m.set(k, o); } }
      return m;
    }
    // Reads the cells straight from the text, which is many times faster than building a tree.
    readCells(s, t) {
      s.pending = []; const shared = new Map(), sst = this.sst;
      let i = 0, r = -1, c = -1, tag, ty = null, st = 0, val = null, f = null, inl = null, cellTag = '';
      const L = t.length;
      const finish = () => {
        let v = null;
        if (val !== null) {
          switch (ty) {
            case 's': v = sst[+val]; if (v === undefined) v = null; break;
            case 'str': v = ent(val); break;
            case 'b': v = val === '1' || val === 'true'; break;
            case 'e': v = DE.CX.err(val); break;
            case 'd': { const n = DE.parseDate(val.replace(/\.\d+$/, '').replace(/Z$/, '')); v = n == null ? val : n; break; }
            case 'inlineStr': v = ent(val); break;
            default: v = val === '' ? null : +val; if (v !== v) v = ent(val);
          }
        }
        if (inl !== null) v = inl;
        const d = s.col(c);
        if (v !== null) d.v[r] = v;
        if (st) d.s[r] = st;
        if (r >= s.rows) s.rows = r + 1; if (c >= s.cols) s.cols = c + 1;
        if (cellTag.includes('vm=') || cellTag.includes('cm=')) { const vm = attr(cellTag, 'vm'); if (vm) s.extra.set(r * MAXC + c, ` vm="${vm}"`); }
        if (f) { const p = { r, c, ...f }; const cm = attr(cellTag, 'cm'); if (cm && p.arr) p.cm = cm; s.pending.push(p); }
      };
      while (i < L) {
        i = t.indexOf('<', i);
        if (i < 0) break;
        const close = t.charCodeAt(i + 1) === 47;
        let e = t.indexOf('>', i); if (e < 0) break;
        tag = t.slice(i, e + 1);
        const self = t.charCodeAt(e - 1) === 47;
        let n0 = close ? 2 : 1, n1 = n0; while (n1 < tag.length) { const k = tag.charCodeAt(n1); if (k === 32 || k === 62 || k === 47 || k === 10 || k === 13 || k === 9) break; n1++; }
        let name = tag.slice(n0, n1); const q = name.indexOf(':'); if (q >= 0) name = name.slice(q + 1);
        if (/[\n\r\t]/.test(tag)) tag = tag.replace(/[\n\r\t]+/g, ' ');
        i = e + 1;
        if (name === 'c') {
          if (!close) {
            const ref = attr(tag, 'r'); if (ref) { const g = DE.parseCell(ref); if (g) { r = g.r; c = g.c; } else c++; } else c++;
            const a = attr(tag, 's'); st = a ? +a : 0; ty = attr(tag, 't'); val = null; f = null; inl = null; cellTag = tag;
            if (self) finish();
          } else finish();
        } else if (name === 'v') { if (!close && !self) { const z = t.indexOf('<', i); val = t.slice(i, z); i = z; } } else if (name === 'f') {
          if (close) continue;
          let txt = ''; if (!self) { const z = t.indexOf('<', i); txt = ent(t.slice(i, z)); i = z; }
          const kind = attr(tag, 't'), ref = attr(tag, 'ref');
          if (kind === 'shared') { const si = attr(tag, 'si'); if (txt) { shared.set(si, { txt, r, c }); f = { text: txt }; } else { const m = shared.get(si); f = m ? { text: DE.moveFormula(m.txt, r - m.r, c - m.c) } : null; } } else if (kind === 'array') f = { text: txt, arr: true, ref: DE.parseRange(ref || DE.cellName(r, c)) }; else if (kind === 'dataTable') f = { text: txt || '0', keep: tag.replace(/\/?>$/, '') + (txt ? '>' + esc(txt) + '</f>' : '/>') }; else if (txt) f = { text: txt };
        } else if (name === 'is') { if (!close && !self) { const z = t.indexOf(`</${tag.slice(1, n1)}>`, i), b = t.slice(i, z).replace(/<(?:\w+:)?rPh\b[^]*?<\/(?:\w+:)?rPh>/g, ''); inl = ''; const tx = /<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<\//g; for (let k; (k = tx.exec(b));) inl += ent(k[1]); i = z; } } else if (name === 'row' && !close) {
          const a = attr(tag, 'r'); r = a ? +a - 1 : r + 1; c = -1;
          const ht = attr(tag, 'ht'), hid = attr(tag, 'hidden'), sx = attr(tag, 's'), lv = attr(tag, 'outlineLevel');
          if (ht || hid || sx || lv || tag.includes('collapsed') || tag.includes('thick')) { const o = {}; if (ht) { o.h = Math.round((+ht * 4) / 3); o.pt = ht; o.own = attr(tag, 'customHeight') === '1'; } if (hid === '1' || hid === 'true') o.hidden = true; if (sx && /^(1|true)$/.test(attr(tag, 'customFormat') || '')) o.s = +sx; if (lv) o.lv = +lv; o.more = ['collapsed', 'thickTop', 'thickBot', 'ph'].map((k) => [k, attr(tag, k)]).filter((x) => x[1]).map(([k, v]) => ` ${k}="${v}"`).join(''); s.rowInfo.set(r, o); }
        }
      }
    }
    readTables(s) {
      s.tables = [];
      for (const [id, rel] of this.pkg.rels(s.path)) if (rel.type === 'table' && this.pkg.has(rel.target)) {
        const x = this.pkg.xml(rel.target), e = x.documentElement, g = DE.parseRange(e.getAttribute('ref') || ''); if (!g) continue;
        const t = { s, path: rel.target, id, el: e, name: e.getAttribute('displayName') || e.getAttribute('name'), ...g, head: e.getAttribute('headerRowCount') !== '0', total: +e.getAttribute('totalsRowCount') > 0, columns: kids(kid(e, 'tableColumns')).map((c) => ent(c.getAttribute('name') || '')) };
        const st = kid(e, 'tableStyleInfo'); t.style = st ? st.getAttribute('name') : null; t.bands = st ? st.getAttribute('showRowStripes') === '1' : false;
        s.tables.push(t); this.calc.tables.set(t.name.toLowerCase(), t);
      }
    }

    // ---- writing ----
    sheetXml(s) {
      const p = s.px || '', out = [], root = s.skel.documentElement;
      this.syncSkel(s);
      let n = 0; s.data.forEach((d) => { n = Math.max(n, d.v.length, d.s.length); }); s.rowInfo.forEach((_, r) => { n = Math.max(n, r + 1); }); for (const f of s.F.values()) { n = Math.max(n, f.r + 1); if (!s.data[f.c]) s.col(f.c); }
      const C = s.data.length, names = []; for (let c = 0; c < C; c++) names.push(DE.colName(c));
      for (let r = 0; r < n; r++) {
        const w = s.rowInfo.get(r); let cells = '';
        for (let c = 0; c < C; c++) {
          const d = s.data[c]; if (!d) continue;
          const v = d.v[r], st = d.s[r], f = s.F.size ? s.F.get(r * MAXC + c) : undefined;
          if (v === undefined && st === undefined && !f) continue;
          let a = `<${p}c r="${names[c]}${r + 1}"`; const sx = st !== undefined ? st : s.style(r, c); if (sx) a += ` s="${sx}"`;
          const ex = s.extra.size ? s.extra.get(r * MAXC + c) : null; if (ex) a += ex;
          let fx = '';
          if (f) { if (f.keep) fx = f.keep.replace(/^<(\w+:)?f/, `<${p}f`).replace(/<\/f>$/, `</${p}f>`); else { const txt = esc(f.typed ? DE.toFile(f.text) : f.text), arr = f.arr && (!f.typed || f.lifted || (f.ref && (f.ref.r1 !== f.ref.r2 || f.ref.c1 !== f.ref.c2))); if (arr && f.cm) a += ` cm="${f.cm}"`; fx = `<${p}f${arr ? ` t="array" ref="${DE.rangeName(f.ref || { r1: r, c1: c, r2: r, c2: c })}"` : ''}>${txt}</${p}f>`; } }
          if (v === undefined || v === null) { cells += fx ? a + '>' + fx + `</${p}c>` : a + '/>'; continue; }
          if (typeof v === 'number') cells += `${a}>${fx}<${p}v>${v}</${p}v></${p}c>`;
          else if (typeof v === 'string') cells += f ? `${a} t="str">${fx}<${p}v>${esc(v)}</${p}v></${p}c>` : `${a} t="s"><${p}v>${this.str(v)}</${p}v></${p}c>`;
          else if (typeof v === 'boolean') cells += `${a} t="b">${fx}<${p}v>${v ? 1 : 0}</${p}v></${p}c>`;
          else if (v.t !== undefined) cells += `${a} t="s"><${p}v>${v.i}</${p}v></${p}c>`;
          else { const e = { '#SPILL!': '#VALUE!', '#CALC!': '#VALUE!', '#CIRC!': '#NUM!' }[v.e] || v.e; cells += `${a} t="e">${fx}<${p}v>${esc(e)}</${p}v></${p}c>`; }
        }
        if (!cells && !w) continue;
        let a = `<${p}row r="${r + 1}"`;
        if (w) { if (w.s) a += ` s="${w.s}" customFormat="1"`; if (w.h !== undefined) a += ` ht="${w.pt || (w.h * 3) / 4}"${w.own ? ' customHeight="1"' : ''}`; if (w.hidden) a += ' hidden="1"'; if (w.lv) a += ` outlineLevel="${w.lv}"`; a += w.more || ''; }
        out.push(cells ? `${a}>${cells}</${p}row>` : a + '/>');
      }
      const x = new XMLSerializer().serializeToString(s.skel).replace(/^<\?xml[^>]*\?>\s*/, '');
      void root;
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + x.replace(new RegExp(`<${p}sheetData\\b[^>]*?(?:/>|></${p}sheetData>)`), () => (out.length ? `<${p}sheetData>${out.join('')}</${p}sheetData>` : `<${p}sheetData/>`));
    }
    // The fixed order of the parts of a sheet file.
    slot(s, name, make) {
      const root = s.skel.documentElement; let e = kid(root, name);
      if (e || !make) return e;
      const ORDER = 'sheetPr dimension sheetViews sheetFormatPr cols sheetData sheetCalcPr sheetProtection protectedRanges scenarios autoFilter sortState dataConsolidate customSheetViews mergeCells phoneticPr conditionalFormatting dataValidations hyperlinks printOptions pageMargins pageSetup headerFooter rowBreaks colBreaks customProperties cellWatches ignoredErrors smartTags drawing legacyDrawing legacyDrawingHF drawingHF picture oleObjects controls webPublishItems tableParts extLst'.split(' ');
      e = s.skel.createElementNS(S, (s.px || '') + name); const at = ORDER.indexOf(name);
      root.insertBefore(e, kids(root).find((c) => ORDER.indexOf(c.localName) > at) || null);
      return e;
    }
    make(s, name, at, ...inner) { const e = s.skel.createElementNS(S, (s.px || '') + name); for (const k in at) if (at[k] != null) e.setAttribute(k, at[k]); e.append(...inner); return e; }
    syncSkel(s) {
      const u = s.used(), dim = this.slot(s, 'dimension', true); dim.setAttribute('ref', DE.rangeName({ r1: 0, c1: 0, r2: Math.max(u.r2, 0), c2: Math.max(u.c2, 0) }));
      if (s.colsDirty) {
        const old = kid(s.skel.documentElement, 'cols'); if (old) old.remove();
        const list = []; s.colInfo.forEach((k, c) => { if (!k) return; const l = list[list.length - 1], sig = JSON.stringify([k.w, k.hidden, k.s, k.lv]); if (l && l.to === c - 1 && l.sig === sig) l.to = c; else list.push({ from: c, to: c, sig, k }); });
        if (list.length) { const e = this.slot(s, 'cols', true); for (const l of list) e.append(this.make(s, 'col', { min: l.from + 1, max: l.to + 1, width: pxCh(l.k.w ?? s.defW), style: l.k.s || null, hidden: l.k.hidden ? 1 : null, customWidth: 1, outlineLevel: l.k.lv || null })); }
      }
      if (s.mergeDirty) { const old = kid(s.skel.documentElement, 'mergeCells'); if (old) old.remove(); if (s.merges.length) { const e = this.slot(s, 'mergeCells', true); e.setAttribute('count', s.merges.length); s.merges.forEach((m) => e.append(this.make(s, 'mergeCell', { ref: DE.rangeName(m) }))); } }
      if (s.viewDirty) {
        const vs = this.slot(s, 'sheetViews', true); let v = kid(vs, 'sheetView'); if (!v) { v = this.make(s, 'sheetView', { workbookViewId: 0 }); vs.append(v); }
        kids(v).filter((e) => e.localName === 'pane' || e.localName === 'selection').forEach((e) => e.remove());
        if (s.grid) v.removeAttribute('showGridLines'); else v.setAttribute('showGridLines', 0);
        const { r, c } = s.freeze; if (r || c) v.prepend(this.make(s, 'pane', { xSplit: c || null, ySplit: r || null, topLeftCell: DE.cellName(r, c), activePane: r && c ? 'bottomRight' : r ? 'bottomLeft' : 'topRight', state: 'frozen' }));
      }
    }
    markEdited(s) { s.edited = true; this.dirtyBook = true; }

    async blob() {
      const { pkg } = this, extra = new Map();
      let any = false;
      for (const s of this.sheets) if (s.edited && !s.dead) { extra.set(s.path, this.sheetXml(s)); any = true; }
      if (this.styles.changed) { pkg.docs.set(this.styles.path, this.styles.x); pkg.touch(this.styles.path); if (this.styles.fresh) { pkg.addRel(pkg.main, 'styles', this.styles.path); pkg.addType(this.styles.path, 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml'); this.styles.fresh = false; } }
      if (this.sstNew.length || (any && this.sst.length && !this.sstPath)) {
        if (!this.sstPath) { this.sstPath = 'xl/sharedStrings.xml'; this.sstText = `<sst xmlns="${S}"></sst>`; pkg.addRel(pkg.main, 'sharedStrings', this.sstPath); pkg.addType(this.sstPath, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml'); }
        let t = this.sstText.replace(/<((?:\w+:)?)sst\b([^>]*)\/>/, '<$1sst$2></$1sst>'); const p = (/<((?:\w+:)?)sst\b/.exec(t) || ['', ''])[1];
        t = t.replace(/ (count|uniqueCount)="\d+"/g, '').replace(new RegExp(`</${p}sst>\\s*$`), () => this.sstNew.map((v) => `<${p}si><${p}t xml:space="preserve">${esc(v)}</${p}t></${p}si>`).join('') + `</${p}sst>`);
        extra.set(this.sstPath, t.startsWith('<?xml') ? t.replace(/^<\?xml[^>]*\?>/, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>') : t);
      }
      if (any) {
        for (const [id, r] of [...pkg.rels(pkg.main)]) if (r.type === 'calcChain') { pkg.dropRel(pkg.main, id); pkg.remove(r.target); }
        if (this.calc.stuck.size) { const root = this.wb.documentElement; let c = kid(root, 'calcPr'); if (!c) { c = this.wb.createElementNS(S, 'calcPr'); root.insertBefore(c, kids(root).find((e) => ['oleSize', 'customWorkbookViews', 'pivotCaches', 'smartTagPr', 'smartTagTypes', 'webPublishing', 'fileRecoveryPr', 'webPublishObjects', 'extLst'].includes(e.localName)) || null); } c.setAttribute('fullCalcOnLoad', 1); pkg.touch(pkg.main); }
        this.refreshCharts && this.refreshCharts();
      }
      const b = await pkg.save(extra);
      return new Blob([b], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }
    close() { this.pkg.close(); }

    // ---- text files ----
    static async fromText(buffer, name) {
      let bytes = new Uint8Array(buffer), text, enc = 'utf-8';
      if (bytes[0] === 0xff && bytes[1] === 0xfe) enc = 'utf-16le'; else if (bytes[0] === 0xfe && bytes[1] === 0xff) enc = 'utf-16be';
      try { text = new TextDecoder(enc, { fatal: enc === 'utf-8' }).decode(bytes); } catch (e) { enc = 'windows-1252'; text = new TextDecoder(enc).decode(bytes); }
      const bom = bytes[0] === 0xef && bytes[1] === 0xbb;
      const b = await Book.blank(name, [name.replace(/\.[^.]+$/, '').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet1']);
      const head = text.slice(0, 60000), sep = /\.tsv$/i.test(name) ? '\t' : [',', '\t', ';', '|'].map((d) => [d, score(head, d)]).sort((x, y) => y[1] - x[1])[0][0];
      b.csv = { sep, eol: /\r\n/.test(head) ? '\r\n' : '\n', enc, bom, last: /\n$/.test(text) };
      const s = b.sheets[0], iso = b.styles.change(0, { fmt: 'yyyy-mm-dd' });
      b.csv.quoted = readDelimited(text, sep, (r, c, t, q) => {
        if (t === '' && !q) { if (c >= s.cols) s.cols = c + 1; return; }
        if (r >= MAXR || c >= MAXC) { b.csv.cut = true; return; }
        const v = q && !/^-?\d*\.?\d+$/.test(t) ? t : DE.safeValue(t), d = s.col(c);
        if (typeof v === 'object') { d.v[r] = v.date; d.s[r] = iso; } else { d.v[r] = v; if (typeof v === 'number' && String(v) !== t) { if (!d.x) d.x = []; d.x[r] = t; } }
        if (r >= s.rows) s.rows = r + 1; if (c >= s.cols) s.cols = c + 1;
      });
      // Wider columns where the text needs it.
      s.data.forEach((d, c) => { let m = 0; for (let r = 0; r < Math.min(200, d.v.length); r++) if (d.v[r] !== undefined) m = Math.max(m, String(d.x && d.x[r] !== undefined ? d.x[r] : d.v[r]).length); if (m > 8) s.colInfo[c] = { w: Math.min(320, m * 7.2 + 14) }; }); s.colsDirty = true; s.edited = true;
      b.changedText = false;
      return b;
    }
    // Writes the sheet as text. Values that were not edited keep the exact spelling they had in the file.
    toText(s, o = {}) {
      const sep = o.sep || (this.csv && this.csv.sep) || ',', eol = (this.csv && this.csv.eol) || '\r\n', u = s.used(), lines = [], cols = this.csv ? Math.max(u.c2 + 1, this.csv.cols || 0, s.cols) : u.c2 + 1;
      for (let r = 0; r <= u.r2; r++) { const l = []; for (let c = 0; c < cols; c++) { const x = s.raw(r, c), v = s.get(r, c); let t = x !== undefined ? x : v == null ? '' : typeof v === 'number' && this.csv && !this.styles.get(s.style(r, c)).date ? String(v) : s.display(r, c).text.replace(/\u0001./g, ''); if (t.includes(sep) || /["\n\r]/.test(t) || (this.csv && this.csv.quoted.has(r * MAXC + c))) t = '"' + t.replace(/"/g, '""') + '"'; l.push(t); } lines.push(l.join(sep)); }
      const t = lines.join(eol) + (!this.csv || this.csv.last ? eol : '');
      return new Blob([(this.csv ? this.csv.bom : true) ? '\ufeff' + t : t], { type: 'text/csv' });
    }

    static async blank(name, names = ['Sheet1']) {
      const h = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml.', z = new DE.Zip();
      z.set('[Content_Types].xml', `${h}<Types xmlns="${NS.CT}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${ct}styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${ct}worksheet+xml"/>`).join('')}</Types>`);
      z.set('_rels/.rels', `${h}<Relationships xmlns="${NS.PR}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
      z.set('xl/_rels/workbook.xml.rels', `${h}<Relationships xmlns="${NS.PR}">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`);
      z.set('xl/workbook.xml', `${h}<workbook xmlns="${S}" xmlns:r="${R}"><bookViews><workbookView/></bookViews><sheets>${names.map((n, i) => `<sheet name="${escA(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
      z.set('xl/styles.xml', `${h}<styleSheet xmlns="${S}"><fonts count="1"><font><sz val="11"/><color rgb="FF000000"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
      names.forEach((_, i) => z.set(`xl/worksheets/sheet${i + 1}.xml`, `${h}<worksheet xmlns="${S}" xmlns:r="${R}"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData/><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`));
      return Book.open(await (await z.write()).arrayBuffer(), name || 'Untitled.xlsx');
    }
  }
  const chPx = (w) => Math.trunc(((256 * w + Math.trunc(128 / 7)) / 256) * 7), pxCh = (px) => Math.round((px / 7) * 256) / 256;
  const score = (t, d) => { const n = t.split(/\r?\n/).slice(0, 20).filter(Boolean).map((l) => l.replace(/"[^"]*"/g, '').split(d).length - 1); if (!n.length || !n[0]) return 0; const same = n.filter((x) => x === n[0]).length / n.length; return same * 100 + Math.min(n[0], 50); };
  function readDelimited(t, sep, cell) {
    let i = t.charCodeAt(0) === 0xfeff ? 1 : 0, r = 0, c = 0; const L = t.length, quoted = new Set(), sc = sep.charCodeAt(0);
    while (i < L) {
      if (t.charCodeAt(i) === 34) {
        let s = '', j = i + 1; for (;;) { const k = t.indexOf('"', j); if (k < 0) { s += t.slice(j); i = L; break; } if (t.charCodeAt(k + 1) === 34) { s += t.slice(j, k + 1); j = k + 2; continue; } s += t.slice(j, k); i = k + 1; break; }
        quoted.add(r * MAXC + c); cell(r, c, s, true);
      } else { let j = i; for (; j < L; j++) { const k = t.charCodeAt(j); if (k === sc || k === 10 || k === 13) break; } cell(r, c, t.slice(i, j), false); i = j; }
      const k = t.charCodeAt(i);
      if (k === sc) { c++; i++; if (i >= L) cell(r, c, '', false); } else { if (k === 13) i++; if (t.charCodeAt(i) === 10) i++; r++; c = 0; if (k !== 13 && k !== 10 && i < L) i++; }
    }
    return quoted;
  }
  // Decides what a piece of text is without guessing. Only clear numbers and full year-month-day dates change type.
  // Names like MARCH1 or SEPT2, codes like 007 and long id numbers stay exactly as written.
  DE.safeValue = (t) => {
    if (/^\d+E\d+$/.test(t)) return t; // clone and sample ids such as 2310009E13
    if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(t) && t.replace(/[eE].*|\D/g, '').replace(/^0+/, '').length <= 15) { const n = +t; return isFinite(n) ? n : t; }
    if (/^-?\.\d+$/.test(t)) return +t;
    if (t === 'TRUE') return true; if (t === 'FALSE') return false;
    if (/^\d{4}-\d\d-\d\d$/.test(t)) { const d = DE.parseDate(t); if (d != null) return { date: d }; }
    return t;
  };
  Object.assign(DE, { Book, Sheet, chPx, pxCh, readDelimited });
})();
