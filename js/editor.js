// Editing commands and the live editor.
(function () {
  const DE = window.DE, { NS, mk, px, Store } = DE;
  const { EditorState, Plugin, PluginKey, TextSelection, NodeSelection, Selection } = PM.state;
  const { EditorView, Decoration, DecorationSet } = PM.view;
  const C = PM.commands, T = PM.tables, H = PM.history;
  const S = () => DE.schema;

  // ---- what is selected ----
  const paras = (state) => {
    const out = [], { selection: s } = state;
    const add = (from, to) => state.doc.nodesBetween(from, to, (n, pos) => { if (n.type.name === 'paragraph') { if (!out.some((o) => o.pos === pos)) out.push({ node: n, pos }); return false; } return true; });
    s.ranges.forEach((r) => add(r.$from.pos, Math.max(r.$from.pos, r.$to.pos)));
    return out;
  };
  // The formatting in effect at the cursor or the start of the selection.
  DE.look = (state) => {
    const { $from, empty, from, to } = state.selection;
    let para = $from.parent.type.name === 'paragraph' ? $from.parent : null;
    let marks = state.storedMarks || $from.marks();
    if (!empty) {
      let found = null;
      state.doc.nodesBetween(from, to, (n, pos, parent) => { if (!found && n.isInline && pos + n.nodeSize > from) { found = n; if (parent.type.name === 'paragraph') para = parent; } return !found; });
      if (found) marks = found.marks;
    }
    if (!para) return null;
    const eff = DE.paraEff(para.attrs), r = { ...eff.r }, m = {};
    for (const x of marks) m[x.type.name] = x.attrs;
    if (m.rpr) {
      const e = Store.get(m.rpr.xml), cs = DE.at(DE.kid(e, 'rStyle'), 'val');
      if (cs) for (const s of DE.cur.chain(cs)) Object.assign(r, DE.cur.runProps(DE.kid(s.el, 'rPr')));
    }
    const base = { ...r };
    for (const [k, p] of [['font', 'font'], ['size', 'size'], ['color', 'color'], ['hl', 'hl'], ['bold', 'bold'], ['italic', 'italic'], ['ul', 'ul'], ['strike', 'strike'], ['vert', 'vert']]) if (m[k]) r[p] = m[k].v;
    return { para, p: eff.p, r, base, list: eff.list, marks: m };
  };

  // ---- text formatting ----
  const setMark = (name, attrs) => (state, dispatch) => {
    const type = S().marks[name], mark = attrs ? type.create(attrs) : null, { ranges, empty, $cursor } = state.selection;
    if (!dispatch) return true;
    const tr = state.tr;
    if (empty && $cursor) { if (mark) tr.addStoredMark(mark); else tr.removeStoredMark(type); }
    else ranges.forEach((r) => { if (mark) tr.addMark(r.$from.pos, r.$to.pos, mark); else tr.removeMark(r.$from.pos, r.$to.pos, type); });
    dispatch(tr);
    return true;
  };
  DE.setMark = setMark;
  // Bold and friends: on, off, or "off here" when the style itself is bold.
  DE.toggle = (name) => (state, dispatch) => {
    const l = DE.look(state);
    if (!l) return false;
    const vals = { ul: ['single', 'none'], bold: [true, false], italic: [true, false], strike: [true, false] }[name];
    const isSet = (v) => !!v && v !== 'none';
    const now = isSet(l.r[name]);
    return setMark(name, now ? (isSet(l.base[name]) ? { v: vals[1] } : null) : { v: vals[0] })(state, dispatch);
  };
  DE.toggleVert = (v) => (state, dispatch) => { const l = DE.look(state); return !!l && setMark('vert', l.r.vert === v ? null : { v })(state, dispatch); };
  DE.clearFormat = (state, dispatch) => {
    if (!dispatch) return true;
    const names = ['font', 'size', 'color', 'hl', 'bold', 'italic', 'ul', 'strike', 'vert', 'rpr'], tr = state.tr;
    state.selection.ranges.forEach((r) => names.forEach((n) => tr.removeMark(r.$from.pos, r.$to.pos, S().marks[n])));
    if (state.selection.empty) tr.setStoredMarks([]);
    else paras(state).forEach(({ node, pos }) => tr.setNodeMarkup(pos, null, { ...node.attrs, align: null, indL: node.attrs.numId ? node.attrs.indL : null, indR: null, indF: node.attrs.numId ? node.attrs.indF : null, before: null, after: null, line: null }));
    dispatch(tr);
    return true;
  };

  // ---- paragraph formatting ----
  const setPara = (fn) => (state, dispatch) => {
    const list = paras(state);
    if (!list.length) return false;
    if (dispatch) {
      const tr = state.tr;
      list.forEach(({ node, pos }, i) => { const a = fn(node, i); if (a) tr.setNodeMarkup(pos, null, { ...node.attrs, ...a }); });
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
  DE.setPara = setPara;
  DE.setStyle = (id) => setPara(() => ({ style: id === DE.cur.defP ? '' : id }));
  // While changes are recorded, the delete keys step over words that are already crossed out.
  const rubOut = (dir) => (state, dispatch) => {
    const { $cursor } = state.selection; if (!DE.cur.track || !$cursor || $cursor.parent.type.name !== 'paragraph') return false;
    const p = $cursor.parent, s = $cursor.start(), gone = (n) => n.marks.some((m) => m.type.name === 'track' && !/ins|To/.test(m.attrs.kind)); let at_ = $cursor.parentOffset;
    for (;;) { const c = dir < 0 ? p.childBefore(at_) : p.childAfter(at_); if (!c.node || !gone(c.node)) break; at_ = dir < 0 ? c.offset : c.offset + c.node.nodeSize; }
    const c = dir < 0 ? p.childBefore(at_) : p.childAfter(at_); if (!c.node) { if (at_ === $cursor.parentOffset) return false; if (dispatch) dispatch(state.tr.setSelection(TextSelection.create(state.doc, s + at_))); return true; }
    let n = 1; if (c.node.isText) { const t = dir < 0 ? c.node.text.slice(0, at_ - c.offset) : c.node.text.slice(at_ - c.offset), g = [...new Intl.Segmenter().segment(t)]; n = g[dir < 0 ? g.length - 1 : 0].segment.length; }
    if (dispatch) { const from = s + (dir < 0 ? at_ - n : at_), base = state.apply(state.tr.setSelection(TextSelection.create(state.doc, s + at_))); dispatch(DE.trackEdit(base, base.tr.delete(from, from + n)).setMeta('notrack', true)); }
    return true;
  };
  const isBullet = (l) => l && l.lvl.fmt === 'bullet';
  DE.toggleList = (kind) => (state, dispatch, view) => {
    const list = paras(state).filter((x) => x.node.content.size || paras(state).length === 1);
    if (!list.length) return false;
    const on = list.every(({ node }) => { const l = DE.cur.listOf(node.attrs); return l && isBullet(l) === (kind === 'bullet'); });
    if (on) return unlist(state, dispatch, view);
    if (!dispatch) return true;
    // Continue the list just above, if there is one of the same kind.
    let id = null;
    const $p = state.doc.resolve(list[0].pos), before = $p.nodeBefore;
    if (before && before.type.name === 'paragraph') { const l = DE.cur.listOf(before.attrs); if (l && isBullet(l) === (kind === 'bullet') && !l.fromStyle) id = l.numId; }
    if (!id) id = DE.cur.makeList(kind);
    const tight = DE.cur.ensureStyle('List Paragraph'), tr = state.tr;
    list.forEach(({ node, pos }) => { const l = DE.cur.listOf(node.attrs); tr.setNodeMarkup(pos, null, { ...node.attrs, style: node.attrs.style || tight, numId: id, ilvl: l ? l.ilvl : 0, indL: null, indF: null }); });
    dispatch(tr.scrollIntoView());
    return true;
  };
  const unlist = setPara((n) => { const s = DE.cur.resolve(n.attrs.style).p, st = DE.cur.styleMap.get(n.attrs.style); return { ...(st && st.name === 'List Paragraph' ? { style: '' } : {}), numId: s.numId ? '0' : null, ilvl: null, indL: null, indF: s.numId ? 0 : null }; });
  DE.indent = (dir) => setPara((n) => {
    const l = DE.cur.listOf(n.attrs);
    if (l) { const v = Math.max(0, Math.min(8, l.ilvl + dir)); return v === l.ilvl || !DE.cur.level(l.numId, v) ? null : { ilvl: v, numId: l.numId, indL: null, indF: null }; }
    const now = DE.paraEff(n.attrs).p.indL || 0;
    return { indL: Math.max(0, now + dir * 720) };
  });

  // ---- typing keys ----
  const enter = (state, dispatch) => {
    const { $from, $to } = state.selection;
    if (state.selection instanceof NodeSelection && state.selection.node.isBlock) return false;
    const p = $from.parent;
    if (p.type.name !== 'paragraph') return false;
    const l = DE.cur.listOf(p.attrs);
    if (l && !l.fromStyle && !p.content.size) return l.ilvl > 0 ? DE.indent(-1)(state, dispatch) : unlist(state, dispatch);
    if (!dispatch) return true;
    const atEnd = $to.parentOffset === $to.parent.content.size;
    const marks = state.storedMarks || $from.marks();
    const tr = state.tr;
    tr.deleteSelection();
    const pos = tr.selection.from, a = { ...tr.selection.$from.parent.attrs, pre: null, bm: null, pbb: null };
    const st = DE.cur.styleMap.get(a.style);
    const next = atEnd && st && st.next && st.next !== a.style ? (st.next === DE.cur.defP ? '' : st.next) : null;
    if (next != null && DE.cur.styleMap.has(st.next)) Object.assign(a, { style: next, ppr: '', align: null, indL: null, indR: null, indF: null, before: null, after: null, line: null, numId: null, ilvl: null });
    tr.split(pos, 1, [{ type: S().nodes.paragraph, attrs: a }]);
    const firstPos = tr.mapping.map(pos, -1), $f = tr.doc.resolve(firstPos);
    if ($f.parent.attrs.post) tr.setNodeMarkup($f.before(), null, { ...$f.parent.attrs, post: null });
    const keep = next != null ? [] : marks.filter((m) => !['link', 'track', 'cmt', 'bm', 'control'].includes(m.type.name));
    tr.ensureMarks(keep);
    dispatch(tr.scrollIntoView());
    return true;
  };
  const backspace = (state, dispatch, view) => {
    const { $cursor } = state.selection;
    if (!$cursor || $cursor.parentOffset > 0 || $cursor.parent.type.name !== 'paragraph') return false;
    const a = $cursor.parent.attrs, l = DE.cur.listOf(a);
    if (l && !l.fromStyle) return unlist(state, dispatch, view);
    if ((a.indL || 0) > 0 || (a.indF || 0) > 0) return setPara(() => ({ indL: null, indF: null }))(state, dispatch);
    return false;
  };
  const insert = (name, attrs) => (state, dispatch) => {
    const n = S().nodes[name].create(attrs);
    if (state.selection.$from.parent.type.name !== 'paragraph') return false;
    if (dispatch) { const marks = state.storedMarks || state.selection.$from.marks(); dispatch(state.tr.replaceSelectionWith(n.mark(marks.filter((m) => m.type.name !== 'link')), false).scrollIntoView()); }
    return true;
  };
  DE.insert = insert;
  const tabKey = (state, dispatch, view) => {
    if (T.isInTable(state)) { if (T.goToNextCell(1)(state, dispatch)) return true; if (dispatch) { DE.grow(T.addRowAfter)(state, dispatch); T.goToNextCell(1)(view.state, view.dispatch); } return true; }
    const { $from, empty } = state.selection;
    if (DE.cur.listOf($from.parent.attrs || {}) && ($from.parentOffset === 0 || !empty)) return DE.indent(1)(state, dispatch);
    if (!empty && paras(state).length > 1) return DE.indent(1)(state, dispatch);
    return insert('tab')(state, dispatch);
  };
  const shiftTab = (state, dispatch) => (T.isInTable(state) ? T.goToNextCell(-1)(state, dispatch) || true : DE.indent(-1)(state, dispatch));

  // ---- links, tables, pictures ----
  DE.setLink = (href, text) => (state, dispatch) => {
    const { from, to, empty, $from } = state.selection, m = S().marks.link.create({ href });
    const tr = state.tr;
    if (empty) {
      const old = linkRange($from);
      if (old) tr.removeMark(old.from, old.to, S().marks.link).addMark(old.from, old.to, m);
      else tr.replaceSelectionWith(S().text(text || href, m.addToSet($from.marks())), false);
    } else tr.removeMark(from, to, S().marks.link).addMark(from, to, m);
    const plain = tr.doc.resolve(tr.mapping.map(from)); void plain;
    dispatch(tr.scrollIntoView());
    return true;
  };
  DE.unlink = (state, dispatch) => {
    const { from, to, empty, $from } = state.selection, r = empty ? linkRange($from) : { from, to };
    if (!r) return false;
    if (dispatch) dispatch(state.tr.removeMark(r.from, r.to, S().marks.link));
    return true;
  };
  function linkRange($p) {
    const type = S().marks.link, p = $p.parent;
    const near = p.childAfter($p.parentOffset), left = p.childBefore($p.parentOffset);
    const node = near.node && type.isInSet(near.node.marks) ? near : left.node && type.isInSet(left.node.marks) ? left : null;
    if (!node) return null;
    const m = type.isInSet(node.node.marks);
    let i = node.index, j = node.index, from = $p.start() + node.offset, to = from + node.node.nodeSize;
    while (i > 0 && m.isInSet(p.child(i - 1).marks)) from -= p.child(--i).nodeSize;
    while (j < p.childCount - 1 && m.isInSet(p.child(j + 1).marks)) to += p.child(++j).nodeSize;
    return { from, to, href: m.attrs.href, text: p.textBetween(from - $p.start(), to - $p.start()) };
  }
  DE.linkRange = linkRange;

  DE.insertTable = (rows, cols) => (state, dispatch) => {
    const d = DE.cur, x = d.xml, N = S().nodes, full = Math.floor((d.page.w - d.page.left - d.page.right) / 15), w = Math.floor(full / cols);
    const line = (n) => mk(x, n, { val: 'single', sz: 4, space: 0, color: '808080' });
    const pr = mk(x, 'tblPr', null, mk(x, 'tblW', { w: w * cols * 15, type: 'dxa' }), mk(x, 'tblBorders', null, ...['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(line)),
      mk(x, 'tblLayout', { type: 'fixed' }), mk(x, 'tblCellMar', null, mk(x, 'left', { w: 108, type: 'dxa' }), mk(x, 'right', { w: 108, type: 'dxa' })));
    const cell = () => N.table_cell.create({ colwidth: [w] }, N.paragraph.create({ after: 0 }));
    const t = N.table.create({ tblpr: Store.put(pr) }, Array.from({ length: rows }, () => N.table_row.create(null, Array.from({ length: cols }, cell))));
    const { $from } = state.selection;
    if (dispatch) {
      const tr = state.tr, empty = $from.parent.type.name === 'paragraph' && !$from.parent.content.size && $from.depth === 1;
      const at_ = $from.depth ? $from.after() : $from.pos;
      tr.insert(at_, [t, N.paragraph.create()]);
      if (empty && !$from.parent.attrs.pre) tr.delete($from.before(), $from.after());
      const start = tr.mapping.slice(1).map(empty ? $from.before() : at_, -1);
      tr.setSelection(Selection.near(tr.doc.resolve(start + 1)));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
  // Adding rows or columns: new cells look like their neighbors, and new columns share the width the table already has.
  DE.grow = (cmd, column) => (state, dispatch) => {
    if (!dispatch) return cmd(state);
    const rect = T.isInTable(state) && T.selectedRect(state);
    if (!rect) return false;
    const seen = new Set();
    rect.table.descendants((n) => { if (n.type.name === 'table_cell') { seen.add(n); return false; } return true; });
    return cmd(state, (tr) => {
      const start = rect.tableStart, table = tr.doc.nodeAt(start - 1);
      if (!table || table.type.name !== 'table') return dispatch(tr);
      const map = T.TableMap.get(table), old = T.TableMap.get(rect.table), jobs = [], fresh = new Set();
      map.map.forEach((p, i) => {
        const c = table.nodeAt(p);
        if (fresh.has(p) || seen.has(c) || c.attrs.tcpr || c.textContent || c.childCount !== 1 || c.firstChild.attrs.oid != null) return;
        fresh.add(p);
        const col = i % map.width, row = (i - col) / map.width;
        const near = [[row, col - 1], [row, col + 1], [row - 1, col], [row + 1, col]];
        const pick = (column ? near : near.slice(2).concat(near.slice(0, 2))).find(([r, k]) => r >= 0 && k >= 0 && r < map.height && k < map.width && !fresh.has(map.map[r * map.width + k]) && map.map[r * map.width + k] !== p);
        if (pick) jobs.push([p, table.nodeAt(map.map[pick[0] * map.width + pick[1]])]);
      });
      for (const [p, src] of jobs) {
        const like = src.firstChild.type.name === 'paragraph' ? src.firstChild.attrs : null, c = tr.doc.nodeAt(start + p);
        tr.setNodeMarkup(start + p, null, { ...c.attrs, tcpr: src.attrs.tcpr, bg: src.attrs.bg });
        if (like && c.firstChild.type.name === 'paragraph') tr.setNodeMarkup(start + p + 1, null, { ...like, pre: null, post: null, bm: null, oid: null, pbb: null });
      }
      if (column && map.width > old.width) {
        const w = new Array(map.width).fill(0);
        map.map.forEach((p, i) => { const c = table.nodeAt(p), k = i % map.width - map.colCount(p); if (c.attrs.colwidth && c.attrs.colwidth[k]) w[i % map.width] = c.attrs.colwidth[k]; });
        const known = w.filter(Boolean), sum = known.reduce((x, y) => x + y, 0);
        if (known.length) {
          const avg = sum / known.length, all = w.map((x) => x || avg), scale = sum / all.reduce((x, y) => x + y, 0), done = new Set();
          map.map.forEach((p, i) => {
            if (done.has(p)) return; done.add(p);
            const c = tr.doc.nodeAt(start + p), at_ = i % map.width;
            tr.setNodeMarkup(start + p, null, { ...c.attrs, colwidth: all.slice(at_, at_ + c.attrs.colspan).map((x) => Math.max(20, Math.round(x * scale))) });
          });
        }
      }
      dispatch(tr);
    });
  };
  DE.cellColor = (hex) => (state, dispatch) => T.setCellAttr('bg', hex)(state, dispatch);

  DE.insertImage = async (view, file, pos) => {
    let bytes = new Uint8Array(await file.arrayBuffer()), type = file.type;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('This picture could not be read.')); img.src = url; });
      let w = img.naturalWidth || 400, h = img.naturalHeight || 300;
      if (!['image/png', 'image/jpeg', 'image/gif'].includes(type)) {
        const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
        bytes = new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/png'))).arrayBuffer()); type = 'image/png';
      }
      const g = DE.cur.page, max = px(g.w - g.left - g.right), tall = px(g.h - g.top - g.bottom) * 0.9, k = Math.min(1, max / w, tall / h);
      w = Math.round(w * k); h = Math.round(h * k);
      const ext = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif' }[type];
      const id = DE.cur.addImage(bytes, ext, type), n = (DE.picNo = (DE.picNo || 5000) + 1), cx = w * 9525, cy = h * 9525;
      const x = DE.parseXml(`<w:drawing xmlns:w="${NS.W}" xmlns:wp="${NS.WP}" xmlns:a="${NS.A}" xmlns:r="${NS.R}" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="Picture ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`);
      const node = S().nodes.image.create({ xml: Store.put(x.documentElement), src: DE.cur.mediaUrl(id), w, h });
      const tr = view.state.tr;
      if (pos != null) tr.insert(pos, node); else tr.replaceSelectionWith(node, false);
      view.dispatch(tr.scrollIntoView());
    } finally { URL.revokeObjectURL(url); }
  };

  // ---- live helpers ----
  const labelKey = new PluginKey('labels');
  const labelSet = (doc) => {
    const L = new DE.Labels(DE.cur), out = [], notes = new Map(), no = { f: 0, e: 0 };
    doc.descendants((n, pos) => {
      if (n.type.name === 'table') {
        // A row that starts beside a cell merged from above has no real first cell.
        const m = PM.tables.TableMap.get(n);
        let at_ = pos + 1;
        n.forEach((row, _, r) => { if (r && row.childCount && m.map[r * m.width] === m.map[(r - 1) * m.width]) out.push(Decoration.node(at_ + 1, at_ + 1 + row.firstChild.nodeSize, { class: 'mid' })); at_ += row.nodeSize; });
      }
      if (n.type.name !== 'paragraph') return !n.isInline;
      // Notes are numbered in the order they appear.
      n.forEach((c, o) => { if (c.type.name === 'atom' && c.attrs.kind === 'note') { const e = Store.get(c.attrs.xml), k = e ? e.localName[0] : 'f', id = k + (e ? DE.at(e, 'id') : ''), own = e && DE.at(e, 'customMarkFollows'); if (!notes.has(id)) notes.set(id, own ? 0 : ++no[k]); out.push(Decoration.node(pos + 1 + o, pos + 1 + o + c.nodeSize, { 'data-n': own ? '' : DE.formatNumber(notes.get(id), DE.cur.noteFmt[k]) })); } });
      const l = L.next(n.attrs);
      if (l && l.text !== '') {
        const e = DE.paraEff(n.attrs), f = e.p.indF || 0, r = l.lvl.r;
        let v = `--lw:${f < 0 ? px(-f) + 'px' : 'auto'};--lg:${l.lvl.suff === 'nothing' ? 0 : f < 0 ? '.15em' : '.6em'};`;
        if (r.bold != null) v += `--lb:${r.bold ? 700 : 400};`;
        if (r.italic != null) v += `--li:${r.italic ? 'italic' : 'normal'};`;
        if (r.color && r.color !== 'auto') v += `--lc:#${r.color};`;
        out.push(Decoration.node(pos, pos + n.nodeSize, { class: 'li', 'data-label': l.text, style: v }));
      }
      return false;
    });
    return DecorationSet.create(doc, out);
  };
  const labels = () => new Plugin({ key: labelKey, state: { init: (_, s) => labelSet(s.doc), apply: (tr, v) => (tr.docChanged || tr.getMeta(labelKey) ? labelSet(tr.doc) : v) }, props: { decorations(s) { return labelKey.getState(s); } } });

  // Text typed inside somebody's tracked change is not theirs, so it is kept out of it.
  const ownText = () => new Plugin({ appendTransaction(_, __, state) {
    const { empty, $from } = state.selection;
    if (!empty || $from.parent.type.name !== 'paragraph') return null;
    if (!state.storedMarks && !$from.parent.content.size) {
      const e = DE.kid(Store.get($from.parent.attrs.ppr), 'rPr');
      if (!e) return null;
      const c = e.cloneNode(true);
      for (const k of DE.kids(c)) if (['ins', 'del', 'moveFrom', 'moveTo', 'rPrChange', 'vanish'].includes(k.localName)) k.remove();
      const m = new DE.Reader(DE.cur).runMarks(c);
      return m.length ? state.tr.setStoredMarks(PM.model.Mark.setFrom(m)) : null;
    }
    const now = state.storedMarks || $from.marks();
    if (!now.some((m) => m.type.name === 'track')) return null;
    return state.tr.setStoredMarks(now.filter((m) => m.type.name !== 'track'));
  } });

  // ---- find and replace ----
  const findKey = (DE.findKey = new PluginKey('find'));
  const search = (doc, q, cs) => {
    const hits = [];
    if (!q) return hits;
    const needle = cs ? q : q.toLowerCase();
    doc.descendants((n, pos) => {
      if (!n.isTextblock) return true;
      let text = n.textBetween(0, n.content.size, null, (l) => (l.type.name === 'tab' ? '\t' : '\ufffc'));
      // Every non-text piece counts as one character, so positions line up.
      if (text.length !== n.content.size) return false;
      if (!cs) { const low = text.toLowerCase(); text = low.length === text.length ? low : text; }
      for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) hits.push({ from: pos + 1 + i, to: pos + 1 + i + needle.length });
      return false;
    });
    return hits;
  };
  const findPlugin = () => new Plugin({
    key: findKey,
    state: {
      init: () => ({ q: '', cs: false, hits: [], at: -1, set: DecorationSet.empty }),
      apply(tr, v, _, state) {
        const m = tr.getMeta(findKey);
        if (!m && !(tr.docChanged && v.q)) return v;
        const n = { ...v, ...m };
        if (!m || m.q != null || m.cs != null || tr.docChanged) n.hits = search(tr.doc, n.q, n.cs);
        if (n.at >= n.hits.length) n.at = n.hits.length - 1;
        void state;
        n.set = DecorationSet.create(tr.doc, n.hits.map((h, i) => Decoration.inline(h.from, h.to, { class: i === n.at ? 'hit now' : 'hit' })));
        return n;
      },
    },
    props: { decorations(s) { return findKey.getState(s).set; } },
  });
  DE.find = {
    set(view, q, cs) {
      view.dispatch(view.state.tr.setMeta(findKey, { q, cs, at: -1 }));
      const s = findKey.getState(view.state), from = view.state.selection.from;
      if (s.hits.length) { const i = s.hits.findIndex((h) => h.from >= from); this.go(view, i < 0 ? 0 : i); }
    },
    go(view, at) {
      const s = findKey.getState(view.state), n = s.hits.length;
      if (!n) return;
      at = ((at % n) + n) % n;
      const h = s.hits[at];
      view.dispatch(view.state.tr.setMeta(findKey, { at }).setSelection(TextSelection.create(view.state.doc, h.from, h.to)));
      const e = view.domAtPos(h.from).node, el = e.nodeType === 1 ? e : e.parentElement;
      el.scrollIntoView({ block: 'center' });
    },
    step(view, d) { this.go(view, findKey.getState(view.state).at + d); },
    replace(view, text, all) {
      const s = findKey.getState(view.state);
      if (!s.hits.length) return 0;
      const list = all ? s.hits : [s.hits[Math.max(0, s.at)]], tr = view.state.tr;
      [...list].reverse().forEach((h) => { const marks = tr.doc.resolve(h.from + 1).marks(); if (text) tr.replaceWith(h.from, h.to, S().text(text, marks)); else tr.delete(h.from, h.to); });
      view.dispatch(tr);
      if (!all) this.go(view, Math.max(0, s.at));
      return list.length;
    },
    clear(view) { view.dispatch(view.state.tr.setMeta(findKey, { q: '', at: -1 })); },
  };

  // ---- pasting from other programs ----
  DE.pasteStyle = (name) => DE.cur.ensureStyle(name);
  let pasteLists = new Map();
  DE.pasteList = (k) => { if (!pasteLists.has(k)) pasteLists.set(k, DE.cur.makeList(k.startsWith('b') ? 'bullet' : 'number')); return pasteLists.get(k); };
  const cleanPaste = (html) => {
    pasteLists = new Map();
    if (html.includes(`data-key="${Store.key}"`)) return html;
    const d = new DOMParser().parseFromString(html, 'text/html');
    d.querySelectorAll('style,script,meta,link,title,xml,iframe,object,o\\:p').forEach((e) => { if (!e.textContent.trim() || e.localName !== 'o:p') e.remove(); });
    let n = 0;
    d.querySelectorAll('ul,ol').forEach((l) => { l.dataset.n = l.parentElement.closest('ul,ol') ? l.parentElement.closest('ul,ol').dataset.n : ++n; });
    [...d.querySelectorAll('li')].reverse().forEach((li) => {
      const l = li.closest('ul,ol');
      if (!l) return;
      let level = -1; for (let e = l; e; e = e.parentElement && e.parentElement.closest('ul,ol')) level++;
      const p = d.createElement('p');
      p.dataset.list = (l.localName === 'ul' ? 'b' : 'n') + l.dataset.n; p.dataset.level = Math.min(8, level);
      const rest = [];
      for (const c of [...li.childNodes]) { if (c.nodeType === 1 && (/^(ul|ol|table)$/.test(c.localName) || c.dataset.list)) rest.push(c); else if (c.nodeType === 1 && /^(p|div)$/.test(c.localName)) p.append(...c.childNodes); else p.append(c); }
      li.replaceWith(p, ...rest);
    });
    d.querySelectorAll('ul,ol').forEach((l) => l.replaceWith(...l.childNodes));
    return d.body.innerHTML;
  };

  // ---- pieces with their own behavior ----
  class ImageView {
    constructor(node, view, getPos) { this.view = view; this.getPos = getPos; this.draw(node); }
    draw(node) {
      this.node = node;
      const dom = S().nodes.image.spec.toDOM(node);
      if (this.dom) { this.dom.className = dom.className + (this.dom.classList.contains('sel') ? ' sel' : ''); this.dom.replaceChildren(...dom.childNodes); } else this.dom = dom;
      const h = document.createElement('span');
      h.className = 'grip'; h.title = 'Drag to resize';
      h.addEventListener('pointerdown', (e) => this.drag(e, h));
      this.dom.append(h);
    }
    drag(e, h) {
      e.preventDefault(); e.stopPropagation();
      const pic = this.dom.firstElementChild, z = pic.getBoundingClientRect().width / this.node.attrs.w || 1, x0 = e.clientX, { w, h: ht } = this.node.attrs;
      h.setPointerCapture(e.pointerId);
      let nw = w;
      const move = (ev) => { nw = Math.max(16, Math.round(w + (ev.clientX - x0) / z)); pic.style.width = nw + 'px'; if (pic.localName !== 'img') pic.style.height = Math.round((nw * ht) / w) + 'px'; };
      const up = () => {
        h.removeEventListener('pointermove', move);
        if (nw !== w) { const pos = this.getPos(); this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, null, { ...this.node.attrs, w: nw, h: Math.max(1, Math.round((nw * ht) / w)) }, this.node.marks)); }
      };
      h.addEventListener('pointermove', move); h.addEventListener('pointerup', up, { once: true });
    }
    update(n) { if (n.type !== this.node.type) return false; if (n !== this.node) this.draw(n); return true; }
    selectNode() { this.dom.classList.add('sel'); }
    deselectNode() { this.dom.classList.remove('sel'); }
    stopEvent(e) { return e.target.className === 'grip' && e.type !== 'dragstart'; }
    ignoreMutation() { return true; }
  }
  class TableView extends T.TableView {
    constructor(node, w) { super(node, w); this.look(node); }
    look(node) {
      const l = DE.tableLook(node);
      this.table.className = l.cls;
      l.css.split(';').forEach((r) => { const i = r.indexOf(':'); if (i > 0) this.table.style.setProperty(r.slice(0, i), r.slice(i + 1)); });
    }
    update(node) { if (!super.update(node)) return false; this.look(node); return true; }
  }

  DE.createState = (doc) => EditorState.create({
    doc,
    plugins: [
      findPlugin(), DE.writingPlugin(), labels(), DE.pagesPlugin(), ...DE.sectionPlugins(), ownText(),
      PM.keymap.keymap({
        Enter: enter, Backspace: C.chainCommands(rubOut(-1), backspace), Delete: rubOut(1), Tab: tabKey, 'Shift-Tab': shiftTab, 'Shift-Enter': insert('hard_break'), 'Mod-Enter': insert('page_break'),
        'Mod-b': DE.toggle('bold'), 'Mod-i': DE.toggle('italic'), 'Mod-u': DE.toggle('ul'), 'Mod-z': H.undo, 'Mod-y': H.redo, 'Shift-Mod-z': H.redo,
        'Mod-l': setPara(() => ({ align: 'left' })), 'Mod-e': setPara(() => ({ align: 'center' })), 'Mod-r': setPara(() => ({ align: 'right' })), 'Mod-j': setPara(() => ({ align: 'justify' })),
      }),
      PM.keymap.keymap(C.baseKeymap),
      PM.dropcursor.dropCursor({ color: 'var(--accent)', width: 2 }), PM.gapcursor.gapCursor(),
      T.columnResizing({ View: TableView, cellMinWidth: 20, defaultCellMinWidth: 60 }), T.tableEditing(),
      H.history({ depth: 300 }),
    ],
  });

  DE.createView = (mount, doc, hooks) => {
    const view = new EditorView(mount, {
      state: DE.createState(doc),
      attributes: { class: 'page', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Document text', spellcheck: 'true' },
      nodeViews: {
        image: (n, v, p) => new ImageView(n, v, p),
        tab: () => { const dom = document.createElement('span'); dom.className = 'tab'; dom.textContent = '\u200b'; return { dom, ignoreMutation: () => true }; },
      },
      clipboardSerializer: DE.clipboard,
      transformPastedHTML: cleanPaste,
      dispatchTransaction(tr) { const old = view.state; if (DE.cur.track && !hooks.part) tr = DE.trackEdit(old, tr); view.updateState(old.apply(tr)); hooks.change(view, tr, old); },
      handlePaste(v, e) { return files(v, e.clipboardData, e.clipboardData && e.clipboardData.types.includes('text/html')); },
      handleDrop(v, e) {
        const f = e.dataTransfer && [...e.dataTransfer.files].filter((x) => x.type.startsWith('image/'));
        if (!f || !f.length) return false;
        const at_ = v.posAtCoords({ left: e.clientX, top: e.clientY });
        e.preventDefault(); e.stopPropagation();
        f.forEach((x) => DE.insertImage(v, x, at_ && v.state.doc.resolve(at_.pos).parent.isTextblock ? at_.pos : null).catch(hooks.error));
        return true;
      },
      handleClick(v, pos, e) {
        const a = e.target.closest && e.target.closest('a[href]');
        if (a && (e.ctrlKey || e.metaKey)) { const u = DE.safeUrl(a.getAttribute('href')); if (u) window.open(u, '_blank', 'noopener,noreferrer'); else if (hooks.go) hooks.go((a.getAttribute('href') || '').slice(1)); return true; }
        const c = e.target.closest && e.target.closest('[data-comment],[data-note]');
        if (c) hooks.note(c.dataset.comment != null ? 'c' + c.dataset.comment : 'n' + c.dataset.note);
        return false;
      },
      handleDoubleClickOn(v, pos, node, nodePos) { return !!hooks.open && (node.type.name === 'image' || (node.type.name === 'atom' && node.attrs.kind === 'math')) && hooks.open(node, nodePos); },
      handleDOMEvents: { click(v, e) { if (e.target.closest && e.target.closest('a')) e.preventDefault(); return false; } },
    });
    function files(v, data, html) {
      const f = data ? [...data.files].filter((x) => x.type.startsWith('image/')) : [];
      if (!f.length || html) return false;
      f.forEach((x) => DE.insertImage(v, x).catch(hooks.error));
      return true;
    }
    return view;
  };

  // A clean, empty document built from scratch.
  DE.blank = () => {
    const ct = 'application/vnd.openxmlformats-officedocument.wordprocessingml.', z = new DE.Zip(), h = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const letter = /^en-(US|CA)|^es-MX/.test(navigator.language || '');
    z.set('[Content_Types].xml', `${h}<Types xmlns="${NS.CT}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${ct}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${ct}styles+xml"/></Types>`);
    z.set('_rels/.rels', `${h}<Relationships xmlns="${NS.PR}"><Relationship Id="rId1" Type="${NS.R}/officeDocument" Target="word/document.xml"/></Relationships>`);
    z.set('word/_rels/document.xml.rels', `${h}<Relationships xmlns="${NS.PR}"><Relationship Id="rId1" Type="${NS.R}/styles" Target="styles.xml"/></Relationships>`);
    z.set('word/document.xml', `${h}<w:document xmlns:w="${NS.W}" xmlns:r="${NS.R}"><w:body><w:p/><w:sectPr><w:pgSz w:w="${letter ? 12240 : 11906}" w:h="${letter ? 15840 : 16838}"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
    const head = (n, id, sz, b, a) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${b}" w:after="${a}"/>${/\d/.test(n) ? `<w:outlineLvl w:val="${n.slice(-1) - 1}"/>` : ''}</w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`;
    z.set('word/styles.xml', `${h}<w:styles xmlns:w="${NS.W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${head('Title', 'Title', 48, 0, 160)}${head('heading 1', 'Heading1', 32, 320, 120)}${head('heading 2', 'Heading2', 26, 240, 80)}${head('heading 3', 'Heading3', 23, 200, 60)}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style></w:styles>`);
    return z.write();
  };
  DE.labelKey = labelKey;
})();
