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
      Object.assign(this, { view, sheet, layer, onCount, sig: '', timer: 0, count: 1, tabSig: new WeakMap() });
      this.setup();
    }
    destroy() { clearTimeout(this.timer); }
    setup() {
      const d = DE.cur, g = d.page;
      this.g = { w: px(g.w), h: px(g.h), top: px(g.top), bottom: px(g.bottom), left: px(g.left), right: px(g.right), header: px(g.header), footer: px(g.footer) };
      const s = this.sheet.style;
      s.width = this.g.w + 'px';
      this.view.dom.style.padding = `0 ${this.g.right}px 0 ${this.g.left}px`;
      let print = document.getElementById('print-size');
      if (!print) { print = document.createElement('style'); print.id = 'print-size'; document.head.append(print); }
      print.textContent = `@page{size:${g.w / 20}pt ${g.h / 20}pt;margin:0}`;
      this.hf = {};
      for (const k in g.refs) { const h = d.hf.get(g.refs[k]); if (h) this.hf[k] = this.render(h); }
    }
    // Headers and footers are shown but not edited.
    render(h) {
      const box = document.createElement('div');
      box.className = 'page hf'; box.style.width = this.g.w - this.g.left - this.g.right + 'px';
      try {
        const nodes = new DE.Reader(DE.cur, h.path).blocks(h.xml.documentElement);
        const frag = PM.model.Fragment.from(nodes);
        box.append(PM.model.DOMSerializer.fromSchema(DE.schema).serializeFragment(frag));
      } catch (e) { return null; }
      this.layer.append(box);
      box.querySelectorAll('p').forEach((p) => { if (!p.childNodes.length) p.append(document.createElement('br')); DE.fitTabs(p, this.zoom()); });
      const height = box.getBoundingClientRect().height / this.zoom();
      box.remove();
      return { box, height };
    }
    pick(kind, page) {
      const g = DE.cur.page;
      if (page === 1 && g.titlePg) return this.hf[kind + '-first'] || null;
      if (g.evenOdd && page % 2 === 0) return this.hf[kind + '-even'] || null;
      return this.hf[kind + '-default'] || null;
    }
    topOf(page) { const h = this.pick('header', page); return Math.max(this.g.top, h ? this.g.header + h.height : 0); }
    bottomOf(page) { const f = this.pick('footer', page); return Math.max(this.g.bottom, f ? this.g.footer + f.height : 0); }
    zoom() { const r = this.sheet.getBoundingClientRect(); return r.width / this.g.w || 1; }

    later(ms = 220) { clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), ms); }

    run() {
      const { view } = this;
      if (view.isDestroyed) return;
      if (view.composing) return this.later();
      this.tabs();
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

    measure(z) {
      const { view, g } = this, doc = view.state.doc, d = DE.cur;
      const base = view.dom.getBoundingClientRect().top + (parseFloat(view.dom.style.paddingTop) || 0) * z;
      const y = (v) => (v - base) / z;
      const list = [], pages = [];
      let page = 1, start = 0;
      const cap = () => g.h - this.topOf(page) - this.bottomOf(page);
      const cut = (pos, at_, kind, side) => {
        const fill = Math.max(cap() - (at_ - start), -this.bottomOf(page) + 4);
        const bottom = this.bottomOf(page);
        pages.push({ page, h: this.topOf(page) + (at_ - start) + fill + bottom });
        page++;
        list.push({ pos, kind, side, h: fill + bottom + this.topOf(page) });
        start = at_;
      };
      // Section breaks that start a new page.
      const sects = [...d.body.getElementsByTagNameNS(DE.NS.W, 'sectPr')].map((s) => at(kid(s, 'type'), 'val') || 'nextPage');
      let sectNo = 0;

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
          if (ppr && kid(ppr, 'sectPr')) { sectNo++; if (sects[sectNo] !== 'continuous' && index < parent.childCount - 1) cut(pos + node.nodeSize, bottom, 'block', -1); }
        });
      };
      this.startNow = () => start;
      visit(doc, 0);
      const last = view.dom.lastElementChild, end = last ? y(last.getBoundingClientRect().bottom) : 0;
      const tail = Math.max(cap() - (end - start), -this.bottomOf(page) + 4);
      pages.push({ page, h: this.topOf(page) + (end - start) + tail + this.bottomOf(page) });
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
      const total = pages.length, L = this.layer, g = this.g;
      L.textContent = '';
      this.view.dom.style.paddingTop = this.topOf(1) + 'px';
      this.view.dom.style.paddingBottom = Math.max(0, tail) + 'px';
      let y = 0;
      const add = (hf, page, top, bottom) => {
        if (!hf) return;
        const b = hf.box.cloneNode(true);
        b.querySelectorAll('[data-f]').forEach((f) => { f.textContent = f.dataset.f === 'page' ? page + DE.cur.page.start - 1 : total; });
        b.style.left = g.left + 'px';
        b.style.top = `calc(${top != null ? top : bottom - hf.height}px + ${page - 1} * var(--gut))`;
        L.append(b);
      };
      pages.forEach((p, i) => {
        add(this.pick('header', p.page), p.page, y + g.header);
        y += p.h;
        add(this.pick('footer', p.page), p.page, null, y - g.footer);
        if (i < total - 1) { const bar = document.createElement('div'); bar.className = 'gutter'; bar.style.top = `calc(${y}px + ${i} * var(--gut))`; L.append(bar); }
      });
      this.pageTops = pages.map((p) => p.h);
      this.count = total;
      this.onCount(total);
    }
  };

  // Gives each tab the width that takes it to the next tab stop.
  DE.fitTabs = (p, z) => {
    const tabs = [...p.querySelectorAll('.tab')];
    if (!tabs.length) return;
    const cs = getComputedStyle(p), box = p.getBoundingClientRect();
    const base = box.left / z - (parseFloat(cs.marginLeft) || 0), right = box.right / z - base;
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
