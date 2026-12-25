// Saves the editor's document back into the Word file.
// Paragraphs that were not edited are copied over exactly as they were.
(function () {
  const DE = window.DE, { NS, kid, kids, at, num, mk, Store } = DE;
  const { W, R } = NS;
  const EMU = 9525;

  // The Word standard fixes the order of these settings.
  const RPR = 'ins del moveFrom moveTo rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath'.split(' ');
  const PPR = 'pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange'.split(' ');
  const TCPR = 'cnfStyle tcW gridSpan hMerge vMerge tcBorders shd noWrap tcMar textDirection tcFitText vAlign hideMark headers cellIns cellDel cellMerge tcPrChange'.split(' ');
  function put(parent, el, order) {
    const old = el.namespaceURI === W && kid(parent, el.localName);
    if (old) { old.replaceWith(el); return el; }
    const rank = (e) => { const i = e.namespaceURI === W ? order.indexOf(e.localName) : -1; return i < 0 ? 999 : i; };
    const mine = rank(el);
    parent.insertBefore(el, [...parent.children].find((c) => rank(c) > mine) || null);
    return el;
  }
  const drop = (parent, name) => { const e = kid(parent, name); if (e) e.remove(); };
  const okText = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');

  class Writer {
    // "part" is a header, footer, note or text box; without it the main text is written.
    constructor(d, doc, part) {
      this.d = d; this.doc = doc; this.part = part; this.orig = part ? part.orig : d.orig; this.x = part ? part.xml : d.xml.cloneNode(true); this.usedOid = new Set(); this.held = new Set(); this.sects = new Map();
      this.first = new Map(); this.last = new Map();
      doc.descendants((n, pos) => {
        if (n.isInline) for (const m of n.marks) if (m.type.name === 'cmt' || m.type.name === 'bm') {
          const k = m.type.name + m.attrs.id;
          if (!this.first.has(k)) this.first.set(k, pos);
          this.last.set(k, pos);
        }
      });
    }
    // A number no other note, change or bookmark in the text uses.
    freshId() {
      if (!this.top) { this.top = 1000; for (const e of this.x.getElementsByTagNameNS(W, '*')) { const v = +at(e, 'id'); if (v > this.top && v < 2e9) this.top = v; } for (const o of this.orig) for (const e of o.el.getElementsByTagNameNS(W, '*')) { const v = +at(e, 'id'); if (v > this.top && v < 2e9) this.top = v; } }
      return ++this.top;
    }
    mk(n, a, ...c) { return mk(this.x, n, a, ...c); }
    copy(id) { const e = Store.get(id); return e ? this.x.importNode(e, true) : null; }
    copies(id) { return Store.all(id).map((e) => this.x.importNode(e, true)); }

    blocks(parent, into, start) {
      parent.forEach((n, off) => {
        if (n.attrs.pre) into.append(...this.copies(n.attrs.pre));
        into.append(this.block(n, start + off));
        if (n.attrs.post) into.append(...this.copies(n.attrs.post));
      });
    }
    block(n, pos) {
      const o = n.attrs.oid != null && this.orig[n.attrs.oid];
      if (o && !this.usedOid.has(n.attrs.oid) && (o.node === n || o.node.eq(n))) {
        this.usedOid.add(n.attrs.oid);
        const c = this.x.importNode(o.el, true);
        if (n.type.name === 'paragraph') this.sect(n, c);
        return c;
      }
      switch (n.type.name) {
        case 'paragraph': return this.paragraph(n, pos, o);
        case 'table': return this.table(n, pos);
        case 'wrapper': { const el = this.copy(n.attrs.xml); this.blocks(n, kid(el, 'sdtContent'), pos + 1); return el; }
        default: return this.copy(n.attrs.xml) || this.mk('p');
      }
    }

    // A section's page setup is stored in its last paragraph. If that paragraph was split, only the last piece may keep it.
    sect(n, el) {
      if (!kid(kid(el, 'pPr'), 'sectPr')) return;
      const before = this.sects.get(n.attrs.ppr);
      if (before) kid(kid(before, 'pPr'), 'sectPr').remove();
      this.sects.set(n.attrs.ppr, el);
    }

    paragraph(n, pos, orig) {
      const a = n.attrs, el = this.mk('p');
      if (orig && orig.el.localName === 'p' && !this.usedOid.has(a.oid)) {
        this.usedOid.add(a.oid);
        for (const t of orig.el.attributes) if (/paraId|textId/.test(t.localName)) el.setAttributeNS(t.namespaceURI, t.name, t.value);
      }
      const pPr = this.pPr(a);
      if (pPr) el.append(pPr);
      this.sect(n, el);
      if (a.bm) el.append(...this.copies(a.bm));
      this.inline(n, pos + 1, el);
      return el;
    }

    pPr(a) {
      const el = this.copy(a.ppr) || this.mk('pPr');
      const was = this.d.paraProps(kidOrNull(a.ppr));
      const same = (k) => (a[k] ?? null) === (was[k] ?? null);
      const st = at(kid(el, 'pStyle'), 'val');
      const known = st && this.d.styleMap.has(st) && st !== this.d.defP ? st : '';
      if (known !== a.style) { if (a.style) put(el, this.mk('pStyle', { val: a.style }), PPR); else drop(el, 'pStyle'); }
      if (!same('align')) { if (a.align) put(el, this.mk('jc', { val: a.align === 'justify' ? 'both' : a.align }), PPR); else drop(el, 'jc'); }
      if (!same('pbb')) { drop(el, 'pageBreakBefore'); if (a.pbb != null) put(el, this.mk('pageBreakBefore', a.pbb ? null : { val: '0' }), PPR); }
      if (!same('numId') || !same('ilvl')) {
        drop(el, 'numPr');
        if (a.numId != null || a.ilvl != null) {
          const p = this.mk('numPr');
          if (a.ilvl != null) p.append(this.mk('ilvl', { val: a.ilvl }));
          if (a.numId != null) p.append(this.mk('numId', { val: a.numId }));
          put(el, p, PPR);
        }
      }
      const pe = kid(el, 'rPr'), old = pe && (kid(pe, 'del') || kid(pe, 'ins') || kid(pe, 'moveFrom') || kid(pe, 'moveTo')), sig = (k, w, t) => [k, w, t].join('|');
      if ((old ? sig(/ins|To/.test(old.localName) ? 'ins' : 'del', at(old, 'author') || '', at(old, 'date') || '') : '') !== (a.pm ? sig(a.pm.k, a.pm.who, a.pm.when) : '')) {
        const r = pe || this.mk('rPr');
        ['ins', 'del', 'moveFrom', 'moveTo'].forEach((k) => drop(r, k));
        if (a.pm) put(r, this.mk(a.pm.k, { id: this.freshId(), author: a.pm.who || 'Unknown', date: a.pm.when || null }), RPR);
        if (r.firstElementChild) put(el, r, PPR); else r.remove();
      }
      if (!same('indL') || !same('indR') || !same('indF')) {
        const i = kid(el, 'ind') || this.mk('ind');
        const set = (names, v) => { names.forEach((x) => i.removeAttributeNS(W, x)); if (v != null) i.setAttributeNS(W, 'w:' + names[0], Math.round(v)); };
        if (!same('indL')) set(['left', 'start', 'leftChars', 'startChars'], a.indL);
        if (!same('indR')) set(['right', 'end', 'rightChars', 'endChars'], a.indR);
        if (!same('indF')) { set(['firstLine', 'firstLineChars'], a.indF >= 0 ? a.indF : null); set(['hanging', 'hangingChars'], a.indF < 0 ? -a.indF : null); }
        if (i.attributes.length) put(el, i, PPR); else i.remove();
      }
      if (!same('before') || !same('after') || !same('line')) {
        const s = kid(el, 'spacing') || this.mk('spacing');
        const set = (k, v) => { if (v == null) s.removeAttributeNS(W, k); else s.setAttributeNS(W, 'w:' + k, v); };
        if (!same('before')) { set('before', a.before); set('beforeAutospacing', null); set('beforeLines', null); }
        if (!same('after')) { set('after', a.after); set('afterAutospacing', null); set('afterLines', null); }
        if (!same('line')) { const [l, r] = (a.line || '').split('/'); set('line', l || null); set('lineRule', r || null); }
        if (s.attributes.length) put(el, s, PPR); else s.remove();
      }
      return el.firstElementChild ? el : null;
    }

    rPr(marks) {
      const m = {};
      for (const x of marks) m[x.type.name] = x.attrs;
      const el = (m.rpr && this.copy(m.rpr.xml)) || this.mk('rPr');
      const set = (n, a) => put(el, this.mk(n, a), RPR);
      if (m.font) { const f = m.font.xml && this.copy(m.font.xml); if (f) put(el, f, RPR); else set('rFonts', { ascii: m.font.v, hAnsi: m.font.v, eastAsia: m.font.v, cs: m.font.v }); }
      if (m.bold) set('b', m.bold.v ? null : { val: '0' });
      if (m.italic) set('i', m.italic.v ? null : { val: '0' });
      if (m.strike) set('strike', m.strike.v ? null : { val: '0' });
      if (m.color) { const c = m.color.xml && this.copy(m.color.xml); if (c) put(el, c, RPR); else set('color', { val: m.color.v }); }
      if (m.size) { set('sz', { val: Math.round(m.size.v * 2) }); set('szCs', { val: Math.round(m.size.v * 2) }); }
      if (m.hl) set('highlight', { val: m.hl.v });
      if (m.ul) { const u = m.ul.xml && this.copy(m.ul.xml); if (u) put(el, u, RPR); else set('u', { val: m.ul.v }); }
      if (m.vert) set('vertAlign', { val: m.vert.v });
      return el.firstElementChild ? el : null;
    }

    inline(p, start, el) {
      const WRAP = ['link', 'track', 'control'];
      let stack = []; // open wrappers: {mark, el}
      let run = null, runKey = null;
      const here = () => (stack.length ? stack[stack.length - 1].into : el);
      p.forEach((n, off) => {
        const pos = start + off;
        const want = WRAP.map((w) => n.marks.find((m) => m.type.name === w)).filter(Boolean);
        let k = 0;
        while (k < stack.length && k < want.length && stack[k].mark.eq(want[k])) k++;
        if (k < stack.length || k < want.length) {
          stack = stack.slice(0, k); run = null;
          for (const m of want.slice(k)) { const w = this.wrap(m); here().append(w.el); stack.push({ mark: m, into: w.into }); }
        }
        const ranges = n.marks.filter((m) => m.type.name === 'cmt' || m.type.name === 'bm');
        for (const m of ranges) if (this.first.get(m.type.name + m.attrs.id) === pos) { run = null; here().append(this.edge(m, true)); }

        const gone = stack.some((s) => s.mark.type.name === 'track' && /del|From/.test(s.mark.attrs.kind)), marked = stack.some((s) => s.mark.type.name === 'track');
        if (n.type.name === 'atom' && n.attrs.lvl === 'p') { run = null; here().append(...this.settle(this.copies(n.attrs.xml), marked, gone)); }
        else {
          const fmt = n.marks.filter((m) => !WRAP.includes(m.type.name) && m.type.name !== 'cmt' && m.type.name !== 'bm');
          if (!run || !PM.model.Mark.sameSet(fmt, runKey)) {
            run = this.mk('r'); runKey = fmt;
            const pr = this.rPr(fmt);
            if (pr) run.append(pr);
            here().append(run);
          }
          this.leaf(n, run, gone);
        }
        for (const m of ranges) if (this.last.get(m.type.name + m.attrs.id) === pos) { run = null; here().append(this.edge(m, false)); }
      });
    }
    edge(m, start) {
      if (m.type.name === 'cmt') return this.mk(start ? 'commentRangeStart' : 'commentRangeEnd', { id: m.attrs.id });
      return start ? this.copy(m.attrs.xml) || this.mk('bookmarkStart', { id: m.attrs.id, name: m.attrs.name }) : this.mk('bookmarkEnd', { id: m.attrs.id });
    }
    wrap(m) {
      const a = m.attrs;
      if (m.type.name === 'link') {
        let el = this.copy(a.xml);
        if (!el) {
          el = this.mk('hyperlink', a.anchor ? { anchor: a.anchor } : null);
          if (a.href) el.setAttributeNS(R, 'r:id', this.d.addRel('hyperlink', a.href, true));
        }
        return { el, into: el };
      }
      if (m.type.name === 'track') {
        const make = (id, name) => { const src = Store.get(id), e = this.mk(name || (/ins|To/.test(src.localName) ? 'ins' : 'del')); if (src) for (const t of src.attributes) if (t.namespaceURI === W) e.setAttributeNS(W, 'w:' + t.localName, t.value === 'new' && t.localName === 'id' ? this.freshId() : t.value); return e; };
        const el = make(a.xml, /ins|To/.test(a.kind) ? 'ins' : 'del');
        if (!a.outer) return { el, into: el };
        const o = make(a.outer); o.append(el);
        return { el: o, into: el };
      }
      const el = this.copy(a.xml);
      if (!el) { const s = this.mk('sdt', null, this.mk('sdtPr'), this.mk('sdtContent')); return { el: s, into: kid(s, 'sdtContent') }; }
      drop(kid(el, 'sdtPr'), 'showingPlcHdr');
      return { el, into: kid(el, 'sdtContent') };
    }

    leaf(n, run, deleted) {
      switch (n.type.name) {
        case 'text':
          for (const part of okText(n.text).split(/([\u2011\u00ad])/)) {
            if (part === '\u2011') run.append(this.mk('noBreakHyphen'));
            else if (part === '\u00ad') run.append(this.mk('softHyphen'));
            else if (part) {
              const last = run.lastElementChild, name = deleted ? 'delText' : 't';
              if (last && last.localName === name && last.namespaceURI === W) { last.textContent += part; if (/^\s|\s$/.test(last.textContent)) last.setAttribute('xml:space', 'preserve'); continue; }
              const t = this.mk(name); t.textContent = part;
              if (/^\s|\s$|\s\s/.test(part)) t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
              run.append(t);
            }
          }
          break;
        case 'tab': run.append(this.mk('tab')); break;
        case 'hard_break': run.append(this.mk('br')); break;
        case 'page_break': run.append(this.mk('br', { type: 'page' })); break;
        case 'image': run.append(this.image(n.attrs)); break;
        case 'atom': run.append(...this.settle(this.copies(n.attrs.xml), false, deleted)); break;
      }
    }

    // Inside a tracked change, automatic text has to be written the long way, and deleted words have their own tag.
    settle(list, marked, gone) {
      if (marked) list = list.flatMap((e) => (e.localName !== 'fldSimple' ? [e] : [this.mk('r', null, this.mk('fldChar', { fldCharType: 'begin' })), this.mk('r', null, Object.assign(this.mk('instrText'), { textContent: at(e, 'instr') || '' })), this.mk('r', null, this.mk('fldChar', { fldCharType: 'separate' })), ...kids(e, 'r'), this.mk('r', null, this.mk('fldChar', { fldCharType: 'end' }))]));
      const to = gone ? { t: 'delText', instrText: 'delInstrText' } : { delText: 't', delInstrText: 'instrText' };
      if (!gone && !list.some((e) => /^del/.test(e.localName) || e.getElementsByTagNameNS(W, 'delText').length || e.getElementsByTagNameNS(W, 'delInstrText').length)) return list;
      const swap = (e) => { if (e.namespaceURI === W && to[e.localName]) { const d = this.mk(to[e.localName]); d.textContent = e.textContent; d.setAttribute('xml:space', 'preserve'); if (e.parentNode) e.replaceWith(d); return d; } if (!['drawing', 'pict', 'object', 'AlternateContent'].includes(e.localName)) [...e.children].forEach(swap); return e; };
      return list.map(swap);
    }
    image(a) {
      const el = this.copy(a.xml);
      if (!el) return this.mk('t');
      const drs = el.localName === 'drawing' ? [el] : [...el.getElementsByTagNameNS(W, 'drawing')].slice(0, 1);
      for (const dr of drs) {
        const box = dr.firstElementChild;
        const ext = [...box.children].find((c) => c.localName === 'extent');
        if (!ext) continue;
        const w0 = num(ext.getAttribute('cx')), h0 = num(ext.getAttribute('cy'));
        if (Math.round(w0 / EMU) !== a.w || Math.round(h0 / EMU) !== a.h) {
          const fx = (a.w * EMU) / w0, fy = (a.h * EMU) / h0;
          ext.setAttribute('cx', Math.round(a.w * EMU)); ext.setAttribute('cy', Math.round(a.h * EMU));
          const e2 = dr.getElementsByTagNameNS(NS.A, 'ext');
          for (const e of e2) if (e.hasAttribute('cx')) { e.setAttribute('cx', Math.round(num(e.getAttribute('cx')) * fx)); e.setAttribute('cy', Math.round(num(e.getAttribute('cy')) * fy)); break; }
        }
      }
      return el;
    }

    table(n, pos) {
      const el = this.mk('tbl'), map = PM.tables.TableMap.get(n);
      el.append(this.copy(n.attrs.tblpr) || this.mk('tblPr', null, this.mk('tblW', { w: 0, type: 'auto' })));
      const widths = new Array(map.width).fill(null);
      const seen = new Set();
      map.map.forEach((p, i) => {
        if (seen.has(p)) return;
        seen.add(p);
        const c = n.nodeAt(p), cw = c && c.attrs.colwidth;
        if (cw) cw.forEach((w, k) => { if (w && widths[(i % map.width) + k] == null) widths[(i % map.width) + k] = w * 15; });
      });
      const avg = Math.round((this.d.page.w - this.d.page.left - this.d.page.right) / map.width);
      const grid = widths.map((w) => w || avg);
      el.append(this.mk('tblGrid', null, ...grid.map((w) => this.mk('gridCol', { w }))));
      for (let r = 0; r < map.height; r++) {
        const row = n.child(r), tr = this.mk('tr'), pr = this.copy(row.attrs.trpr);
        if (pr) { drop(pr, 'gridBefore'); drop(pr, 'wBefore'); drop(pr, 'gridAfter'); drop(pr, 'wAfter'); if (pr.firstElementChild) tr.append(pr); }
        for (let c = 0; c < map.width;) {
          const p = map.map[r * map.width + c];
          const cell = n.nodeAt(p), top = r === 0 || map.map[(r - 1) * map.width + c] !== p;
          const span = cell.attrs.colspan;
          const tc = this.mk('tc'), tcPr = this.copy(cell.attrs.tcpr) || this.mk('tcPr');
          const w = grid.slice(c, c + span).reduce((x, y) => x + y, 0);
          const oldW = kid(tcPr, 'tcW');
          if (!oldW || at(oldW, 'type') === 'dxa' || !at(oldW, 'type')) put(tcPr, this.mk('tcW', { w, type: 'dxa' }), TCPR);
          drop(tcPr, 'gridSpan'); drop(tcPr, 'vMerge'); drop(tcPr, 'hMerge');
          if (span > 1) put(tcPr, this.mk('gridSpan', { val: span }), TCPR);
          if (cell.attrs.rowspan > 1) put(tcPr, this.mk('vMerge', top ? { val: 'restart' } : null), TCPR);
          if (cell.attrs.bg) { drop(tcPr, 'shd'); if (cell.attrs.bg !== 'none') put(tcPr, this.mk('shd', { val: 'clear', color: 'auto', fill: cell.attrs.bg }), TCPR); }
          tc.append(tcPr);
          if (top) this.blocks(cell, tc, pos + 1 + p + 1);
          if (!tc.lastElementChild || tc.lastElementChild.localName !== 'p') tc.append(this.mk('p'));
          tr.append(top ? this.hold(cell.attrs.holder, tc) : tc);
          c += span;
        }
        el.append(this.hold(row.attrs.holder, tr));
      }
      return el;
    }
    // Puts a row or cell back inside its content control, if it had one.
    hold(id, el) {
      const s = !this.held.has(id) && this.copy(id);
      if (!s) return el;
      this.held.add(id); kid(s, 'sdtContent').append(el);
      return s;
    }

    // Edits can leave half of a pair behind (a comment start without its end, say). Word can refuse such files.
    repair(body) {
      // Pieces inside drawings are stored twice on purpose, and oddities the file came with are left alone.
      const inDrawing = (e) => { for (let p = e.parentNode; p && p !== body; p = p.parentNode) if (p.namespaceURI === NS.MC || p.localName === 'txbxContent') return true; return false; };
      const all = (n) => [...body.getElementsByTagNameNS(W, n)].filter((e) => !inDrawing(e));
      const odd = {};
      for (const [s, e, ref] of [['commentRangeStart', 'commentRangeEnd', 'commentReference'], ['bookmarkStart', 'bookmarkEnd']]) {
        const n = {}, get = (k, f) => { for (const x of (this.part ? this.part.base : this.d.body).getElementsByTagNameNS(W, k)) f(at(x, 'id')); };
        get(s, (i) => { (n[i] = n[i] || [0, 0, 0])[0]++; }); get(e, (i) => { (n[i] = n[i] || [0, 0, 0])[1]++; });
        if (ref) get(ref, (i) => { (n[i] = n[i] || [0, 0, 0])[2]++; });
        odd[s] = new Set(Object.keys(n).filter((i) => n[i][0] !== n[i][1] || n[i][0] > 1 || n[i][2] > 1));
      }
      const idOf = (e) => at(e, 'id');
      for (const [s, e, ref] of [['commentRangeStart', 'commentRangeEnd', 'commentReference'], ['bookmarkStart', 'bookmarkEnd']]) {
        const keep = (list, last) => { const m = new Map(); for (const x of list) { const o = m.get(idOf(x)); if (o && !last) { x.remove(); continue; } if (o) o.remove(); m.set(idOf(x), x); } return m; };
        const fine = (x) => !odd[s].has(idOf(x));
        const st = keep(all(s).filter(fine)), en = keep(all(e).filter(fine), true);
        for (const [id, x] of st) if (!en.has(id)) x.remove();
        for (const [id, x] of en) if (!st.has(id)) x.remove();
        for (const [id, x] of st) if (en.has(id) && x.compareDocumentPosition(en.get(id)) & Node.DOCUMENT_POSITION_PRECEDING) { x.remove(); en.get(id).remove(); }
        // A comment whose flag was deleted loses its colored stretch of text too.
        if (ref) { const have = new Set(all(ref).map(idOf)), first = new Set([...(this.part ? this.part.base : this.d.body).getElementsByTagNameNS(W, ref)].map(idOf)), made = this.d.made && this.d.made.comment; for (const x of [...all(s), ...all(e)]) if (!have.has(idOf(x)) && (first.has(idOf(x)) || (made && made.has(idOf(x))))) x.remove(); }
        if (ref) { const seen = new Set(); for (const x of all(ref).filter(fine)) if (seen.has(idOf(x))) x.remove(); else seen.add(idOf(x)); }
      }
      const names = new Set();
      for (const b of all('bookmarkStart')) { const n = at(b, 'name'); if (names.has(n)) { const id = idOf(b); b.remove(); all('bookmarkEnd').filter((x) => idOf(x) === id).forEach((x) => x.remove()); } names.add(n); }
      // Automatic fields need a begin and an end.
      const stack = [];
      for (const f of all('fldChar')) {
        const t = at(f, 'fldCharType');
        if (t === 'begin') stack.push([f]); else if (!stack.length) f.remove();
        else { stack[stack.length - 1].push(f); if (t === 'end') stack.pop(); }
      }
      for (const fs of stack) {
        const from = fs[0];
        const until = fs[1];
        for (const i of all('instrText')) if (from.compareDocumentPosition(i) & 4 && (!until || until.compareDocumentPosition(i) & 2)) i.remove();
        fs.forEach((f) => f.remove());
      }
      // Copied pictures and notes need their own numbers.
      const ids = new Set(); let top = 1;
      const WP = NS.WP, props = [...body.getElementsByTagNameNS(WP, 'docPr')];
      props.forEach((p) => { top = Math.max(top, +p.getAttribute('id') || 0); });
      props.forEach((p) => { const i = p.getAttribute('id'); if (ids.has(i) && !this.origDup(i)) p.setAttribute('id', ++top); ids.add(i); });
      for (const kind of ['footnote', 'endnote']) {
        const part = this.d[kind + 's'], seen = new Set();
        if (!part) continue;
        for (const r of all(kind + 'Reference')) {
          const id = idOf(r);
          if (!seen.has(id)) { seen.add(id); continue; }
          const src = kids(part.documentElement, kind).find((x) => at(x, 'id') === id);
          if (!src) { r.remove(); continue; }
          const next = String(Math.max(...kids(part.documentElement, kind).map((x) => num(at(x, 'id')) || 0)) + 1);
          const c = src.cloneNode(true); c.setAttributeNS(W, 'w:id', next);
          part.documentElement.append(c); r.setAttributeNS(W, 'w:id', next); seen.add(next);
          this.d.touched.add(this.d[kind + 'sPath']);
        }
      }
    }
    origDup(id) {
      if (!this.dups) { const s = new Set(); this.dups = new Set(); for (const p of (this.part ? this.part.base : this.d.xml).getElementsByTagNameNS(NS.WP, 'docPr')) { const i = p.getAttribute('id'); if (s.has(i)) this.dups.add(i); s.add(i); } }
      return this.dups.has(id);
    }

    // Writes edited blocks back into a header, footer, note or text box.
    fill() {
      const { base } = this.part, hold = base.cloneNode(false);
      this.blocks(this.doc, hold, 0); this.repair(hold);
      return [...hold.childNodes];
    }
    build() {
      const body = kid(this.x.documentElement, 'body'), sect = kid(body, 'sectPr');
      while (body.firstChild) body.firstChild.remove();
      this.blocks(this.doc, body, 0);
      const own = this.doc.attrs && this.doc.attrs.sect && this.copy(this.doc.attrs.sect);
      if (own || sect) body.append(own || sect);
      this.repair(body);
      return this.x;
    }
  }
  const kidOrNull = (id) => Store.get(id);

  DE.Writer = Writer;
  DE.save = async (d, doc) => {
    const zip = d.zip.copy();
    const edited = doc !== d.first && !doc.eq(d.first);
    if (!edited && !d.partRev) return zip.write();
    let x = d.xml;
    if (edited) { x = new Writer(d, doc).build(); zip.set(d.main, DE.toXml(x)); }
    for (const p of d.touched) if (d.parts.has(p)) zip.set(p, DE.toXml(d.parts.get(p)));
    dropNotes(d, zip, x);
    if (edited) await cleanPictures(d, zip, x);
    return zip.write();
  };

  // A comment or note that was deleted from the text should not stay hidden inside the file.
  function dropNotes(d, zip, x) {
    const ids = (doc, n) => new Set([...doc.getElementsByTagNameNS(W, n)].map((e) => at(e, 'id')));
    for (const kind of ['comment', 'footnote', 'endnote']) {
      const part = d[kind + 's']; if (!part) continue;
      const now = ids(x, kind + 'Reference'), before = ids(d.xml, kind + 'Reference'), made = (d.made && d.made[kind]) || new Set();
      const gone = kids(part.documentElement, kind).map((e) => at(e, 'id')).filter((i) => !now.has(i) && (before.has(i) || made.has(i)));
      if (!gone.length) continue;
      const out = part.cloneNode(true), paras = new Set();
      for (const e of kids(out.documentElement, kind)) if (gone.includes(at(e, 'id'))) { kids(e, 'p').forEach((p) => { const i = p.getAttributeNS(DE.W14, 'paraId'); if (i) paras.add(i); }); e.remove(); }
      zip.set(d[kind + 'sPath'], DE.toXml(out));
      if (kind === 'comment') for (const k of ['commentsExtended', 'commentsIds']) if (d[k] && paras.size) { const c = d[k].cloneNode(true); for (const e of [...c.documentElement.children]) if ([...e.attributes].some((a) => a.localName === 'paraId' && paras.has(a.value))) e.remove(); zip.set(d[k + 'Path'], DE.toXml(c)); }
    }
  }

  // A picture that was deleted from the page should not stay hidden inside the file.
  async function cleanPictures(d, zip, x) {
    const used = new Set(), before = new Set();
    const scan = (doc, set) => { const w = document.createTreeWalker ? doc.createTreeWalker(doc, 1) : null; for (let e = w.nextNode(); e; e = w.nextNode()) for (const a of e.attributes) if (a.namespaceURI === R) set.add(a.value); };
    scan(x, used); scan(d.xml, before);
    const file = d.relPath(d.main), rels = d.parts.get(file);
    if (!rels) return;
    const out = rels.cloneNode(true);
    let changed = false;
    const gone = [];
    for (const r of [...out.getElementsByTagNameNS(NS.PR, 'Relationship')]) {
      const id = r.getAttribute('Id'), info = d.rels.get(id);
      const ours = info && d.media.has(d.main + '|' + id);
      if (!info || info.type !== 'image' || info.external || used.has(id) || !(before.has(id) || ours)) continue;
      r.remove(); changed = true; gone.push(info.target);
    }
    if (!changed) return;
    zip.set(file, DE.toXml(out));
    for (const t of gone) {
      const base = t.split('/').pop();
      let still = [...out.getElementsByTagNameNS(NS.PR, 'Relationship')].some((r) => r.getAttribute('Target').endsWith(base));
      for (const h of d.hf.values()) for (const r of h.rels.values()) if (r.target === t) still = true;
      for (const [k, v] of zip.entries) if (/\.rels$/.test(k) && k !== file && v.raw !== undefined && !d.parts.has(k) && ((await zip.text(k)) || '').includes(base)) still = true;
      for (const m of d.relMaps.entries()) if (m[0] !== d.main) for (const r of m[1].values()) if (r.target === t) still = true;
      if (!still) zip.remove(t);
    }
  }
})();
