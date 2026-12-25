// Turns the Word file's XML into the editor's document.
(function () {
  const DE = window.DE, { NS, kid, kids, at, num, Store } = DE;
  const { W, R } = NS;
  const WP = (NS.WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing');
  const MC = (NS.MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006');
  const V = 'urn:schemas-microsoft-com:vml';
  const EMU = 9525; // file units per pixel

  const shell = (el) => el.cloneNode(false);
  const MARKERS = new Set(['bookmarkStart', 'bookmarkEnd', 'commentRangeStart', 'commentRangeEnd', 'permStart', 'permEnd', 'moveFromRangeStart', 'moveFromRangeEnd', 'moveToRangeStart', 'moveToRangeEnd',
    'customXmlInsRangeStart', 'customXmlInsRangeEnd', 'customXmlDelRangeStart', 'customXmlDelRangeEnd']);
  const fld = (r) => kids(r, 'fldChar').map((f) => at(f, 'fldCharType'));
  const plain = (el) => [...el.getElementsByTagNameNS(W, 't')].map((t) => t.textContent).join('');

  class Reader {
    constructor(d, path) {
      this.d = d; this.path = path || d.main; this.s = DE.schema; this.orig = [];
      this.open = new Map(); // comment and bookmark ranges that are open right now
      this.names = new Map();
    }
    mark(name, attrs) { return this.s.marks[name].create(attrs); }

    blocks(parent) {
      const out = []; let pre = [];
      for (const el of parent.children) {
        let node = null;
        if (el.namespaceURI === W) {
          const n = el.localName;
          if (n === 'p') node = this.paragraph(el);
          else if (n === 'tbl') node = this.table(el);
          else if (n === 'sdt') {
            const inner = this.blocks(kid(el, 'sdtContent') || el);
            node = inner.length && kid(el, 'sdtContent') ? this.s.nodes.wrapper.create({ xml: Store.put(this.sdtShell(el)) }, inner) : this.kept(el);
          } else if (MARKERS.has(n)) { this.range(el); pre.push(el); continue; }
          else if (['sectPr', 'tcPr', 'proofErr', 'sdtPr', 'sdtEndPr'].includes(n)) continue;
          else node = this.kept(el);
        } else node = this.kept(el);
        const set = pre.length ? { pre: Store.put(pre) } : {};
        pre = [];
        out.push([el, node, set]);
      }
      if (pre.length && out.length) out[out.length - 1][2].post = Store.put(pre);
      return out.map(([el, node, set]) => {
        const oid = this.orig.length;
        const n = node.type.create({ ...node.attrs, ...set, oid }, node.content, node.marks);
        this.orig.push({ el, node: n });
        return n;
      });
    }
    kept(el) {
      const t = plain(el).trim();
      return this.s.nodes.kept.create({ xml: Store.put(el), text: t.length > 200 ? t.slice(0, 200) + '…' : t });
    }
    sdtShell(el) {
      const c = shell(el);
      for (const k of kids(el)) c.append(k.localName === 'sdtContent' ? shell(k) : k.cloneNode(true));
      return c;
    }

    paragraph(p) {
      const pPr = kid(p, 'pPr');
      const v = this.d.paraProps(pPr), attrs = {};
      for (const k of DE.paraDirect) if (v[k] != null) attrs[k] = v[k];
      const st = at(kid(pPr, 'pStyle'), 'val');
      if (st && this.d.styleMap.has(st) && st !== this.d.defP) attrs.style = st;
      if (pPr) attrs.ppr = Store.put(pPr.cloneNode(true), !!kid(pPr, 'sectPr'));
      const end = kid(pPr, 'rPr'), pe = kid(end, 'del') || kid(end, 'ins') || kid(end, 'moveFrom') || kid(end, 'moveTo');
      if (pe) attrs.pm = { k: /ins|To/.test(pe.localName) ? 'ins' : 'del', who: at(pe, 'author') || '', when: at(pe, 'date') || '' };
      this.bm = [];
      const content = this.inline(p, []);
      if (this.bm.length) attrs.bm = Store.put(this.bm);
      return this.s.nodes.paragraph.create(attrs, content);
    }

    // Comment and bookmark ranges become a mark on the text they cover.
    range(el) {
      const n = el.localName, id = at(el, 'id');
      if (n === 'commentRangeStart') this.open.set('c' + id, this.mark('cmt', { id }));
      else if (n === 'commentRangeEnd') this.open.delete('c' + id);
      else if (n === 'bookmarkStart') this.open.set('b' + id, this.mark('bm', { id, name: at(el, 'name') || '', xml: Store.put(el.cloneNode(false)) }));
      else if (n === 'bookmarkEnd') {
        const m = this.open.get('b' + id);
        if (m && this.bm && !this.names.has(id)) this.bm.push(Store.get(m.attrs.xml), el.cloneNode(false)); // covers no text: a single point
        this.open.delete('b' + id);
      }
    }
    leaf(node, marks) {
      let set = PM.model.Mark.none;
      for (const m of marks) set = m.addToSet(set);
      for (const m of this.open.values()) { set = m.addToSet(set); if (m.type.name === 'bm') this.names.set(m.attrs.id, 1); }
      return node.mark(set);
    }

    inline(parent, marks) {
      const out = [], list = [...parent.children];
      for (let i = 0; i < list.length; i++) {
        const el = list[i], n = el.localName;
        if (el.namespaceURI === NS.M) { out.push(this.leaf(this.atom('math', [el], 'p', [...el.getElementsByTagNameNS(NS.M, 't')].map((t) => t.textContent).join('')), marks)); continue; }
        if (el.namespaceURI !== W) { if (el.namespaceURI === MC) out.push(this.leaf(this.atom('object', [el], 'p', plain(el).slice(0, 80)), marks)); continue; }
        if (n === 'pPr' || n === 'proofErr' || n === 'permStart' || n === 'permEnd') continue;
        if (MARKERS.has(n)) { this.range(el); continue; }
        if (n === 'r') {
          const f = fld(el);
          if (f.includes('begin')) {
            // Find the matching end so the whole automatic field stays in one piece.
            let depth = 0, j = i, done = -1;
            for (; j < list.length && done < 0; j++) {
              if (list[j].namespaceURI !== W) continue;
              for (const c of list[j].localName === 'r' ? [list[j]] : list[j].getElementsByTagNameNS(W, 'r')) for (const t of fld(c)) { if (t === 'begin') depth++; if (t === 'end') depth--; if (depth === 0) { done = j; } }
            }
            if (done >= 0) {
              const els = list.slice(i, done + 1);
              els.forEach((e) => { if (MARKERS.has(e.localName)) this.range(e); });
              const node = this.atom('field', els, 'p', '');
              const text = DE.staticRuns(els).textContent;
              out.push(this.leaf(node.type.create({ ...node.attrs, text }), marks));
              i = done; continue;
            }
          }
          this.run(el, marks, out);
        } else if (n === 'hyperlink') {
          const rel = this.d.rels.get(el.getAttributeNS(R, 'id'));
          const href = rel && rel.external ? rel.target : '';
          out.push(...this.inline(el, [...marks, this.mark('link', { href, anchor: at(el, 'anchor') || '', xml: Store.put(shell(el)) })]));
        } else if (n === 'ins' || n === 'del' || n === 'moveFrom' || n === 'moveTo') {
          // Text one person added and another deleted carries both facts.
          const up = marks.find((m) => m.type.name === 'track');
          out.push(...this.inline(el, [...marks.filter((m) => m !== up), this.mark('track', { kind: n, xml: Store.put(shell(el)), who: at(el, 'author') || '', when: at(el, 'date') || '', outer: up ? up.attrs.xml : '' })]));
        } else if (n === 'sdt') {
          const c = kid(el, 'sdtContent'), pr = kid(el, 'sdtPr');
          const simple = c && kids(c).length && kids(c).every((x) => x.localName === 'r' && kids(x).every((y) => ['rPr', 't', 'tab', 'br'].includes(y.localName))) &&
            ![...pr.children].some((x) => /checkbox|dropDownList|comboBox|date|picture|citation|docPartObj|repeating/i.test(x.localName)) && !/^MENDELEY|^Mendeley/.test(at(kid(pr, 'tag'), 'val') || '') && plain(c);
          if (simple) out.push(...this.inline(c, [...marks, this.mark('control', { xml: Store.put(this.sdtShell(el)) })]));
          else out.push(this.leaf(this.atom('control', [el], 'p', plain(el)), marks));
        } else if (n === 'fldSimple') out.push(this.leaf(this.atom('field', [el], 'p', plain(el)), marks));
        else if (n === 'smartTag' || n === 'customXml') out.push(...this.inline(el, marks));
        else if (n === 'smartTagPr' || n === 'customXmlPr') continue;
        else out.push(this.leaf(this.atom('object', [el], 'p', plain(el).slice(0, 80)), marks));
      }
      return out;
    }
    atom(kind, els, lvl, text) { return this.s.nodes.atom.create({ kind, lvl, text: text || '', xml: Store.put(els.map((e) => e.cloneNode(true))) }); }

    // Text formatting: the settings the app can edit become marks, the rest is carried along.
    runMarks(rPr) {
      const out = [];
      if (!rPr) return out;
      const rest = rPr.cloneNode(true), p = this.d.runProps(rPr);
      const take = (n) => { const e = kid(rest, n); if (e) e.remove(); return e; };
      if (p.font) { const e = take('rFonts'); out.push(this.mark('font', { v: p.font, xml: Store.put(e) })); }
      if (p.size) { take('sz'); out.push(this.mark('size', { v: p.size })); }
      if (p.color) { const e = take('color'); out.push(this.mark('color', { v: p.color, xml: Store.put(e) })); }
      if (p.hl) { take('highlight'); out.push(this.mark('hl', { v: p.hl })); }
      if (p.bold != null) { take('b'); out.push(this.mark('bold', { v: p.bold })); }
      if (p.italic != null) { take('i'); out.push(this.mark('italic', { v: p.italic })); }
      if (p.ul) { const e = take('u'); out.push(this.mark('ul', { v: p.ul, xml: Store.put(e) })); }
      if (kid(rest, 'strike')) { const v = DE.isOn(take('strike')); out.push(this.mark('strike', { v })); }
      if (p.vert) { take('vertAlign'); out.push(this.mark('vert', { v: p.vert })); }
      if (rest.firstElementChild) out.push(this.mark('rpr', { xml: Store.put(rest) }));
      return out;
    }

    run(r, marks, out) {
      const all = [...marks, ...this.runMarks(kid(r, 'rPr'))], N = this.s.nodes;
      const add = (node) => out.push(this.leaf(node, all));
      let text = '';
      const flush = () => { if (text) { add(this.s.text(text)); text = ''; } };
      for (const c of r.children) {
        const n = c.localName;
        if (c.namespaceURI === MC && n === 'AlternateContent') { flush(); this.picture(c, add); continue; }
        if (c.namespaceURI !== W) continue;
        if (n === 't' || n === 'delText') {
          let t = c.textContent;
          if (c.getAttribute('xml:space') !== 'preserve') t = t.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '');
          text += t.replace(/[\r\n\t]+/g, ' ');
        } else if (n === 'noBreakHyphen') text += '\u2011';
        else if (n === 'softHyphen') text += '\u00ad';
        else if (n === 'rPr' || n === 'lastRenderedPageBreak' || n === 'annotationRef' || n === 'footnoteRef' || n === 'endnoteRef' || n === 'separator' || n === 'continuationSeparator') continue;
        else {
          flush();
          if (n === 'tab') add(N.tab.create());
          else if (n === 'cr' || (n === 'br' && !['page', 'column'].includes(at(c, 'type')))) add(N.hard_break.create());
          else if (n === 'br' && at(c, 'type') === 'page') add(N.page_break.create());
          else if (n === 'sym') add(this.atom('sym', [c], 'r', DE.symbolChar(parseInt(at(c, 'char'), 16) || 63, at(c, 'font') || '')));
          else if (n === 'footnoteReference' || n === 'endnoteReference') add(this.atom('note', [c], 'r', this.noteNo(n[0], at(c, 'id'))));
          else if (n === 'commentReference') add(this.atom('comment', [c], 'r', at(c, 'id')));
          else if (n === 'drawing' || n === 'pict' || n === 'object') this.picture(c, add);
          else if (n === 'pgNum') add(this.atom('field', [c], 'r', '1'));
          else if (n === 'instrText' || n === 'fldChar' || n === 'delInstrText') add(this.atom('mark', [c], 'r', ''));
          else if (n === 'br') add(this.atom('colbreak', [c], 'r', ''));
          else if (n === 'ptab') add(this.atom('gap', [c], 'r', '\u2003'));
          else add(this.atom('object', [c], 'r', ''));
        }
      }
      flush();
    }
    noteNo(kind, id) {
      if (!this.noteIds) this.noteIds = { f: [], e: [] };
      const l = this.noteIds[kind]; let i = l.indexOf(id);
      if (i < 0) i = l.push(id) - 1;
      return kind === 'e' ? DE.formatNumber(i + 1, 'lowerRoman') : String(i + 1);
    }

    picture(el, add) {
      const wrap = Store.put(el.cloneNode(true));
      let dr = el.localName === 'drawing' ? el : null;
      if (el.localName === 'AlternateContent') {
        const ch = [...el.children].find((c) => c.localName === 'Choice');
        dr = ch && ch.getElementsByTagNameNS(W, 'drawing')[0];
      }
      const img = { xml: wrap };
      if (dr) {
        const box = dr.firstElementChild, ext = [...box.children].find((c) => c.localName === 'extent');
        if (ext) { img.w = Math.max(1, Math.round(num(ext.getAttribute('cx')) / EMU)); img.h = Math.max(1, Math.round(num(ext.getAttribute('cy')) / EMU)); }
        const pr = [...box.children].find((c) => c.localName === 'docPr');
        img.alt = (pr && pr.getAttribute('descr')) || '';
        const blips = dr.getElementsByTagNameNS(NS.A, 'blip'), uri = dr.getElementsByTagNameNS(NS.A, 'graphicData')[0];
        const isPic = uri && /\/picture$/.test(uri.getAttribute('uri') || '');
        if (blips.length && isPic) img.src = this.d.mediaUrl(blips[0].getAttributeNS(R, 'embed'), this.path);
        if (!img.src) {
          const u = (uri && uri.getAttribute('uri')) || '', t = plain(dr).trim();
          img.label = /chart/.test(u) ? 'Chart' : /diagram/.test(u) ? 'Diagram' : isPic ? 'Picture' : t || 'Shape';
        }
        if (isPic) { const p = uri.firstElementChild; if (p && img.src && DE.Drawing.fancy(p)) img.drawn = true; } else if (img.w) img.drawn = !!DE.Drawing.piece(wrap, img.w, img.h, this.path);
        if (box.localName === 'anchor') {
          if (img.label === 'Shape' && !img.drawn) img.mini = true;
          const has = (n) => [...box.children].some((c) => c.localName === n);
          const h = [...box.children].find((c) => c.localName === 'positionH');
          const right = h && (/right|outside/.test(h.textContent) || num(h.textContent) / EMU > 260);
          img.float = has('wrapTopAndBottom') ? 'block' : has('wrapSquare') || has('wrapTight') || has('wrapThrough') ? (right ? 'right' : 'left') : null;
        }
      } else {
        const im = el.getElementsByTagNameNS(V, 'imagedata')[0], sh = im ? im.parentNode : DE.Drawing.vmlOf(el) || el.getElementsByTagNameNS(V, '*')[0];
        const st = (sh && sh.getAttribute && sh.getAttribute('style')) || '';
        const dim = (k) => { const m = new RegExp(`(?:^|;)\\s*${k}:([\\d.]+)(pt|in|px)?`).exec(st); return m ? Math.round(m[1] * ({ pt: 4 / 3, in: 96 }[m[2]] || 1)) : null; };
        img.w = dim('width') || 120; img.h = dim('height') || 40;
        if (im) img.src = this.d.mediaUrl(im.getAttributeNS(R, 'id'), this.path);
        if (!img.src) img.label = im ? 'Picture' : plain(el).trim() || 'Shape';
        if (!im || el.getElementsByTagNameNS(V, 'group').length) { const v = DE.Drawing.vmlOf(el); if (v && v.localName === 'line') { img.w = img.h = 1; } img.drawn = !!v && !!DE.Drawing.piece(wrap, img.w, img.h, this.path); }
        if (img.label === 'Shape' && !img.drawn && /position:\s*absolute/.test(st)) img.mini = true;
      }
      if (this.path !== this.d.main) img.part = this.path;
      if (img.drawn || img.src) { const s = DE.Drawing.spotOf(el); if (s) img.spot = JSON.stringify(s); }
      if (img.label && img.label.length > 160) img.label = img.label.slice(0, 160) + '…';
      add(this.s.nodes.image.create(img));
    }

    table(t) {
      const N = this.s.nodes, grid = kids(kid(t, 'tblGrid'), 'gridCol').map((g) => num(at(g, 'w')) || 0);
      const rows = []; const open = new Map(); // column -> cell that continues downward
      const trs = [];
      const only = (sdt, name) => { const c = kids(kid(sdt, 'sdtContent')); return c.length === 1 && c[0].localName === name; }, holder = new Map();
      const collect = (el) => { for (const c of kids(el)) if (c.localName === 'tr') trs.push(c); else if (c.localName === 'sdt') { if (only(c, 'tr')) holder.set(kid(kid(c, 'sdtContent'), 'tr'), Store.put(this.sdtShell(c))); collect(kid(c, 'sdtContent')); } else if (['ins', 'del', 'customXml'].includes(c.localName)) collect(c); };
      collect(t);
      for (const tr of trs) {
        const trPr = kid(tr, 'trPr'), cells = []; let col = num(at(kid(trPr, 'gridBefore'), 'val')) || 0;
        const tcs = [];
        const cc = (el) => { for (const c of kids(el)) if (c.localName === 'tc') tcs.push(c); else if (c.localName === 'sdt') { if (only(c, 'tc')) holder.set(kid(kid(c, 'sdtContent'), 'tc'), Store.put(this.sdtShell(c))); cc(kid(c, 'sdtContent')); } else if (c.localName === 'customXml') cc(c); };
        cc(tr);
        for (const tc of tcs) {
          const pr = kid(tc, 'tcPr'), span = Math.max(1, num(at(kid(pr, 'gridSpan'), 'val')) || 1), vm = kid(pr, 'vMerge');
          const up = open.get(col);
          if (vm && at(vm, 'val') !== 'restart' && up && up.span === span) { up.attrs.rowspan++; col += span; continue; }
          const widths = grid.slice(col, col + span).map((w) => Math.max(8, Math.round(w / 15)));
          const attrs = { colspan: span, rowspan: 1, colwidth: widths.length === span && widths.every((w) => w > 8) ? widths : null, tcpr: pr ? Store.put(pr.cloneNode(true)) : '', holder: holder.get(tc) || '' };
          let content = this.blocks(tc);
          if (!content.length) content = [N.paragraph.create()];
          const cell = { attrs, content, span };
          cells.push(cell);
          for (let i = 0; i < span; i++) open.delete(col + i);
          if (vm) open.set(col, cell);
          col += span;
        }
        rows.push({ trpr: trPr ? Store.put(trPr.cloneNode(true)) : '', holder: holder.get(tr) || '', cells });
      }
      if (!rows.length || rows.every((r) => !r.cells.length)) return this.kept(t);
      const node = N.table.create({ tblpr: kid(t, 'tblPr') ? Store.put(kid(t, 'tblPr').cloneNode(true)) : '' },
        rows.map((r) => N.table_row.create({ trpr: r.trpr, holder: r.holder }, r.cells.map((c) => N.table_cell.create(c.attrs, c.content)))));
      return node;
    }

    static read(d) {
      const r = new Reader(d);
      let content = r.blocks(d.body);
      if (!content.length) content = [DE.schema.nodes.paragraph.create()];
      const doc = DE.schema.nodes.doc.create(null, content);
      d.orig = r.orig; d.first = doc;
      return doc;
    }
  }
  DE.Reader = Reader;
})();
