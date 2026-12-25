// Lays the text out on pages: works out where each page ends, leaves room there,
// and draws page edges, headers and footers on a separate layer.
(function () {
  const DE = window.DE, { px, kid, at, Store } = DE;
  const { Plugin, PluginKey } = PM.state, { Decoration, DecorationSet } = PM.view;
  const key = (DE.pagesKey = new PluginKey('pages'));

  DE.pagesPlugin = () => new Plugin({
    key,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, set) { const m = tr.getMeta(key); return m ? m.set : tr.docChanged ? set.map(tr.mapping, tr.doc) : set; },
    },
    props: { decorations(s) { return key.getState(s); } },
  });

  // Blocks in a section with another page width are moved and narrowed to fit that page.
  const sectKey = new PluginKey('sections'), endKey = new PluginKey('endnotes');
  const layerPlugin = (k) => new Plugin({ key: k, state: { init: () => DecorationSet.empty, apply(tr, set) { const m = tr.getMeta(k); return m ? m.set : tr.docChanged ? set.map(tr.mapping, tr.doc) : set; } }, props: { decorations(s) { return k.getState(s); } } });
  DE.sectionPlugins = () => [layerPlugin(sectKey), layerPlugin(endKey)];
  const NOTE_GAP = 15; // room for the short line above the first note on a page

  function spacer(kind, h) {
    const e = document.createElement(kind === 'row' ? 'tr' : kind === 'inline' ? 'span' : 'div');
    e.className = 'pgap'; e.contentEditable = 'false'; e.setAttribute('aria-hidden', 'true');
    const box = kind === 'row' ? e.appendChild(document.createElement('td')) : e;
    if (kind === 'row') box.colSpan = 100;
    box.style.height = `calc(${h}px + var(--gut))`;
    return e;
  }

  DE.Pages = class {
    constructor(view, sheet, layer, onCount) {
      Object.assign(this, { view, sheet, layer, onCount, sig: '', timer: 0, count: 1, tabSig: new WeakMap(), boxes: new Map(), sectOf: [0], firstOf: [true], S: [] });
      // Headers and footers go behind the text, so that a watermark does not cover it.
      this.back = sheet.querySelector('.back') || sheet.insertBefore(Object.assign(document.createElement('div'), { className: 'layer back' }), sheet.firstChild); this.back.textContent = ''; this.back.setAttribute('aria-hidden', 'true');
      this.setup();
    }
    destroy() { clearTimeout(this.timer); }
    // Reads the page setup of every section. The sheet is as wide as the widest page.
    setup() {
      const list = DE.cur.sectionList(this.view.state.doc), sig = JSON.stringify(list.map(({ el, ...p }) => p)) + (DE.cur.partRev || 0);
      if (sig === this.setSig) return false;
      this.setSig = sig; this.boxes.clear();
      this.S = list.map((g) => ({ ...g, w: px(g.w), h: px(g.h), top: px(g.top), bottom: px(g.bottom), left: px(g.left), right: px(g.right), header: px(g.header), footer: px(g.footer) }));
      const body = (g) => g.w - g.left - g.right, W = Math.max(...this.S.map((g) => g.w)), main = this.S.reduce((a, b) => (body(b) > body(a) + 0.5 ? b : a));
      this.g = { ...main, w: W, left: (W - main.w) / 2 + main.left, right: (W - main.w) / 2 + main.right };
      this.mixed = this.S.some((g) => Math.abs(g.w - W) > 1 || Math.abs(g.h - this.S[0].h) > 1);
      DE.cur.page = list[list.length - 1];
      this.sheet.style.width = W + 'px';
      this.view.dom.style.padding = `0 ${this.g.right}px 0 ${this.g.left}px`;
      let print = document.getElementById('print-size');
      if (!print) { print = document.createElement('style'); print.id = 'print-size'; document.head.append(print); }
      const pt = (v) => Math.round(v * 75) / 100;
      print.textContent = `@page{size:${pt(this.S[0].w)}pt ${pt(this.S[0].h)}pt;margin:0}` + (this.mixed ? this.S.map((g, i) => `@page s${i}{size:${pt(g.w)}pt ${pt(g.h)}pt;margin:0}`).join('') : '');
      return true;
    }
    // Moves blocks that belong to a section with other margins or another page width.
    shift() {
      const { doc } = this.view.state, base = this.g, W = base.w, cw = W - base.left - base.right, out = [];
      let n = 0;
      if (this.S.length > 1) {
        const walk = (parent, offset) => parent.forEach((node, off) => {
          const g = this.S[Math.min(n, this.S.length - 1)], dx = (W - g.w) / 2 + g.left - base.left, less = cw - (g.w - g.left - g.right), pos = offset + off;
          if (node.type.name === 'wrapper') { walk(node, pos + 1); return; }
          if (Math.abs(dx) > 0.5 || less > 0.5) out.push(Decoration.node(pos, pos + node.nodeSize, { class: 'moved', style: `left:${Math.round(dx * 100) / 100}px;--less:${Math.round(Math.max(0, less) * 100) / 100}px` }));
          const ppr = node.type.name === 'paragraph' && node.attrs.ppr && Store.get(node.attrs.ppr);
          if (ppr && kid(ppr, 'sectPr')) n++;
        });
        walk(doc, 0);
      }
      const old = sectKey.getState(this.view.state).find(), same = old.length === out.length && out.every((d, i) => d.from === old[i].from && d.to === old[i].to && d.type.attrs.style === old[i].type.attrs.style);
      if (!same) this.view.dispatch(this.view.state.tr.setMeta(sectKey, { set: DecorationSet.create(doc, out) }).setMeta(key, { set: key.getState(this.view.state) }).setMeta('addToHistory', false));
    }
    // Headers, footers and notes, drawn from their own parts of the file.
    render(nodesOf, width, cls) {
      const box = document.createElement('div');
      box.className = 'page ' + cls; box.style.width = width + 'px';
      try { box.append(PM.model.DOMSerializer.fromSchema(DE.schema).serializeFragment(PM.model.Fragment.from(nodesOf()))); } catch (e) { return null; }
      this.layer.append(box);
      box.querySelectorAll('p').forEach((p) => { if (!p.childNodes.length) p.append(document.createElement('br')); DE.fitTabs(p, this.zoom()); });
      const height = box.getBoundingClientRect().height / this.zoom();
      box.remove();
      return { box, height };
    }
    hfBox(id, g) {
      const h = id && DE.cur.hf.get(id); if (!h) return null;
      const w = g.w - g.left - g.right, k = 'h' + id + '|' + w;
      if (!this.boxes.has(k)) this.boxes.set(k, this.render(() => new DE.Reader(DE.cur, h.path).blocks(h.xml.documentElement), w, 'hf'));
      return this.boxes.get(k);
    }
    noteBox(id, g, label) {
      const kind = id[0] === 'f' ? 'footnote' : 'endnote', part = DE.cur[kind + 's'], w = g.w - g.left - g.right, k = 'n' + id + '|' + w + '|' + label;
      if (!this.boxes.has(k)) {
        const e = part && DE.kids(part.documentElement, kind).find((x) => at(x, 'id') === id.slice(1));
        const b = e ? this.render(() => new DE.Reader(DE.cur, DE.cur[kind + 'sPath']).blocks(e), w, 'fnote') : null;
        if (b) { b.box.dataset.for = id; const s = document.createElement('sup'); s.textContent = label; const p = b.box.querySelector('p'); if (p) p.prepend(s); }
        this.boxes.set(k, b);
      }
      return this.boxes.get(k);
    }
    sect(page) { return this.S[Math.min(this.sectOf[page - 1] ?? 0, this.S.length - 1)]; }
    // Which header or footer a page uses: first page, even page or the usual one.
    kindOf(kind, page) {
      const g = this.sect(page);
      return kind + (g.titlePg && this.firstOf[page - 1] ? '-first' : DE.cur.evenOdd && this.noOf(page) % 2 === 0 ? '-even' : '-default');
    }
    pick(kind, page) { const g = this.sect(page); return this.hfBox(g.refs[this.kindOf(kind, page)], g); }
    // The printed number of a page, which can start again in a new section.
    noOf(page) { let n = 0; for (let p = 1; p <= page; p++) { const g = this.sect(p); n = this.firstOf[p - 1] && g.start != null ? g.start : n + 1; } return n; }
    topOf(page) { const g = this.sect(page), h = this.pick('header', page); return Math.max(g.top, h ? g.header + h.height : 0); }
    bottomOf(page) { const g = this.sect(page), f = this.pick('footer', page); return Math.max(g.bottom, f ? g.footer + f.height : 0); }
    zoom() { const r = this.sheet.getBoundingClientRect(); return r.width / this.g.w || 1; }

    later(ms = 220) { clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), ms); }

    run() {
      const { view } = this;
      if (view.isDestroyed) return;
      if (view.composing) return this.later();
      this.setup(); this.shift(); this.endnotes(); this.tabs();
      const dom = view.dom, z = this.zoom(), scroller = this.sheet.closest('.desk'), keep = scroller && scroller.scrollTop;
      dom.classList.add('measuring');
      let breaks;
      try { breaks = this.measure(z); } finally { dom.classList.remove('measuring'); if (scroller && scroller.scrollTop !== keep) scroller.scrollTop = keep; }
      const sig = breaks.list.map((b) => b.pos + b.kind + Math.round(b.h * 2)).join();
      if (sig !== this.sig || key.getState(view.state).find().length !== breaks.list.length) {
        this.sig = sig;
        const set = DecorationSet.create(view.state.doc, breaks.list.map((b) => Decoration.widget(b.pos, () => spacer(b.kind, b.h), { side: b.side || -1, ignoreSelection: true, key: b.kind + Math.round(b.h * 2) })));
        view.dispatch(view.state.tr.setMeta(key, { set }).setMeta('addToHistory', false));
      }
      this.draw(breaks);
    }

    tabs() { this.view.dom.querySelectorAll('.tab').forEach((t) => { const p = t.closest('p'); if (!p) return; const s = p.textContent + p.style.cssText + p.childNodes.length; if (this.tabSig.get(p) === s && t.style.width) return; if (p !== this.lastP) { this.lastP = p; DE.fitTabs(p, this.zoom()); } this.tabSig.set(p, s); }); this.lastP = null; }

    // Endnotes follow the last line of the text.
    endnotes() {
      const { state } = this.view, ids = [...new Set([...this.view.dom.querySelectorAll('.at-note[data-note^="e"]')].map((e) => e.dataset.note + '|' + (e.dataset.n || '')))], sig = ids.join() + '/' + (DE.cur.partRev || 0) + '/' + this.g.w;
      if (sig === this.endSig) return;
      this.endSig = sig;
      const g = this.S[this.S.length - 1], end = state.doc.content.size;
      const list = ids.map((s, i) => { const [id, n] = s.split('|'), b = this.noteBox(id, g, n); return b && Decoration.widget(end, () => { const e = document.createElement('div'); e.className = 'enote' + (i ? '' : ' one'); e.contentEditable = 'false'; const c = b.box.cloneNode(true); c.dataset.for = id; e.append(c); return e; }, { side: 100 + i, ignoreSelection: true, key: 'en' + id + n + (DE.cur.partRev || 0) }); }).filter(Boolean);
      this.view.dispatch(state.tr.setMeta(endKey, { set: DecorationSet.create(state.doc, list) }).setMeta(key, { set: key.getState(state) }).setMeta('addToHistory', false));
    }

    measure(z) {
      const { view } = this, doc = view.state.doc;
      const base = view.dom.getBoundingClientRect().top + (parseFloat(view.dom.style.paddingTop) || 0) * z;
      const y = (v) => (v - base) / z;
      const list = [], pages = [];
      let page = 1, start = 0, sectNo = 0;
      this.sectOf = [0]; this.firstOf = [true];
      const notes = [...view.dom.querySelectorAll('.at-note[data-note^="f"]')].map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.note, n: e.dataset.n || '', top: y(r.top) - 3, bottom: y(r.bottom) + 3 }; });
      const full = () => this.sect(page).h - this.topOf(page) - this.bottomOf(page);
      const tall = (n) => { const b = this.noteBox(n.id, this.sect(page), n.n); return b ? Math.min(b.height, full() * 0.6) : 0; };
      // Room for text on this page. A footnote takes its share as soon as the line that mentions it is on the page.
      let memo = null;
      const cap = () => {
        if (!notes.length) return full();
        if (memo && memo.page === page && memo.start === start) return memo.v;
        const all = full(); let used = 0, v = all;
        for (const n of notes) {
          if (n.top < start - 4) continue;
          if (n.top - start > all - used) break;
          const need = tall(n) + (used ? 0 : NOTE_GAP);
          if (n.bottom - start > all - used - need) { v = n.top - start < 30 ? Math.max(all - used - need, n.bottom - start + 1) : Math.min(all - used, n.top - start - 1); used = null; break; }
          used += need;
        }
        if (used !== null) v = all - used;
        memo = { page, start, v };
        return v;
      };
      const mine = (from, to) => notes.filter((n) => n.top >= from - 4 && n.top < to - 4);
      const cut = (pos, at_, kind, side, fresh) => {
        const fill = Math.max(full() - (at_ - start), -this.bottomOf(page) + 4);
        const bottom = this.bottomOf(page);
        pages.push({ page, h: this.topOf(page) + (at_ - start) + fill + bottom, notes: mine(start, at_) });
        page++; this.sectOf.push(sectNo); this.firstOf.push(!!fresh);
        list.push({ pos, kind, side, h: fill + bottom + this.topOf(page) });
        start = at_;
      };

      const visit = (parent, offset) => {
        parent.forEach((node, off, index) => {
          const pos = offset + off, el = view.nodeDOM(pos);
          if (!el || !el.getBoundingClientRect) return;
          const r = el.getBoundingClientRect(), top = y(r.top), bottom = y(r.bottom);
          if (node.type.name === 'paragraph' && DE.paraEff(node.attrs).p.pbb && top - start > 1) cut(pos, top, 'block');
          if (node.type.name === 'wrapper' && bottom - start > cap()) { visit(node, pos + 1); return; }
          if (node.type.name === 'paragraph') {
            let last = null;
            node.forEach((c, o) => { if (c.type.name === 'page_break') last = { o, end: o + c.nodeSize }; });
            if (last) node.forEach((c, o) => {
              if (c.type.name !== 'page_break') return;
              const after = o + c.nodeSize, be = view.nodeDOM(pos + 1 + o);
              if (!be) return;
              const by = y(be.getBoundingClientRect().bottom);
              this.para(node, pos, el, y, start, cap, cut, by, z);
              if (after < node.content.size) cut(pos + 1 + after, by, 'inline', -1);
              else cut(pos + node.nodeSize, y(r.bottom), 'block', -1);
            });
          }
          if (bottom - start > cap() + 0.5) {
            if (node.type.name === 'paragraph') this.para(node, pos, el, y, start, cap, cut, bottom, z, () => start, parent, index, offset);
            else if (node.type.name === 'table') this.rows(node, pos, y, () => start, cap, cut, top);
            else if (top - start > 1) cut(pos, top, 'block');
          }
          const ppr = node.type.name === 'paragraph' && node.attrs.ppr && Store.get(node.attrs.ppr);
          if (ppr && kid(ppr, 'sectPr')) {
            sectNo++;
            const next = this.S[sectNo], was = this.S[sectNo - 1], turn = next && (next.type !== 'continuous' || Math.abs(next.w - was.w) > 1 || Math.abs(next.h - was.h) > 1);
            if (turn && index < parent.childCount - 1) cut(pos + node.nodeSize, bottom, 'block', -1, true);
          }
        });
      };
      this.startNow = () => start;
      visit(doc, 0);
      [...view.dom.querySelectorAll(':scope > .enote')].forEach((e, i) => { const r = e.getBoundingClientRect(), t = y(r.top); if (y(r.bottom) - start > cap() + 0.5 && t - start > 1) cut(doc.content.size, t, 'block', 99.5 + i); });
      const last = view.dom.lastElementChild, end = last ? y(last.getBoundingClientRect().bottom) : 0;
      const tail = Math.max(full() - (end - start), -this.bottomOf(page) + 4);
      pages.push({ page, h: this.topOf(page) + (end - start) + tail + this.bottomOf(page), notes: mine(start, Infinity) });
      return { list, pages, tail: tail + this.bottomOf(page) };
    }

    // Splits a long paragraph between two lines.
    para(node, pos, el, y, _s, cap, cut, bottom, z, _f, parent, index, offset) {
      const { view } = this;
      for (let guard = 0; guard < 400 && bottom - this.startNow() > cap() + 0.5; guard++) {
        const start = this.startNow(), top = y(el.getBoundingClientRect().top), limit = start + cap() + 0.5;
        const from = pos + 1, to = pos + node.nodeSize - 1;
        const find = (lim) => {
          let lo = from, hi = to;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (y(view.coordsAtPos(mid, 1).bottom) > lim) hi = mid; else lo = mid + 1; }
          return lo;
        };
        let p = find(limit);
        const lineTop = (q) => { const c = y(view.coordsAtPos(q, 1).top), b = y(view.coordsAtPos(q - 1, -1).bottom); return b <= c + 3 ? (b + c) / 2 : c; };
        const first = y(view.coordsAtPos(from, 1).bottom);
        const lh = p > from && p < to ? Math.max(8, y(view.coordsAtPos(p, 1).bottom) - y(view.coordsAtPos(Math.max(from, p - 1), -1).bottom)) : 16;
        // Avoid leaving a single line alone at the top of the next page.
        if (p > from && p < to && bottom - lineTop(p) < lh * 1.6) { const q = find(lineTop(p) - 2); if (q > from && q < p && y(view.coordsAtPos(q, 1).bottom) > first + 2) p = q; }
        const single = p <= from || p >= to || y(view.coordsAtPos(p - 1, -1).bottom) <= first + 2;
        if (single) {
          if (top - start > 1) {
            // Keep a heading together with the text below it.
            let at_ = pos, t = top;
            if (parent) for (let i = index - 1, q = pos; i >= 0; i--) {
              const n = parent.child(i); q -= n.nodeSize;
              if (n.type.name !== 'paragraph' || !DE.paraEff(n.attrs).p.keepNext) break;
              const e = view.nodeDOM(q); const ty = e && y(e.getBoundingClientRect().top);
              if (!e || ty - start <= 1) break;
              at_ = q; t = ty;
            }
            cut(at_, t, 'block'); continue;
          }
          if (p <= from || p >= to) return; // one line taller than a page
        }
        const lt = lineTop(p);
        if (lt - start < 4) return;
        cut(p, lt, 'inline', -1);
      }
    }
    rows(node, pos, y, start, cap, cut, top) {
      const map = PM.tables.TableMap.get(node), { view } = this;
      let at_ = pos + 1;
      const free = (r) => { for (let c = 0; c < map.width; c++) if (map.map[r * map.width + c] === map.map[(r - 1) * map.width + c]) return false; return true; };
      const pts = [];
      for (let r = 0; r < node.childCount; r++) { const el = view.nodeDOM(at_); if (el) { const b = el.getBoundingClientRect(); pts.push({ pos: at_, top: y(b.top), bottom: y(b.bottom), ok: r > 0 && free(r) }); } at_ += node.child(r).nodeSize; }
      for (let r = 0; r < pts.length; r++) {
        if (pts[r].bottom - start() <= cap() + 0.5) continue;
        let k = r;
        while (k > 0 && (!pts[k].ok || pts[k].top - start() < 1)) k--;
        if (k > 0 && pts[k].top - start() > 1) { cut(pts[k].pos, pts[k].top, 'row'); if (k < r) r = k; } else if (k === 0 && top - start() > 1) { cut(pos, top, 'block'); r = -1; }
      }
    }

    draw({ pages, tail }) {
      const total = pages.length, L = this.layer, W = this.g.w, tag = document.createElement.bind(document);
      L.textContent = this.back.textContent = '';
      this.view.dom.style.paddingTop = this.topOf(1) + 'px';
      this.view.dom.style.paddingBottom = Math.max(0, tail) + 'px';
      const gut = parseFloat(getComputedStyle(this.sheet).getPropertyValue('--gut')) || 0, tops = [];
      let y = 0;
      pages.forEach((p, i) => {
        const g = this.sect(p.page), x0 = (W - g.w) / 2, end = y + p.h, off = `${i} * var(--gut)`;
        tops.push(y + i * gut);
        const add = (kind, b, top) => {
          if (!b) return;
          const c = b.box.cloneNode(true);
          c.querySelectorAll('[data-f]').forEach((f) => { f.textContent = f.dataset.f === 'page' ? DE.formatNumber(this.noOf(p.page), g.fmt) : total; });
          if (kind) c.dataset.hf = kind + '|' + (p.page - 1);
          c.style.left = x0 + g.left + 'px'; c.style.top = `calc(${top}px + ${off})`;
          (kind ? this.back : L).append(c);
        };
        const h = this.pick('header', p.page), f = this.pick('footer', p.page);
        add('header', h, y + g.header); if (f) add('footer', f, end - g.footer - f.height);
        // Footnotes sit at the bottom of the page that mentions them.
        const list = p.notes.map((n) => this.noteBox(n.id, g, n.n)).filter(Boolean);
        if (list.length) {
          let t = end - this.bottomOf(p.page) - list.reduce((a, b) => a + b.height, 0);
          const line = tag('div'); line.className = 'nline'; line.style.cssText = `left:${x0 + g.left}px;top:calc(${t - 8}px + ${off});width:${Math.min(190, (g.w - g.left - g.right) / 3)}px`; L.append(line);
          for (const b of list) { add('', b, t); t += b.height; }
        }
        if (x0 > 0.5) for (const side of ['left', 'right']) { const m = tag('div'); m.className = 'mask'; m.style.cssText = `${side}:0;width:${x0}px;height:${p.h}px;top:calc(${y}px + ${off})`; L.append(m); }
        y = end;
        if (i < total - 1) { const bar = tag('div'); bar.className = 'gutter'; bar.style.top = `calc(${y}px + ${off})`; L.append(bar); }
      });
      this.pages = pages; this.pageTops = tops;
      // Drawings that float over the text go to their exact place on the page.
      const z = this.zoom(), gOf = (i) => { const g = this.sect(i + 1), x = (W - g.w) / 2; return { ...g, x }; }, where = [this.sheet, z, gOf, tops, (p) => this.topOf(p), (p) => this.bottomOf(p), gut];
      DE.Drawing.settle(this.view.dom, ...where); DE.Drawing.settle(this.back, ...where);
      this.count = total;
      this.onCount(total);
    }
    // The page (from 0) that holds a place on the sheet.
    pageAt(clientY) { const y = (clientY - this.sheet.getBoundingClientRect().top) / this.zoom(); let i = this.pageTops.findIndex((t, k) => y >= t && (k === this.pageTops.length - 1 || y < this.pageTops[k + 1])); if (i < 0) i = 0; return { i, y: y - this.pageTops[i], h: this.pages[i].h }; }
    pageOfPos(pos) { const e = this.view.nodeDOM(pos) || this.view.domAtPos(pos).node, el = e && e.nodeType === 1 ? e : e && e.parentElement; return el ? this.pageAt(el.getBoundingClientRect().top + 1).i + 1 : 1; }
    // Files that mix page sizes are printed page by page, each on its own paper size.
    printPages(host) {
      host.textContent = '';
      const z = this.zoom(), S = this.sheet.getBoundingClientRect(), W = this.g.w, tops = this.pageTops, all = [...this.back.children, ...this.view.dom.children, ...this.layer.children].filter((e) => !/^(gutter|mask|pgap)/.test(e.className)).map((e) => { const r = e.getBoundingClientRect(); return { e, less: parseFloat(getComputedStyle(e).getPropertyValue('--less')) || 0, over: [...e.querySelectorAll('.img.abs > *')].map((q) => { const o = q.getBoundingClientRect(), n = q.offsetWidth, m = q.offsetHeight; return { x: ((o.left + o.right) / 2 - S.left) / z - n / 2, y: ((o.top + o.bottom) / 2 - S.top) / z - m / 2 }; }), top: (r.top - S.top) / z, bottom: (r.bottom - S.top) / z, left: (r.left - S.left) / z, w: r.width / z }; });
      this.pages.forEach((p, i) => {
        const g = this.sect(i + 1), d = document.createElement('div'); d.className = 'pr'; d.style.cssText = `page:s${this.S.indexOf(g)};position:relative;width:${g.w}px;height:${g.h}px`;
        for (const b of all) if (b.bottom > tops[i] && b.top < tops[i] + p.h) {
          const c = b.e.cloneNode(true), inText = b.e.parentElement === this.view.dom, w = document.createElement('div');
          w.className = inText ? 'page' : '';
          c.style.position = 'static'; c.style.left = '0'; if (inText) c.style.marginLeft = c.style.marginRight = '0';
          w.style.cssText = `position:absolute;left:${b.left - (W - g.w) / 2}px;top:${b.top - tops[i]}px;width:${b.w - b.less}px`; w.append(c); d.append(w);
          [...c.querySelectorAll('.img.abs')].forEach((q, k) => { const f = q.firstElementChild, o = b.over[k]; if (!f || !o) return; f.style.position = 'absolute'; f.style.left = o.x - (W - g.w) / 2 + 'px'; f.style.top = o.y - tops[i] + 'px'; if (q.classList.contains('under')) d.prepend(f); else d.append(f); });
        }
        host.append(d);
      });
    }
  };

  // Gives each tab the width that takes it to the next tab stop.
  DE.fitTabs = (p, z) => {
    const tabs = [...p.querySelectorAll('.tab')];
    if (!tabs.length) return;
    const cs = getComputedStyle(p), box = p.getBoundingClientRect();
    const base = box.left / z - (parseFloat(cs.marginLeft) || 0), right = box.right / z - base - (p.classList.contains('moved') ? parseFloat(cs.borderRightWidth) || 0 : 0);
    const stops = (p.dataset.tabs || '').split(',').filter(Boolean).map((s) => { const m = /^(-?[\d.]+)(\w)(x?)/.exec(s); return m && { at: px(+m[1]), type: m[2], lead: !!m[3] }; }).filter(Boolean);
    const step = px(DE.cur.tabStop) || 48, indent = parseFloat(cs.marginLeft) || 0;
    if (parseFloat(cs.textIndent) < 0) stops.push({ at: indent, type: 'l' });
    stops.sort((a, b) => a.at - b.at);
    tabs.forEach((t) => { t.style.width = '0px'; t.classList.remove('lead'); });
    tabs.forEach((t, i) => {
      const x = t.getBoundingClientRect().left / z - base;
      let s = stops.find((k) => k.at > x + 1);
      if (!s) s = { at: (Math.floor((x + 1) / step) + 1) * step, type: 'l' };
      let w = s.at - x;
      if (s.type === 'r' || s.type === 'c' || s.type === 'd') {
        const r = document.createRange(); r.setStartAfter(t);
        if (tabs[i + 1]) r.setEndBefore(tabs[i + 1]); else r.setEnd(p, p.childNodes.length);
        const rects = [...r.getClientRects()].filter((q) => q.width);
        const len = rects.length ? (Math.max(...rects.map((q) => q.right)) - Math.min(...rects.map((q) => q.left))) / z : 0;
        if (s.at > right) w = right - x - 0.5;
        w -= s.type === 'c' ? len / 2 : len;
      }
      t.style.width = Math.max(2, Math.round(w * 10) / 10) + 'px';
      if (s.lead) t.classList.add('lead');
    });
  };
})();
