// The editor's own picture of a document: which blocks and formatting exist and how they look.
(function () {
  const DE = window.DE, { model } = PM;
  const { kid, kids, at, num, px, cssFont, borderCss, shadeCss } = DE;

  // Pieces of the original file that are carried along untouched are kept here and
  // referred to by a short id. The random prefix stops a copy from another tab mixing them up.
  const Store = (DE.Store = {
    key: Math.random().toString(36).slice(2, 8), items: [], byText: new Map(),
    put(x, unique) {
      const list = Array.isArray(x) ? x : [x];
      const text = unique ? null : list.map((e) => new XMLSerializer().serializeToString(e)).join('');
      if (text != null && this.byText.has(text)) return this.byText.get(text);
      const id = this.key + ':' + this.items.push(list);
      if (text != null) this.byText.set(text, id);
      return id;
    },
    all(id) { const [k, n] = String(id || '').split(':'); return (k === this.key && this.items[n - 1]) || []; },
    get(id) { return this.all(id)[0] || null; },
    reset() { this.key = Math.random().toString(36).slice(2, 8); this.items = []; this.byText.clear(); },
  });

  // The document being shown (set when a file opens).
  DE.cur = null;

  DE.runCss = (p) => {
    let s = '';
    if (p.font) s += `font-family:${cssFont(p.font, p.east)};`;
    if (p.size) s += `font-size:${Math.round(p.size * 400) / 300}px;`;
    if (p.bold != null) s += `font-weight:${p.bold ? 700 : 400};`;
    if (p.italic != null) s += `font-style:${p.italic ? 'italic' : 'normal'};`;
    if (p.color) s += p.color === 'auto' ? 'color:#000;' : `color:#${p.color};`;
    const deco = [];
    if (p.ul && p.ul !== 'none') deco.push('underline' + ({ double: ' double', dotted: ' dotted', dash: ' dashed', wave: ' wavy' }[p.ul] || ''));
    if (p.strike) deco.push('line-through');
    if (deco.length) s += `text-decoration:${deco[0]};`;
    if (p.hl) s += `background:${DE.HIGHLIGHT[p.hl] || 'transparent'};`;
    else if (p.shade) s += `background:${p.shade};`;
    if (p.caps) s += 'text-transform:uppercase;';
    if (p.smallCaps) s += 'font-variant:small-caps;';
    if (p.hidden) s += 'opacity:.45;';
    if (p.track) s += `letter-spacing:${px(p.track)}px;`;
    if (p.raise) s += `position:relative;top:${(-p.raise * 4) / 3}px;`;
    if (p.vert === 'superscript') s += 'vertical-align:super;font-size:.65em;line-height:0;';
    if (p.vert === 'subscript') s += 'vertical-align:sub;font-size:.65em;line-height:0;';
    return s;
  };

  // Paragraph look. "p" holds the settings, "font" sets the natural line height.
  DE.paraCss = (p, font) => {
    let s = '';
    if (p.align) s += `text-align:${p.align};`;
    if (p.indL != null) s += `margin-left:${px(p.indL)}px;`;
    if (p.indR != null) s += `margin-right:${px(p.indR)}px;`;
    if (p.indF != null) s += `text-indent:${px(p.indF)}px;`;
    if (p.before != null) s += `padding-top:${px(p.before)}px;`;
    if (p.after != null) s += `margin-bottom:${px(p.after)}px;`;
    if (p.line) s += `line-height:${DE.lineCss(p.line, font)};`;
    return s;
  };

  // Final settings for one paragraph: style, then list, then its own.
  DE.paraEff = (a) => {
    const d = DE.cur;
    const st = d.resolve(a.style);
    const list = d.listOf(a);
    const p = { ...d.defaults.p, ...st.p };
    if (list) {
      const l = list.lvl.p;
      const styleWins = list.fromStyle && st.p.ownInd;
      if (l.indL != null && !(styleWins && st.p.indL != null)) p.indL = l.indL;
      if (l.indF != null && !(styleWins && st.p.indF != null)) p.indF = l.indF;
    }
    for (const k of ['align', 'indL', 'indR', 'indF', 'before', 'after', 'line', 'pbb']) if (a[k] != null) p[k] = a[k];
    return { p, r: { ...d.defaults.r, ...st.r }, list, styleP: st.p };
  };

  // Tab stops of a paragraph, as "position+type" pairs in twips.
  DE.tabsFor = (a) => {
    const stops = new Map(), d = DE.cur;
    const add = (pPr) => { for (const t of kids(kid(pPr, 'tabs'), 'tab')) { const p = num(at(t, 'pos')), v = at(t, 'val'); if (v === 'clear') stops.delete(p); else if (v !== 'bar') stops.set(p, (v || 'left')[0].replace('s', 'l').replace('e', 'r').replace('n', 'l') + (/dot|hyphen|underscore|heavy|middle/i.test(at(t, 'leader') || '') ? 'x' : '')); } };
    for (const s of d.chain(a.style || d.defP)) add(kid(s.el, 'pPr'));
    add(DE.Store.get(a.ppr));
    return [...stops].sort((x, y) => x[0] - y[0]).map(([p, v]) => p + v).join(',');
  };

  const pageCls = (id) => 'ps-' + String(id || DE.cur.defP || 'none').replace(/[^\w-]/g, '_');
  DE.pageCls = pageCls;

  // Builds the style sheet that gives the page the document's own look.
  DE.styleSheet = (d) => {
    const root = d.defaults, out = [];
    const base = `font-family:${cssFont(root.r.font, root.r.east)};font-size:${(root.r.size * 4) / 3}px;line-height:${DE.lineCss('240/auto', root.r.font)};`;
    out.push(`.page{${base}color:#000}`);
    out.push(`.page .ps{${DE.paraCss(root.p, root.r.font)}}`);
    for (const s of d.styleMap.values()) {
      const c = String(s.id).replace(/[^\w-]/g, '_');
      if (s.type === 'paragraph') {
        const r = d.resolve(s.id);
        const font = r.r.font || root.r.font;
        const p = { ...r.p };
        if (!p.line && (root.p.line || r.r.font)) p.line = root.p.line || '240/auto';
        out.push(`.page .ps-${c}{${DE.runCss(r.r)}${DE.paraCss(p, font)}${r.extra}}`);
        if (r.p.ctx) out.push(`.page .ps-${c}:has(+ .ps-${c}){margin-bottom:0}.page .ps-${c}+.ps-${c}{padding-top:0}`);
      } else if (s.type === 'character') {
        const r = {};
        for (const x of d.chain(s.id)) Object.assign(r, d.runProps(kid(x.el, 'rPr')));
        out.push(`.page .cs-${c}{${DE.runCss(r)}}`);
      } else if (s.type === 'table') tableStyle(d, s, c, out);
    }
    return out.join('\n');
  };

  const SIDES = [['top', 't'], ['bottom', 'b'], ['left', 'l'], ['right', 'r'], ['insideH', 'h'], ['insideV', 'v']];
  const tableVars = (tblPr) => {
    const b = kid(tblPr, 'tblBorders');
    let s = '';
    if (b) for (const [n, v] of SIDES) { const e = kid(b, n) || (n === 'left' && kid(b, 'start')) || (n === 'right' && kid(b, 'end')); if (e) s += `--b${v}:${borderCss(e)};`; }
    const m = kid(tblPr, 'tblCellMar');
    if (m) for (const [n, v] of [['top', 'pt'], ['bottom', 'pb'], ['left', 'pl'], ['right', 'pr']]) { const e = kid(m, n) || kid(m, { left: 'start', right: 'end' }[n]); if (e && num(at(e, 'w')) != null) s += `--${v}:${px(num(at(e, 'w')))}px;`; }
    return s;
  };
  const cellBorders = (tcPr) => {
    const b = kid(tcPr, 'tcBorders');
    let s = '';
    if (b) for (const [n, alt] of [['top'], ['bottom'], ['left', 'start'], ['right', 'end']]) { const e = kid(b, n) || (alt && kid(b, alt)); if (e) s += `border-${n}:${borderCss(e)};`; }
    return s;
  };
  function tableStyle(d, s, c, out) {
    const chain = d.chain(s.id);
    let vars = '', td = '', pcss = '';
    for (const x of chain) {
      vars += tableVars(kid(x.el, 'tblPr'));
      const sh = shadeCss(kid(x.el, 'tcPr'));
      if (sh) td += `background:${sh};`;
      td += DE.runCss(d.runProps(kid(x.el, 'rPr')));
      pcss += DE.paraCss(d.paraProps(kid(x.el, 'pPr')), d.defaults.r.font);
    }
    out.push(`.page table.ts-${c}{${vars}}`);
    if (td) out.push(`.page table.ts-${c}>tbody>tr>td{${td}}`);
    if (pcss) out.push(`.page table.ts-${c}>tbody>tr>td>.ps:not([class*="ps-"]),.page table.ts-${c}>tbody>tr>td>.ps-${String(d.defP).replace(/[^\w-]/g, '_')}{${pcss}}`);
    const T = `.page table.ts-${c}`, ROW = '>tbody>tr';
    const SEL = {
      band1Horz: [`${T}.lk-bh.lk-fr${ROW}:nth-child(even of :not(.pgap))`, `${T}.lk-bh:not(.lk-fr)${ROW}:nth-child(odd of :not(.pgap))`],
      band2Horz: [`${T}.lk-bh.lk-fr${ROW}:nth-child(odd of :not(.pgap))`, `${T}.lk-bh:not(.lk-fr)${ROW}:nth-child(even of :not(.pgap))`],
      firstCol: [`${T}.lk-fc${ROW}`], lastCol: [`${T}.lk-lc${ROW}`], firstRow: [`${T}.lk-fr${ROW}:first-child`], lastRow: [`${T}.lk-lr${ROW}:last-child`],
    };
    for (const k of ['band1Horz', 'band2Horz', 'firstCol', 'lastCol', 'firstRow', 'lastRow']) for (const x of chain) for (const t of kids(x.el, 'tblStylePr')) {
      if (at(t, 'type') !== k) continue;
      const tc = kid(t, 'tcPr'), sh = shadeCss(tc);
      const css = (sh ? `background:${sh};` : '') + cellBorders(tc) + DE.runCss(d.runProps(kid(t, 'rPr')));
      const cell = k === 'firstCol' ? '>td:first-child:not(.mid)' : k === 'lastCol' ? '>td:last-child' : '>td';
      if (css) out.push(SEL[k].map((q) => q + cell).join(',') + `{${css}}`);
    }
  }

  // ---- turning nodes into HTML ----
  const isOn = (v) => !['0', 'false', 'off'].includes(v);
  const span = (cls, text) => { const s = document.createElement('span'); if (cls) s.className = cls; if (text != null) s.textContent = text; return s; };
  const W = DE.NS.W;

  // Text of a kept piece (citation, field and so on) with its basic formatting.
  function staticRuns(els) {
    const box = document.createDocumentFragment();
    let depth = 0; const phase = [];
    const walk = (e) => {
      if (e.namespaceURI === DE.NS.M && (e.localName === 'oMath' || e.localName === 'oMathPara')) { box.append(DE.math(e)); return; }
      if (e.namespaceURI !== W) return;
      if (e.localName === 'r') {
        const rPr = kid(e, 'rPr');
        const cs = at(kid(rPr, 'rStyle'), 'val');
        const s = span(cs ? 'cs-' + cs.replace(/[^\w-]/g, '_') : '');
        s.style.cssText = DE.runCss(DE.cur.runProps(rPr));
        for (const c of kids(e)) {
          if (c.localName === 'fldChar') {
            const t = at(c, 'fldCharType');
            if (t === 'begin') { depth++; phase.push(false); } else if (t === 'separate') phase[depth - 1] = true; else if (t === 'end') { depth--; phase.pop(); }
          } else if (phase.every(Boolean)) {
            if (c.localName === 't' || c.localName === 'delText') s.append(c.textContent);
            else if (c.localName === 'tab') s.append('\t');
            else if (c.localName === 'br') s.append(document.createElement('br'));
            else if (c.localName === 'noBreakHyphen') s.append('\u2011');
            else if (c.localName === 'sym') s.append(DE.symbolChar(parseInt(at(c, 'char'), 16) || 63, at(c, 'font') || ''));
          }
        }
        if (s.childNodes.length) box.append(s);
      } else if (!['rPr', 'pPr', 'sdtPr', 'sdtEndPr', 'del'].includes(e.localName)) for (const c of e.children) walk(c);
    };
    els.forEach(walk);
    return box;
  }
  DE.staticRuns = staticRuns;

  const paraAttrs = {
    style: '', ppr: '', align: null, indL: null, indR: null, indF: null, before: null, after: null, line: null, numId: null, ilvl: null, pbb: null,
    pm: null, // a tracked paragraph mark: who added or deleted it
    pre: null, post: null, bm: null, oid: null,
  };
  DE.paraDirect = ['align', 'indL', 'indR', 'indF', 'before', 'after', 'line', 'numId', 'ilvl', 'pbb'];
  const def = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { default: v }]));

  const nodes = {
    doc: { content: 'block+', attrs: { sect: { default: null } } },
    paragraph: {
      group: 'block', content: 'inline*', attrs: def(paraAttrs),
      toDOM(n) {
        const a = n.attrs, d = DE.cur, e = DE.paraEff(a), own = {};
        for (const k of ['align', 'indR', 'before', 'after', 'line']) if (a[k] != null) own[k] = a[k];
        if (a.line && !a.line.endsWith('auto')) own.line = a.line;
        if (e.p.indL !== e.styleP.indL && e.p.indL != null) own.indL = e.p.indL;
        if (e.p.indF !== e.styleP.indF && e.p.indF != null) own.indF = e.p.indF;
        const src = DE.Store.get(a.ppr);
        const extra = src ? d.paraExtraCss(src) : '';
        // An empty paragraph takes its height from the formatting stored for its end mark.
        const end = src && !n.content.size ? DE.runCss((({ font, east, size }) => ({ font, east, size }))(d.runProps(kid(src, 'rPr')))) : '';
        const o = d.resolve(a.style).p.outline;
        const attrs = { class: 'ps ' + pageCls(a.style) + (a.pm ? ' pm-' + a.pm.k : ''), style: DE.paraCss(own, e.r.font) + extra + end };
        const tabs = DE.tabsFor(a);
        if (tabs) attrs['data-tabs'] = tabs;
        if (o != null && o < 6) { attrs.role = 'heading'; attrs['aria-level'] = o + 1; }
        return ['p', attrs, 0];
      },
      parseDOM: [
        ...[1, 2, 3, 4, 5, 6].map((n) => ({ tag: 'h' + n, getAttrs: () => ({ style: DE.pasteStyle('heading ' + n) }) })),
        { tag: 'p[data-list]', getAttrs: (e) => ({ numId: DE.pasteList(e.dataset.list), ilvl: +e.dataset.level || 0 }) },
        { tag: 'p', getAttrs: (e) => ({ align: ['center', 'right', 'justify'].includes(e.style.textAlign) ? e.style.textAlign : null }) },
        { tag: 'div', getAttrs: (e) => (e.querySelector('p,div,table,h1,h2,h3,h4,h5,h6,ul,ol') ? false : {}) },
        { tag: 'pre', preserveWhitespace: 'full' },
      ],
    },
    // A content control or other wrapper around whole paragraphs.
    wrapper: {
      group: 'block', content: 'block+', attrs: def({ xml: '', pre: null, post: null, oid: null }), defining: true,
      toDOM: () => ['div', { class: 'wrap' }, 0],
    },
    // Anything block-sized that the app does not understand. Kept exactly as it is.
    kept: {
      group: 'block', atom: true, attrs: def({ xml: '', text: '', pre: null, post: null, oid: null }),
      toDOM: (n) => ['div', { class: 'kept', title: 'This part is kept in the file but cannot be edited here' }, n.attrs.text || 'Part that cannot be edited here'],
    },
    text: { group: 'inline' },
    tab: { group: 'inline', inline: true, atom: true, selectable: false, toDOM: () => ['span', { class: 'tab' }, '\u200b'], leafText: () => '\t' },
    hard_break: { group: 'inline', inline: true, selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'], leafText: () => '\n' },
    page_break: { group: 'inline', inline: true, atom: true, selectable: true, toDOM: () => ['span', { class: 'pbreak', title: 'Page break' }], leafText: () => '\n' },
    image: {
      group: 'inline', inline: true, atom: true, draggable: true,
      attrs: def({ xml: '', src: null, w: 100, h: 100, float: null, alt: '', label: '', mini: false, drawn: false, spot: null, part: '' }),
      toDOM(n) {
        const a = n.attrs, s = document.createElement('span');
        const side = a.float, over = a.spot;
        s.className = 'img' + (side ? ' f-' + side : '') + (over ? ' abs' + (JSON.parse(a.spot).under ? ' under' : '') : '');
        if (over) s.dataset.spot = a.spot;
        const pic = a.drawn && DE.Drawing.piece(a.xml, a.w, a.h, a.part);
        if (pic) { if (a.alt) { pic.setAttribute('role', 'img'); pic.setAttribute('aria-label', a.alt); } s.append(pic); } else if (a.src && /^blob:/.test(a.src)) {
          const i = document.createElement('img');
          i.src = a.src; i.alt = a.alt; i.draggable = false; i.style.cssText = `width:${a.w}px;aspect-ratio:${a.w}/${a.h}`;
          s.append(i);
        } else if (a.mini) { const b = span('imgbox mini', ''); b.title = 'A drawn shape. Kept in the file, but not shown here'; s.append(b); }
        else { const b = span('imgbox', a.label || 'Picture'); b.style.cssText = `width:${a.w}px;height:${a.h}px`; b.title = 'Kept in the file, but this kind of picture cannot be shown here'; s.append(b); }
        return s;
      },
    },
    // A citation, field, equation, note number, shape and so on. Shown, movable, kept as it is.
    atom: {
      group: 'inline', inline: true, atom: true, attrs: def({ xml: '', lvl: 'p', kind: '', text: '' }), leafText: (n) => (n.attrs.kind === 'note' || n.attrs.kind === 'comment' ? '' : n.attrs.text),
      toDOM(n) {
        const { kind, text, xml } = n.attrs, s = span('at at-' + kind);
        const els = DE.Store.all(xml);
        if (kind === 'math' && els[0]) s.append(DE.math(els[0]));
        else if (kind === 'field' || kind === 'control') {
          s.append(staticRuns(els));
          const code = els.map((e) => at(e, 'instr') || [...e.getElementsByTagNameNS(W, 'instrText')].map((t) => t.textContent).join('')).join('');
          const f = /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i.exec(code);
          if (f) s.dataset.f = f[1].toUpperCase() === 'PAGE' ? 'page' : 'pages'; s.title = kind === 'field' ? 'Automatic text (citation, number or date). Kept as it is.' : 'Form field. Kept as it is.'; }
        else if (kind === 'note') { const e = els[0], i = document.createElement('i'); i.textContent = text; s.append(i); if (e) { s.dataset.note = e.localName[0] + at(e, 'id'); if (at(e, 'customMarkFollows') && isOn(at(e, 'customMarkFollows'))) s.dataset.own = '1'; } }
        else if (kind === 'comment') { s.dataset.comment = text; s.title = 'Comment'; }
        else if (kind === 'object') { s.textContent = text || 'Drawing'; s.title = 'Kept in the file, but cannot be edited here'; }
        else s.textContent = text;
        return s;
      },
    },
  };

  const T = PM.tables.tableNodes({ tableGroup: 'block', cellContent: 'block+', cellAttributes: { tcpr: { default: '' }, bg: { default: null }, holder: { default: '' } } });
  nodes.table = { ...T.table, attrs: def({ tblpr: '', pre: null, post: null, oid: null }), toDOM(n) {
    const l = DE.tableLook(n), cols = [];
    n.firstChild && n.firstChild.forEach((c) => { for (let i = 0; i < c.attrs.colspan; i++) cols.push(c.attrs.colwidth && c.attrs.colwidth[i]); });
    const sum = cols.every(Boolean) ? cols.reduce((x, y) => x + y, 0) : 0;
    return ['table', { class: l.cls, style: l.css + (sum ? `width:${sum}px` : '') }, ['colgroup', ...cols.map((w) => ['col', w ? { style: `width:${w}px` } : {}])], ['tbody', 0]];
  }, parseDOM: [{ tag: 'table' }] };
  nodes.table_row = { ...T.table_row, attrs: def({ trpr: '', holder: '' }), content: 'table_cell*', toDOM(n) {
    const h = kid(DE.Store.get(n.attrs.trpr), 'trHeight'), v = h && num(at(h, 'val'));
    return ['tr', v ? { style: `height:${px(v)}px` } : {}, 0];
  } };
  nodes.table_cell = { ...T.table_cell, toDOM(n) {
    const a = n.attrs, o = {}; let s = '';
    if (a.colspan !== 1) o.colspan = a.colspan;
    if (a.rowspan !== 1) o.rowspan = a.rowspan;
    if (a.colwidth) o['data-colwidth'] = a.colwidth.join(',');
    const pr = DE.Store.get(a.tcpr);
    if (pr) {
      const sh = shadeCss(pr), v = at(kid(pr, 'vAlign'), 'val'), m = kid(pr, 'tcMar');
      if (sh) s += `background:${sh};`;
      s += cellBorders(pr);
      if (v) s += `vertical-align:${{ center: 'middle', bottom: 'bottom' }[v] || 'top'};`;
      if (m) for (const k of ['top', 'bottom', 'left', 'right']) { const x = num(at(kid(m, k), 'w')); if (x != null) s += `padding-${k}:${px(x)}px;`; }
      const dir = at(kid(pr, 'textDirection'), 'val');
      if (dir === 'btLr') s += 'writing-mode:sideways-lr;'; else if (dir === 'tbRl') s += 'writing-mode:vertical-rl;';
    }
    if (a.bg) s += `background:${a.bg === 'none' ? 'transparent' : '#' + a.bg};`;
    if (s) o.style = s;
    return ['td', o, 0];
  }, parseDOM: [{ tag: 'td' }, { tag: 'th' }].map((r) => ({ ...r, getAttrs: (e) => ({ colspan: +e.getAttribute('colspan') || 1, rowspan: +e.getAttribute('rowspan') || 1 }) })) };
  // The table library needs this type to exist, but this app only uses plain cells.
  nodes.table_header = { ...T.table_header, toDOM: nodes.table_cell.toDOM, parseDOM: [] };

  DE.tableLook = (n) => {
    const pr = DE.Store.get(n.attrs.tblpr), c = ['tb'];
    let s = '';
    if (pr) {
      let st = at(kid(pr, 'tblStyle'), 'val');
      if (!st) for (const x of DE.cur.styleMap.values()) if (x.type === 'table' && at(x.el, 'default') === '1') st = x.id;
      if (st) c.push('ts-' + st.replace(/[^\w-]/g, '_'));
      const l = kid(pr, 'tblLook');
      if (l) {
        const v = parseInt(at(l, 'val') || '0', 16);
        const f = (n2, bit) => (at(l, n2) != null ? at(l, n2) === '1' || at(l, n2) === 'true' : !!(v & bit));
        if (f('firstRow', 0x20)) c.push('lk-fr'); if (f('lastRow', 0x40)) c.push('lk-lr');
        if (f('firstColumn', 0x80)) c.push('lk-fc'); if (f('lastColumn', 0x100)) c.push('lk-lc');
        if (!f('noHBand', 0x200)) c.push('lk-bh');
      }
      s += tableVars(pr);
      const jc = at(kid(pr, 'jc'), 'val'), ind = num(at(kid(pr, 'tblInd'), 'w'));
      if (jc === 'center') s += 'margin-left:auto;margin-right:auto;'; else if (jc === 'right' || jc === 'end') s += 'margin-left:auto;';
      else if (ind) s += `margin-left:${px(ind)}px;`;
    }
    return { cls: c.join(' '), css: s };
  };

  const styled = (css) => ['span', { style: css }, 0];
  const css = (prop, get) => ({ style: prop, getAttrs: get });
  const marks = {
    link: { attrs: def({ href: '', anchor: '', xml: '' }), inclusive: false,
      toDOM: (m) => ['a', { href: DE.safeUrl(m.attrs.href) || '#' + m.attrs.anchor, title: (m.attrs.href || 'Place in this document') + '\nCtrl + click to open', rel: 'noopener noreferrer' }, 0],
      parseDOM: [{ tag: 'a[href]', getAttrs: (e) => { const u = DE.safeUrl(e.getAttribute('href')); return u ? { href: u } : false; } }] },
    track: { attrs: def({ kind: 'ins', xml: '', who: '', when: '', outer: '' }), inclusive: false,
      toDOM: (m) => ['span', { class: 'tr-' + (/ins|To/.test(m.attrs.kind) ? 'ins' : 'del'), title: `${/ins|To/.test(m.attrs.kind) ? 'Added' : 'Deleted'} by ${m.attrs.who || 'someone'}${m.attrs.when ? ' on ' + m.attrs.when.slice(0, 10) : ''}` }, 0] },
    control: { attrs: def({ xml: '' }), toDOM: () => ['span', { class: 'ctl' }, 0] },
    cmt: { attrs: def({ id: '' }), excludes: '', inclusive: false, toDOM: (m) => ['span', { class: 'cmt', 'data-comment': m.attrs.id }, 0] },
    bm: { attrs: def({ id: '', name: '', xml: '' }), excludes: '', inclusive: false, toDOM: (m) => ['span', { 'data-bm': m.attrs.name }, 0] },
    rpr: { attrs: def({ xml: '' }), toDOM: (m) => {
      const e = DE.Store.get(m.attrs.xml), cs = at(kid(e, 'rStyle'), 'val');
      return ['span', { class: cs ? 'cs-' + cs.replace(/[^\w-]/g, '_') : null, style: DE.runCss(DE.cur.runProps(e)) || null }, 0];
    } },
    font: { attrs: def({ v: '', xml: '' }), toDOM: (m) => styled(DE.runCss({ font: m.attrs.v, east: at(DE.Store.get(m.attrs.xml), 'eastAsia') })) },
    size: { attrs: def({ v: 11 }), toDOM: (m) => styled(DE.runCss({ size: m.attrs.v })) },
    color: { attrs: def({ v: 'auto', xml: '' }), toDOM: (m) => styled(DE.runCss({ color: m.attrs.v })) },
    hl: { attrs: def({ v: 'yellow' }), toDOM: (m) => styled(DE.runCss({ hl: m.attrs.v })) },
    bold: { attrs: def({ v: true }), toDOM: (m) => styled(DE.runCss({ bold: m.attrs.v })),
      parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: (e) => e.style.fontWeight !== 'normal' && null }, css('font-weight', (v) => (/^(bold|[6-9]00)$/.test(v) ? null : false))] },
    italic: { attrs: def({ v: true }), toDOM: (m) => styled(DE.runCss({ italic: m.attrs.v })), parseDOM: [{ tag: 'i' }, { tag: 'em' }, css('font-style', (v) => (v === 'italic' ? null : false))] },
    ul: { attrs: def({ v: 'single', xml: '' }), toDOM: (m) => styled(DE.runCss({ ul: m.attrs.v })), parseDOM: [{ tag: 'u' }] },
    strike: { attrs: def({ v: true }), toDOM: (m) => styled(DE.runCss({ strike: m.attrs.v })), parseDOM: [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }] },
    vert: { attrs: def({ v: 'superscript' }), toDOM: (m) => styled(DE.runCss({ vert: m.attrs.v })), parseDOM: [{ tag: 'sup' }, { tag: 'sub', attrs: { v: 'subscript' } }] },
  };
  DE.safeUrl = (u) => { u = String(u || '').trim(); return /^(https?:|mailto:|tel:)/i.test(u) ? u : ''; };

  // Copying inside the app keeps every setting. Each piece carries a private label for that.
  for (const name in nodes) if (!['doc', 'text'].includes(name)) nodes[name].parseDOM = [
    { tag: `[data-den="${name}"]`, priority: 90, getAttrs: (e) => read(e) }, ...(nodes[name].parseDOM || [])];
  for (const name in marks) marks[name].parseDOM = [
    { tag: `span[data-dem="${name}"],a[data-dem="${name}"]`, priority: 90, getAttrs: (e) => read(e) }, ...(marks[name].parseDOM || [])];
  function read(e) { if (e.dataset.key !== DE.Store.key) return false; try { return JSON.parse(e.dataset.attrs); } catch (x) { return false; } }

  const schema = (DE.schema = new model.Schema({ nodes, marks }));

  const base = model.DOMSerializer.fromSchema(schema);
  const label = (spec, attr, name, attrs) => {
    const r = model.DOMSerializer.renderSpec(document, spec);
    r.dom.setAttribute(attr, name); r.dom.setAttribute('data-key', DE.Store.key); r.dom.setAttribute('data-attrs', JSON.stringify(attrs));
    return r;
  };
  const cn = {}, cm = {};
  for (const k in base.nodes) cn[k] = k === 'text' ? base.nodes[k] : (n) => label(base.nodes[k](n), 'data-den', k, n.attrs);
  for (const k in base.marks) cm[k] = (m, inline) => label(base.marks[k](m, inline), 'data-dem', k, m.attrs);
  DE.clipboard = new model.DOMSerializer(cn, cm);
})();
