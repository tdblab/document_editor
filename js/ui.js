// The Word screen: buttons, menus and panels.
(function () {
  const DE = window.DE, T = PM.tables, H = PM.history, U = DE.ui, { $, el, toast, fail, ask, svg, key, openMenu, closeMenu, closeFind } = U;
  let view = null, pages = null, savedDoc = null, savedRev = 0, zoom = 1, part = null; // part: the header, note or text box being edited
  const act = () => (part ? part.view : view);

  // ---- opening ----
  const dirty = () => !!view && ((DE.cur.partRev || 0) !== savedRev || (view.state.doc !== savedDoc && !view.state.doc.eq(savedDoc)));
  DE.apps.word = {
    kind: 'word', root: 'desk',
    open: async (buffer, name) => show(await DE.DocFile.open(buffer, name)),
    blank: async () => show(await DE.DocFile.open(await (await DE.blank()).arrayBuffer(), 'Untitled.docx')),
    leave() { DE.writing.stop(); dropPart(); if (pages) pages.destroy(); if (view) view.destroy(); if (DE.cur) DE.cur.close(); view = pages = null; DE.view = null; DE.cur = null; $('side').hidden = $('b-side').hidden = true; $('side').textContent = ''; $('table-tools').hidden = $('pic-tools').hidden = true; panelName = null; DE.speak(null); },
    copy: () => DE.save(DE.cur, view.state.doc), dirty, blob: () => { endPart(true); lastDoc = view.state.doc; lastRev = DE.cur.partRev || 0; return DE.save(DE.cur, lastDoc); }, saved: () => { savedDoc = lastDoc; savedRev = lastRev; }, ext: () => (/\.(docm|dotx)$/i.exec(DE.cur.name) || ['.docx'])[0].toLowerCase(),
    find: () => openFind(), print: () => { prepare(); window.print(); }, zoom: (d) => setZoom(d === 0 ? 1 : Math.round(zoom * 10 + d * 10) / 10), focus: () => { if (view) act().focus(); }, link: () => linkBox(),
  };
  let lastDoc = null, lastRev = 0;
  // Files that mix page sizes are laid out again page by page for the printer.
  const prepare = (DE.printReady = () => { endPart(true); pages.run(); if (!pages.mixed) return; pages.printPages($('print-area')); document.body.classList.add('print-book', 'print-mixed'); });
  addEventListener('afterprint', () => { if (document.body.classList.contains('print-mixed')) { document.body.classList.remove('print-book', 'print-mixed'); $('print-area').textContent = ''; } });
  async function show(d) {
    const old = DE.cur, was = DE.Store.items.length;
    void was;
    const keep = { key: DE.Store.key, items: DE.Store.items, byText: DE.Store.byText };
    DE.Store.reset(); DE.cur = d;
    let doc;
    try { doc = DE.Reader.read(d); } catch (e) { DE.cur = old; Object.assign(DE.Store, keep); throw new Error('This file could not be read. ' + (e.message || '')); }
    dropPart();
    if (pages) pages.destroy();
    if (view) view.destroy();
    if (old) old.close();
    let css = $('doc-css');
    if (!css) { css = el('style', { id: 'doc-css' }); document.head.append(css); }
    css.textContent = DE.styleSheet(d);
    d.onStyles = () => { css.textContent = DE.styleSheet(d); fillStyles(); };
    DE.enter('word');
    savedDoc = doc; savedRev = d.partRev || 0; panelName = null; $('side').hidden = true;
    d.track = !!(d.settings && DE.isOn(DE.kid(d.settings.documentElement, 'trackRevisions')));
    $('desk').dataset.see = 'all';
    $('mount').textContent = ''; $('desk').scrollTop = 0;
    view = DE.createView($('mount'), doc, { change: changed, error: fail, note: showNote, open: openPiece, go: goTo });
    DE.view = view; // handy when testing
    pages = DE.pagesNow = new DE.Pages(view, $('sheet'), $('layer'), (n) => { $('pages').textContent = n === 1 ? '1 page' : n + ' pages'; });
    pages.run(); fit();
    fillStyles(); fillFonts(); badge(); notices(d); refresh(); count();
    DE.writing.start(view, { redraw: () => { if (panelName === 'writing') panel('writing', true); } });
    view.focus();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => pages.later(50));
    view.dom.querySelectorAll('img').forEach((i) => { if (!i.complete) i.addEventListener('load', () => pages.later(), { once: true }); });
  }

  function notices(d) {
    const out = [];
    if (pages.S.some((g) => g.cols > 1)) out.push('text columns are shown as one column');
    if (view.dom.querySelector('.imgbox, .kept, .at-object')) out.push('drawings or charts that cannot be shown appear as gray boxes');
    const s = out.join(', and ');
    U.notice(s && `${s[0].toUpperCase() + s.slice(1)}. In the file itself they stay exactly as they were.`);
  }

  // ---- toolbar ----
  const run = (cmd) => { const v = act(); if (!v) return; cmd(v.state, v.dispatch, v); v.focus(); };
  const buttons = [];
  function button(host, icon, title, act, on, txt) {
    const b = el('button', { type: 'button', title });
    if (txt) { b.className = 'txt'; b.textContent = txt; } else { b.innerHTML = svg(icon); b.setAttribute('aria-label', title); }
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => (act.length && !act.cmd ? act(b) : run(act.cmd || act)));
    host.append(b);
    if (on) buttons.push([b, on]);
    return b;
  }
  const cmd = (c) => Object.assign(() => {}, { cmd: c });
  const sep = (h) => h.append(el('span', { className: 'sep' }));
  const bar = $('tools');
  button(bar, 'undo', 'Undo' + key('Z'), cmd(H.undo)); button(bar, 'redo', 'Redo' + key('Y'), cmd(H.redo)); sep(bar);
  const style = el('select', { id: 't-style', title: 'Paragraph style' }), font = el('select', { id: 't-font', title: 'Font' }), size = el('input', { id: 't-size', title: 'Text size', inputMode: 'decimal', autocomplete: 'off' });
  for (const [e, l] of [[style, 'Paragraph style'], [font, 'Font'], [size, 'Text size']]) e.setAttribute('aria-label', l);
  size.setAttribute('list', 'sizes');
  bar.append(style, font, size);
  sep(bar);
  button(bar, 'B', 'Bold' + key('B'), cmd(DE.toggle('bold')), (l) => l.r.bold); button(bar, 'I', 'Italic' + key('I'), cmd(DE.toggle('italic')), (l) => l.r.italic);
  button(bar, 'U', 'Underline' + key('U'), cmd(DE.toggle('ul')), (l) => l.r.ul && l.r.ul !== 'none'); button(bar, 'S', 'Strikethrough', cmd(DE.toggle('strike')), (l) => l.r.strike);
  const sup = button(bar, 'x', 'Superscript', cmd(DE.toggleVert('superscript')), (l) => l.r.vert === 'superscript'), sub = button(bar, 'x', 'Subscript', cmd(DE.toggleVert('subscript')), (l) => l.r.vert === 'subscript');
  sup.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><text x="7" y="16" text-anchor="middle">x</text><text x="14.5" y="9" text-anchor="middle" style="font-size:9px">2</text></svg>';
  sub.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><text x="7" y="13" text-anchor="middle">x</text><text x="14.5" y="18" text-anchor="middle" style="font-size:9px">2</text></svg>';
  const inkB = button(bar, 'color', 'Text color', (b) => colorMenu(b, 'color')), hlB = button(bar, 'marker', 'Highlight', (b) => colorMenu(b, 'hl'));
  button(bar, 'clear', 'Clear formatting', cmd(DE.clearFormat)); sep(bar);
  for (const [k, t, s] of [['left', 'Align left', 'L'], ['center', 'Center', 'E'], ['right', 'Align right', 'R'], ['justify', 'Justify', 'J']]) button(bar, k, t + key(s), cmd(DE.setPara(() => ({ align: k }))), (l) => (l.p.align || 'left') === k);
  button(bar, 'spacing', 'Line spacing', (b) => spacingMenu(b)); sep(bar);
  button(bar, 'bullets', 'Bulleted list', cmd(DE.toggleList('bullet')), (l) => l.list && l.list.lvl.fmt === 'bullet'); button(bar, 'numbers', 'Numbered list', cmd(DE.toggleList('number')), (l) => l.list && l.list.lvl.fmt !== 'bullet');
  button(bar, 'out', 'Move left', cmd(DE.indent(-1))); button(bar, 'in', 'Move right', cmd(DE.indent(1))); sep(bar);
  button(bar, 'link', 'Link' + key('K'), (b) => linkBox(b)); button(bar, 'image', 'Add a picture', (b) => { void b; U.pickPicture((f) => DE.insertImage(act(), f).then(() => act().focus(), fail)); });
  button(bar, 'table', 'Add a table', (b) => tableMenu(b)); button(bar, 'find', 'Find and replace' + key('F'), (b) => { void b; openFind(); }); 
  const wm = $('word-menus');
  button(wm, '', 'Add something to the page', (b) => insertMenu(b), null, 'Insert'); button(wm, '', 'Page size, margins and direction', (b) => pageMenu(b), null, 'Page');
  button(wm, '', 'Comments, notes and tracked changes', (b) => { void b; panel(panelName === 'review' ? null : 'review'); }, null, 'Review'); button(wm, '', 'Spelling, grammar and clearer writing', (b) => { void b; writing(); }, null, 'Writing'); button(wm, '', 'Outline, checks and other ways to save', (b) => moreMenu(b), null, 'More');

  const tb = $('table-tools');
  tb.append(el('b', { textContent: 'Table' }));
  for (const [t, c] of [['Row above', DE.grow(T.addRowBefore)], ['Row below', DE.grow(T.addRowAfter)], ['Column left', DE.grow(T.addColumnBefore, true)], ['Column right', DE.grow(T.addColumnAfter, true)]]) button(tb, '', t, cmd(c), null, t);
  sep(tb);
  for (const [t, c] of [['Delete row', T.deleteRow], ['Delete column', T.deleteColumn], ['Delete table', T.deleteTable]]) button(tb, '', t, cmd(c), null, t);
  sep(tb);
  const mergeB = button(tb, '', 'Merge the selected cells', cmd(T.mergeCells), null, 'Merge cells'), splitB = button(tb, '', 'Split a merged cell', cmd(T.splitCell), null, 'Split cell');
  button(tb, '', 'Cell color', (b) => colorMenu(b, 'cell'), null, 'Cell color');

  const INK = ['000000', '595959', 'A6A6A6', 'C00000', 'E07B00', 'B8960C', '2E7D32', '0C6B4B', '00838F', '1F5FBF', '5E35B1', 'AD1457'];
  const FILL = ['FFFFFF', 'F2F2F2', 'D9D9D9', 'FDE2DF', 'FCE8D0', 'FFF6C2', 'DDF0DD', 'D3EBE1', 'D6F0F3', 'DCE8FA', 'E7DFF6', 'F8DDE8'];
  function colorMenu(b, kind) {
    const pick = (v) => { closeMenu(); run(kind === 'hl' ? DE.setMark('hl', v && { v }) : kind === 'color' ? DE.setMark('color', v && { v }) : DE.cellColor(v || 'none')); };
    const list = kind === 'hl' ? ['yellow', 'green', 'cyan', 'magenta', 'lightGray', 'red', 'blue', 'darkYellow', 'darkGreen', 'darkCyan', 'darkMagenta', 'darkGray'] : kind === 'color' ? INK : FILL;
    const sw = el('div', { className: 'sw' }, ...list.map((c) => { const x = el('button', { type: 'button', title: c, onclick: () => pick(c) }); x.style.background = DE.HIGHLIGHT[c] || '#' + c; return x; }));
    const rest = [el('button', { type: 'button', className: 'wide', textContent: { hl: 'No highlight', color: 'Automatic color', cell: 'No color' }[kind], onclick: () => pick(null) })];
    if (kind !== 'hl') { const i = el('input', { type: 'color', value: '#0c6b4b', onchange: () => pick(i.value.slice(1).toUpperCase()) }); rest.push(el('label', {}, i, 'Other color')); }
    openMenu(b, sw, ...rest);
  }
  function spacingMenu(b) {
    const l = DE.look(act().state), now = l && l.p.line;
    const item = (t, a, on) => el('button', { type: 'button', className: 'wide', textContent: (on ? '✓ ' : '') + t, onclick: () => { closeMenu(); run(DE.setPara(() => a)); } });
    openMenu(b, ...[1, 1.15, 1.5, 2].map((n) => item(n + ' lines', { line: n * 240 + '/auto' }, now === n * 240 + '/auto')), item(l && l.p.after ? 'Remove space after paragraph' : 'Add space after paragraph', { after: l && l.p.after ? 0 : 160 }));
  }
  function tableMenu(b) {
    const cells = [], note = el('p', { textContent: 'Choose a size' }), g = el('div', { className: 'grid' });
    for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) {
      const i = el('i'); cells.push([i, r, c]);
      i.addEventListener('pointerenter', () => { cells.forEach(([x, y, z]) => x.classList.toggle('on', y <= r && z <= c)); note.textContent = `${r} rows, ${c} columns`; });
      i.addEventListener('click', () => { closeMenu(); run(DE.insertTable(r, c)); });
      g.append(i);
    }
    openMenu(b, g, note);
  }
  async function linkBox() {
    const s = act().state, r = DE.linkRange(s.selection.$from), sel = s.selection.empty;
    const fields = [['href', 'Web address', r ? r.href : '']];
    if (sel && !r) fields.push(['text', 'Text to show', '']);
    const a = await ask({ title: r ? 'Change link' : 'Add a link', fields, ok: r ? 'Change link' : 'Add link', extra: r ? 'Remove link' : null });
    if (a === 'extra') return run(DE.unlink);
    if (!a || !a.href) return;
    let u = a.href; if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = (/^[^\s@/]+@[^\s@/]+$/.test(u) ? 'mailto:' : 'https://') + u;
    if (!DE.safeUrl(u)) return toast('Only web and email addresses can be used as links.', true);
    run(DE.setLink(u, a.text));
  }

  style.addEventListener('change', () => { const v = style.value; const id = v.startsWith('+') ? DE.cur.ensureStyle(v.slice(1)) : v; run(DE.setStyle(id)); });
  font.addEventListener('change', () => run(DE.setMark('font', { v: font.value })));
  const applySize = () => { const n = Math.round(parseFloat(size.value.replace(',', '.')) * 2) / 2; if (n >= 1 && n <= 400) run(DE.setMark('size', { v: n })); else refresh(); };
  size.addEventListener('change', applySize);
  size.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); size.blur(); act().focus(); } });
  const nice = (n) => (/^heading \d/.test(n) ? 'H' + n.slice(1) : n);
  function fillStyles() {
    const d = DE.cur, used = new Set();
    view.state.doc.descendants((n) => { if (n.type.name === 'paragraph') { used.add(n.attrs.style || d.defP); return false; } return true; });
    const want = ['Normal', 'Title', 'heading 1', 'heading 2', 'heading 3', 'heading 4'], opts = [];
    for (const w of want) { const s = d.styleByName(w); opts.push([s ? s.id : '+' + w, nice(w)]); }
    for (const s of d.styleMap.values()) if (s.type === 'paragraph' && !want.some((w) => w.toLowerCase() === s.name.toLowerCase()) && (used.has(s.id) || (s.q && !s.hidden))) opts.push([s.id, nice(s.name)]);
    style.replaceChildren(...opts.map(([v, t]) => el('option', { value: v, textContent: t })));
  }
  function fillFonts() {
    const set = new Set(['Arial', 'Calibri', 'Cambria', 'Courier New', 'Georgia', 'Times New Roman', 'Verdana']), d = DE.cur;
    set.add(d.defaults.r.font);
    for (const s of d.styleMap.values()) { const f = d.fontName(DE.kid(DE.kid(s.el, 'rPr'), 'rFonts')); if (f && s.type !== 'table') set.add(f); }
    view.state.doc.descendants((n) => { n.marks.forEach((m) => { if (m.type.name === 'font') set.add(m.attrs.v); }); });
    font.replaceChildren(...[...set].sort((a, b) => a.localeCompare(b)).map((f) => el('option', { value: f, textContent: f })));
  }

  function refresh() {
    if (!view) return;
    const s = act().state, l = DE.look(s);
    for (const [b, on] of buttons) b.setAttribute('aria-pressed', String(!!(l && on(l))));
    if (l) {
      const id = l.para.attrs.style || DE.cur.defP;
      style.value = id || '+Normal'; if (style.selectedIndex < 0) { fillStyles(); style.value = id; }
      const f = l.r.font || ''; if (f && ![...font.options].some((o) => o.value === f)) font.append(el('option', { value: f, textContent: f }));
      font.value = f; if (document.activeElement !== size) size.value = l.r.size || '';
      inkB.querySelector('.ink').style.stroke = l.r.color && l.r.color !== 'auto' ? '#' + l.r.color : '';
      hlB.querySelector('.ink').style.stroke = l.r.hl && l.r.hl !== 'none' ? DE.HIGHLIGHT[l.r.hl] : '#ffe94a';
    }
    const inT = T.isInTable(s); $('table-tools').hidden = !inT;
    if (inT) { mergeB.disabled = !T.mergeCells(s); splitB.disabled = !T.splitCell(s); }
    pictureTools(s);
    const f = DE.findKey.getState(view.state); if (!$('find').hidden && f.q) U.showCount();
  }
  let countTimer, uiFrame;
  const words = (t) => (t.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’.\-]*/gu) || []).length, plural = (n, w) => n.toLocaleString() + ' ' + w + (n === 1 ? '' : 's');
  let total = 0;
  const count = () => { total = words(view.state.doc.textBetween(0, view.state.doc.content.size, ' ', ' ')); picked(); };
  const picked = () => { const s = view.state.selection; $('words').textContent = s.empty || s.to - s.from > 4e5 ? plural(total, 'word') : `${words(view.state.doc.textBetween(s.from, s.to, ' ', ' ')).toLocaleString()} of ${plural(total, 'word')}`; $('words').title = `About ${Math.max(1, Math.round(total / 230))} minutes to read`; };
  function changed(v, tr) {
    if (tr.getMeta(DE.pagesKey)) return;
    if (tr.docChanged) { DE.writing.changed(); pages && pages.later(); clearTimeout(countTimer); countTimer = setTimeout(() => { if (view) { count(); badge(); if (panelName) panel(panelName, true); U.status(); } }, 300); $('state').textContent = 'Not saved yet'; }
    cancelAnimationFrame(uiFrame); uiFrame = requestAnimationFrame(() => { refresh(); if (view) picked(); });
  }
  const select = (from, to = from) => { const d = view.state.doc, $a = d.resolve(Math.min(from, d.content.size)), $b = d.resolve(Math.min(to, d.content.size)); view.dispatch(view.state.tr.setSelection(PM.state.TextSelection.between($a, $b))); showAt(from); };
  const showAt = (pos) => { const e = view.nodeDOM(pos) || view.domAtPos(Math.min(pos, view.state.doc.content.size)).node, x = e && e.nodeType === 1 ? e : e && e.parentElement; if (x && x.scrollIntoView) x.scrollIntoView({ block: 'center' }); };
  function goTo(anchor) { const e = [...view.dom.querySelectorAll('[data-bm]')].find((x) => x.dataset.bm === anchor); if (e) return e.scrollIntoView({ block: 'center' }); view.state.doc.descendants((n, pos) => { if (n.type.name === 'paragraph') { if (n.attrs.bm && DE.Store.all(n.attrs.bm).some((b) => DE.at(b, 'name') === anchor)) showAt(pos); return false; } return true; }); }

  // ---- editing a header, footer, note or text box ----
  function openPart(o) {
    endPart(true);
    const mount = el('div', { className: 'mount' }), sheet = el('div', { className: 'sheet part' }, mount), box = el('section', { id: 'part', ariaLabel: o.title }), head = el('div', { className: 'part-head' }, el('b', { textContent: o.title }), el('span', { className: 'quiet', textContent: o.hint || '' }), el('span', { className: 'push' }));
    if (o.numbers) for (const [t, c] of [['Add page number', 'PAGE'], ['Add number of pages', 'NUMPAGES']]) head.append(el('button', { type: 'button', textContent: t, onmousedown: (e) => e.preventDefault(), onclick: () => run(pageField(c)) }));
    if (o.remove) head.append(el('button', { type: 'button', textContent: o.remove, onclick: () => { dropPart(); o.onRemove(); } }));
    head.append(el('button', { type: 'button', textContent: 'Cancel', onclick: () => { dropPart(); view.focus(); } }), el('button', { type: 'button', className: 'main', textContent: 'Done', onclick: () => { endPart(true); view.focus(); } }));
    sheet.style.width = o.width + 'px'; sheet.style.zoom = zoom; box.append(head, el('div', { className: 'part-body' }, sheet)); $('desk').after(box);
    DE.cur.here = o.p.path === DE.cur.main ? null : o.p.path;
    const v = DE.createView(mount, o.p.doc, { change: () => { cancelAnimationFrame(uiFrame); uiFrame = requestAnimationFrame(refresh); v.dom.querySelectorAll('p').forEach((p) => DE.fitTabs(p, zoom)); }, error: fail, note: () => {}, part: true });
    v.dom.style.padding = '0'; part = { ...o, view: v, box }; v.dom.querySelectorAll('p').forEach((p) => DE.fitTabs(p, zoom));
    v.dispatch(v.state.tr.setSelection(PM.state.Selection.atEnd(v.state.doc))); v.focus(); refresh();
  }
  function dropPart() { if (!part) return; const p = part; part = null; p.view.destroy(); p.box.remove(); DE.cur.here = null; if (view) refresh(); }
  function endPart(keep) { if (!part) return; const p = part, doc = p.view.state.doc; if (keep) { try { p.done(doc); } catch (e) { fail(e); } } dropPart(); pages.run(); U.status(); }
  const pageField = (code) => (state, dispatch) => { const x = DE.cur.xml, m = (n, a, ...c) => DE.mk(x, n, a, ...c), f = m('fldSimple', { instr: ` ${code} ` }, m('r', null, Object.assign(m('t'), { textContent: '1' }))); dispatch(state.tr.replaceSelectionWith(DE.schema.nodes.atom.create({ kind: 'field', lvl: 'p', text: '1', xml: DE.Store.put([f]) }), true)); return true; };
  function editHeader(kind, page) {
    const g = pages.sect(page + 1), name = pages.kindOf(kind, page + 1); let id = g.refs[name];
    if (!id || !DE.cur.hf.has(id)) { const r = DE.addHeader(view.state, name, 0); id = r.id; view.dispatch(r.tr.setMeta('notrack', true)); pages.run(); }
    const h = DE.cur.hf.get(id), type = name.split('-')[1];
    openPart({ title: kind === 'header' ? 'Header' : 'Footer', hint: type === 'first' ? 'Shown on the first page only' : type === 'even' ? 'Shown on even pages' : pages.S.length > 1 ? 'Shown on every page that uses it' : 'Shown on every page', width: g.w - g.left - g.right, numbers: true, p: DE.readPart(DE.cur, h.path, h.xml.documentElement), done(doc) { DE.writePart(DE.cur, this.p, doc); } });
  }
  function editNote(key) {
    const n = DE.cur.noteEl(key); if (!n || !n.el) return; const g = pages.g, e = view.dom.querySelector(`.at-note[data-note="${key}"]`);
    openPart({ title: `${n.kind === 'footnote' ? 'Footnote' : 'Endnote'} ${(e && e.dataset.n) || ''}`, hint: n.kind === 'footnote' ? 'Shown at the bottom of the page' : 'Shown at the end of the text', width: g.w - g.left - g.right, p: DE.readPart(DE.cur, n.path, n.el), done(doc) { DE.writePart(DE.cur, this.p, doc); if (panelName) panel(panelName, true); }, remove: 'Delete note', onRemove() { const tr = view.state.tr, cut = []; view.state.doc.descendants((x, pos) => { if (x.type.name === 'atom' && x.attrs.kind === 'note') { const r = DE.Store.get(x.attrs.xml); if (r && r.localName[0] + DE.at(r, 'id') === key) cut.push(pos); } return true; }); cut.reverse().forEach((p) => tr.delete(p, p + 1)); view.dispatch(tr); view.focus(); } });
  }
  function openPiece(node, pos) {
    if (node.type.name === 'atom') { equation(pos); return true; }
    const boxes = DE.Drawing.textBoxes(DE.Store.get(node.attrs.xml)); if (!boxes.length) return false;
    const at_ = Math.max(0, boxes.findIndex((b) => b.textContent.trim())), p = DE.readBox(DE.cur, node, at_);
    openPart({ title: 'Text box', hint: boxes.length > 1 ? 'The first of several in this drawing' : 'The words inside this shape', width: Math.max(240, node.attrs.w - 19), p, done(doc) { const id = DE.writeBox(DE.cur, this.p, doc), n = id && view.state.doc.nodeAt(pos); if (n && n.type.name === 'image') view.dispatch(view.state.tr.setNodeMarkup(pos, null, { ...n.attrs, xml: id }, n.marks)); } });
    return true;
  }
  $('desk').addEventListener('dblclick', (e) => {
    if (!view || part || !e.target.closest('.sheet')) return; const n = e.target.closest('[data-for]'); if (n && n.closest('.fnote, .enote')) return;
    const p = pages.pageAt(e.clientY), top = pages.topOf(p.i + 1), bottom = pages.bottomOf(p.i + 1); if (p.y < top - 4) editHeader('header', p.i); else if (p.y > p.h - bottom + 4 && p.y < p.h) editHeader('footer', p.i);
  });
  $('desk').addEventListener('click', (e) => { const n = e.target.closest('.fnote[data-for]'); if (n && view) editNote(n.dataset.for); });
  $('desk').addEventListener('mousedown', (e) => { if (part && !e.target.closest('#part')) endPart(true); });

  // ---- menus: insert, page, more ----
  const wide = (t, fn, o = {}) => el('button', { type: 'button', className: 'wide', textContent: t, title: o.title || '', disabled: !!o.off, onclick: () => { closeMenu(); fn(); } }), hr = () => el('hr');
  function insertMenu(b) {
    const v = act(), inPart = !!part;
    openMenu(b, wide('Page break' + key('Enter'), () => run(DE.insert('page_break')), { off: inPart }), wide('Footnote', () => addNote('footnote'), { off: inPart }), wide('Endnote', () => addNote('endnote'), { off: inPart }), wide('Comment', () => compose(), { off: inPart }), hr(),
      wide('Equation', () => equation(null)), wide('Special character', () => symbols(b, v)), wide('Table of contents', () => { DE.insertToc(view, pages); view.focus(); }, { off: inPart }), hr(),
      wide('Header', () => editHeader('header', here()), { off: inPart }), wide('Footer', () => editHeader('footer', here()), { off: inPart }), wide('Page numbers at the bottom', () => numberPages(), { off: inPart }));
  }
  const here = () => pages.pageOfPos(view.state.selection.from) - 1;
  function addNote(kind) { let k = null; const cmd = DE.insertNote(kind); run((s, d) => { k = cmd(s, d); }); if (k) { pages.run(); editNote(k); } }
  function numberPages() { editHeader('footer', here()); const v = part.view, last = v.state.doc.lastChild; if (v.state.doc.textContent.trim() || last.content.size) v.dispatch(v.state.tr.insert(v.state.doc.content.size, DE.schema.nodes.paragraph.create())); v.dispatch(v.state.tr.setSelection(PM.state.Selection.atEnd(v.state.doc))); run(DE.setPara(() => ({ align: 'center' }))); run(pageField('PAGE')); endPart(true); view.focus(); toast('Page numbers added. Double-click one to change it.'); }
  function symbols(b, v) {
    const recent = symbols.recent || (symbols.recent = []), put = (c) => { v.dispatch(v.state.tr.insertText(c)); const i = recent.indexOf(c); if (i >= 0) recent.splice(i, 1); recent.unshift(c); recent.length = Math.min(16, recent.length); };
    const grid = (l) => el('div', { className: 'syms' }, ...l.map((c) => el('button', { type: 'button', textContent: c, onmousedown: (e) => e.preventDefault(), onclick: () => put(c) })));
    openMenu(b, ...(recent.length ? [el('p', { textContent: 'Used lately' }), grid([...recent])] : []), ...DE.SYMBOLS.flatMap(([t, l]) => [el('p', { textContent: t }), grid(l.split(' '))]));
  }
  const SIZES = [['A4', 11906, 16838], ['Letter', 12240, 15840], ['Legal', 12240, 20160], ['A3', 16838, 23811], ['A5', 8391, 11906]], MARGINS = [['Normal', 1440, 1440], ['Narrow', 720, 720], ['Medium', 1440, 1080], ['Wide', 1440, 2880]];
  let allPages = true;
  function pageMenu(b) {
    const list = DE.cur.sectionList(view.state.doc), i = pages.sectOf[here()] || 0, g = list[i], land = g.w > g.h, which = () => (list.length > 1 && !allPages ? i : 'all'), near = (a, c) => Math.abs(a - c) < 60;
    const go = (fn) => { view.dispatch(DE.editSections(view.state, which(), fn).setMeta('notrack', true)); pages.run(); fit(); closeMenu(); view.focus(); }, tick = (on, t) => (on ? '✓ ' : '') + t, item = (t, on, fn, tt) => el('button', { type: 'button', className: 'wide', textContent: tick(on, t), title: tt || '', onclick: () => go(fn) }), head = (t) => el('p', { textContent: t, className: 'hd' });
    const cm = (v) => Math.round((v / 1440) * 25.4) / 10, inp = ['top', 'bottom', 'left', 'right'].map((k) => { const x = el('input', { type: 'number', step: 0.1, min: 0, max: 15, value: cm(g[k]) }); x.dataset.k = k; return el('label', {}, k[0].toUpperCase() + k.slice(1), x); });
    const own = el('form', { className: 'margins' }, ...inp, el('button', { type: 'submit', textContent: 'Use these margins (cm)' })); own.onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries([...own.querySelectorAll('input')].map((x) => [x.dataset.k, Math.max(0, +x.value || 0) * 566.93])); go((s) => DE.pageSetup(s, v)); };
    const scope = list.length > 1 ? [el('label', { className: 'chk' }, el('input', { type: 'checkbox', checked: allPages, onchange: (e) => { allPages = e.target.checked; } }), 'Change the whole document'), hr()] : [];
    openMenu(b, ...scope, head('Paper'), ...SIZES.map(([t, w, h]) => item(t, near(Math.min(g.w, g.h), w) && near(Math.max(g.w, g.h), h), (s) => { const q = DE.cur.readSect(s), l = q.w > q.h; DE.pageSetup(s, l ? { w: h, h: w } : { w, h }); })), hr(), head('Direction'), item('Upright', !land, (s) => { const q = DE.cur.readSect(s); if (q.w > q.h) DE.pageSetup(s, { w: q.h, h: q.w }); }), item('Sideways', land, (s) => { const q = DE.cur.readSect(s); if (q.w < q.h) DE.pageSetup(s, { w: q.h, h: q.w }); }), hr(),
      head('Margins'), ...MARGINS.map(([t, v, h]) => item(t, near(g.top, v) && near(g.left, h) && near(g.right, h), (s) => DE.pageSetup(s, { top: v, bottom: v, left: h, right: h }))), own, hr(), item('Different header on the first page', g.titlePg, (s) => DE.pageSetup(s, { titlePg: !g.titlePg })), wide('Start a new section here', () => newSection(i), { title: 'Lets the pages from here on have their own size, direction and margins' }));
  }
  function newSection(i) {
    const { state } = view, $p = state.selection.$from; if (!$p.depth) return; const at_ = $p.before(1), before = state.doc.resolve(at_).nodeBefore, src = pages.S[i].el, tr = state.tr, s = src.cloneNode(true);
    if (before && before.type.name === 'paragraph' && !(before.attrs.ppr && DE.kid(DE.Store.get(before.attrs.ppr), 'sectPr'))) { const p = before.attrs.ppr ? DE.Store.get(before.attrs.ppr).cloneNode(true) : DE.mk(DE.cur.xml, 'pPr'); const c = DE.kid(p, 'pPrChange'); if (c) c.before(s); else p.append(s); tr.setNodeMarkup(at_ - before.nodeSize, null, { ...before.attrs, ppr: DE.Store.put(p, true) }); } else tr.insert(at_, DE.schema.nodes.paragraph.create({ ppr: DE.Store.put(DE.mk(DE.cur.xml, 'pPr', null, s), true) }));
    view.dispatch(tr.setMeta('notrack', true)); allPages = false; pages.run(); view.focus(); toast('New section started. Use Page to change its size or direction.');
  }
  const toText = async (kind) => { endPart(true); const name = ($('name').value.trim() || 'Untitled').replace(/[\\/:*?"<>|]/g, '-'), t = await DE.exportAs(view.state.doc, kind, name); U.download(new Blob([t], { type: { html: 'text/html', md: 'text/markdown', txt: 'text/plain' }[kind] + ';charset=utf-8' }), `${name}.${kind}`); toast('Saved to your downloads folder'); };
  function moreMenu(b) {
    openMenu(b, wide('Outline', () => panel('outline')), wide('Check the document', () => panel('check')), wide('Compare with an older version', () => compare()), wide(DE.speaking() ? 'Stop reading' : 'Read aloud from here', () => readAloud(), { off: !('speechSynthesis' in window) }), hr(),
      wide('Save as a web page (.html)', () => toText('html').catch(fail)), wide('Save as Markdown (.md)', () => toText('md').catch(fail)), wide('Save as plain text (.txt)', () => toText('txt').catch(fail)));
  }
  function compare() { const i = el('input', { type: 'file', accept: '.docx,.docm,.dotx' }); i.onchange = async () => { const f = i.files[0]; if (!f) return; try { const r = await DE.compareWith(view.state, await f.arrayBuffer(), f.name); if (!r.count) return toast('Both files have the same text.'); view.dispatch(r.tr); panel('review'); toast(`${r.count} paragraph${r.count === 1 ? ' differs' : 's differ'}. The differences are marked as changes.`); } catch (e) { fail(e); } }; i.click(); }

  // ---- reading aloud, with a voice that lives on this computer ----
  let talk = null; DE.speaking = () => !!talk; DE.speak = (list) => { if (talk) { talk = null; speechSynthesis.cancel(); view && view.dom.querySelectorAll('.reading').forEach((e) => e.classList.remove('reading')); } if (!list) return; const me = (talk = {}); const voice = speechSynthesis.getVoices().filter((v) => v.localService).find((v) => v.lang.slice(0, 2) === (navigator.language || 'en').slice(0, 2)) || speechSynthesis.getVoices().find((v) => v.localService); if (!voice) { talk = null; toast('This computer has no built-in voice to read with.', true); return; } const next = () => { if (talk !== me) return; const q = list.shift(); view.dom.querySelectorAll('.reading').forEach((e) => e.classList.remove('reading')); if (!q) { talk = null; return; } const e = view.nodeDOM(q.pos); if (e && e.classList) { e.classList.add('reading'); e.scrollIntoView({ block: 'center' }); } const u = new SpeechSynthesisUtterance(q.t); u.voice = voice; u.lang = voice.lang; u.onend = next; u.onerror = () => { talk = null; }; speechSynthesis.speak(u); }; next(); };
  function readAloud() { if (talk) return DE.speak(null); const from = view.state.selection.from, list = []; view.state.doc.descendants((n, pos) => { if (n.type.name === 'paragraph') { if (pos + n.nodeSize > from && n.textContent.trim()) list.push({ pos, t: n.textContent }); return false; } return true; }); speechSynthesis.getVoices(); setTimeout(() => DE.speak(list), 150); }

  // ---- equations ----
  function equation(pos) {
    const v = act(), old = pos != null ? v.state.doc.nodeAt(pos) : null, src = old && DE.Store.get(old.attrs.xml), tex = src ? DE.mathToTex(src) : ''; if (src && tex == null) return toast('This equation uses parts that cannot be edited here. It is kept as it is.', true);
    const d = el('dialog', { id: 'eq' }), t = el('textarea', { value: tex, rows: 3, spellcheck: false, ariaLabel: 'Equation' }), show = el('div', { className: 'eq-show' }), note = el('p', { className: 'quiet' }), own = el('input', { type: 'checkbox', checked: src ? src.localName === 'oMathPara' : !v.state.selection.$from.parent.content.size }); let made = null;
    const draw = () => { made = DE.texToMath(t.value, own.checked); show.replaceChildren(made.empty ? el('span', { className: 'quiet', textContent: 'Your equation appears here' }) : DE.math(made.el)); note.textContent = (!/\\[a-zA-Z]*$|\{[^}]*$|\\left(?!.*\\right)/.test(t.value) && made.problems[0]) || 'Type it, or use the buttons. For example: E = mc^2'; };
    const keys = el('div', { className: 'eq-keys' }, ...DE.MATH_KEYS.map(([k, s]) => el('button', { type: 'button', textContent: k, title: s.trim(), onclick: () => { const a = t.selectionStart, picked2 = t.value.slice(a, t.selectionEnd), ins = picked2 && /\{[a-zx]\}/.test(s) ? s.replace(/\{[a-zx]\}/, `{${picked2}}`) : s; t.setRangeText(ins, a, t.selectionEnd, 'end'); const m = /\{([a-z]|words)\}|\bx\b/.exec(ins); if (m && !picked2) { const o = a + m.index + (m[0][0] === '{' ? 1 : 0); t.setSelectionRange(o, o + m[0].replace(/[{}]/g, '').length); } t.focus(); draw(); } })));
    const close = () => { d.close(); d.remove(); v.focus(); }, use = () => { if (!made || made.empty) return close(); const node = DE.mathNode(made.el), tr = v.state.tr; if (old) tr.setNodeMarkup(pos, null, node.attrs, old.marks); else { const $f = v.state.selection.$from; if (own.checked && $f.parent.content.size && $f.parent.type.name === 'paragraph') { const at_ = $f.after(); tr.insert(at_, DE.schema.nodes.paragraph.create({ align: 'center' }, node)); tr.setSelection(PM.state.TextSelection.create(tr.doc, at_ + 2)); } else tr.replaceSelectionWith(node, false); } v.dispatch(tr.scrollIntoView()); close(); };
    d.append(el('h2', { textContent: old ? 'Change equation' : 'Equation' }), show, t, note, keys, el('label', { className: 'chk' }, own, 'Give it a line of its own'), el('div', { className: 'acts' }, el('button', { type: 'button', textContent: 'Cancel', onclick: close }), el('button', { type: 'button', className: 'main', textContent: old ? 'Change equation' : 'Add equation', onclick: use })));
    t.oninput = own.onchange = draw; t.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); use(); } }; d.oncancel = (e) => { e.preventDefault(); close(); }; document.body.append(d); d.showModal(); t.focus(); draw();
  }

  // ---- the bar for a chosen picture, chart, text box or equation ----
  const pt = el('div', { id: 'pic-tools', className: 'row tools', hidden: true }); pt.setAttribute('role', 'toolbar'); pt.setAttribute('aria-label', 'Picture'); $('table-tools').after(pt); let ptSig = '';
  function pictureTools(s) {
    const sel = s.selection, n = sel.node, math = n && n.type.name === 'atom' && n.attrs.kind === 'math', toc = !n && !part && DE.findToc(s.doc), inToc = toc && sel.from > toc.from && sel.to < toc.to; pt.hidden = !(n && (n.type.name === 'image' || math)) && !inToc; if (pt.hidden) { ptSig = ''; return; }
    const pos = sel.from, sig = pos + '|' + (n ? n.attrs.xml + n.attrs.w : 'toc'); if (sig === ptSig) return; ptSig = sig; pt.textContent = ''; const v = act(), B = (t, fn, on, tip) => { const b = button(pt, '', tip || t, (q) => { void q; fn(); }, null, t); if (on != null) b.setAttribute('aria-pressed', String(on)); return b; };
    if (inToc) { pt.append(el('b', { textContent: 'Contents' })); B('Update', () => { DE.updateToc(view, pages); view.focus(); toast('Contents updated'); }, null, 'Read the headings and page numbers again'); return; }
    if (math) { pt.append(el('b', { textContent: 'Equation' })); B('Change', () => equation(pos)); return; }
    const a = n.attrs, src = DE.Store.get(a.xml), dr = DE.Drawing.drawingOf(src), chart = DE.Drawing.chartOf(a.xml, a.part), boxes = DE.Drawing.textBoxes(src).length, pic = !!a.src; pt.append(el('b', { textContent: chart ? 'Chart' : pic ? 'Picture' : boxes ? 'Text box' : 'Drawing' }));
    if (boxes) B('Edit text', () => openPiece(n, pos)); if (dr) B(a.alt ? 'Description ✓' : 'Description', async () => { const r = await ask({ title: 'Describe this picture', text: 'Read out by screen readers, for people who cannot see it.', fields: [['alt', 'Description', a.alt]], ok: 'Save description' }); if (r && r !== 'extra') DE.pictureAlt(v, pos, r.alt); });
    if (dr && !a.spot) { sep(pt); for (const [t, k] of [['In the line', null], ['Left, text around', 'left'], ['Right, text around', 'right']]) B(t, () => DE.pictureSide(v, pos, k), (a.float || null) === k); }
    if (pic && dr) { sep(pt); B('Replace', () => U.pickPicture((f) => DE.pictureSwap(v, pos, f).catch(fail))); } if (pic) B('Save picture', () => { const i = document.createElement('a'); i.href = a.src; i.download = (a.alt || 'Picture').slice(0, 40).replace(/[\\/:*?"<>|]/g, '-'); i.click(); });
    if (chart) { sep(pt); B('Save as SVG', () => { const s2 = DE.pieceSvg(a); if (s2) U.download(new Blob([s2], { type: 'image/svg+xml' }), 'Chart.svg'); }); B('Save as PNG', async () => { const s2 = DE.pieceSvg(a); if (s2) U.download(await DE.svgToPng(s2, 4), 'Chart.png'); }); }
  }

  // ---- the side panel: review, outline, checks ----
  let panelName = null; const side = $('side'), ago = (w) => { const t = Date.parse(w); return isNaN(t) ? '' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); };
  function badge() { const c = DE.cur.commentList().filter((q) => DE.commentRange(view.state.doc, q.id)).length, ch = DE.changeList(view.state.doc).length, b = $('b-side'); b.hidden = !(c + ch); b.textContent = [ch && plural(ch, 'change'), c && plural(c, 'comment')].filter(Boolean).join(', ') + (DE.cur.track ? ', recording' : ''); if (!(c + ch) && DE.cur.track) { b.hidden = false; b.textContent = 'Recording changes'; } }
  const writing = () => { if (panelName === 'writing') return panel(null); if (!DE.writing.on) DE.writing.turn(true); panel('writing'); };
  $('b-write').onclick = writing;
  $('b-side').onclick = () => panel(panelName === 'review' ? null : 'review');
  function panel(name, keep) {
    const at_ = keep ? side.scrollTop : 0; if (keep && side.contains(document.activeElement) && /TEXTAREA/.test(document.activeElement.tagName)) return;
    panelName = name; side.hidden = !name; $('b-side').setAttribute('aria-expanded', String(name === 'review')); side.className = 'wide'; if (!name) { side.textContent = ''; pages && pages.later(60); return; }
    side.replaceChildren(el('div', { className: 'side-head' }, el('h2', { textContent: { review: 'Review', writing: 'Writing', outline: 'Outline', check: 'Document check' }[name] }), el('button', { type: 'button', textContent: 'Close', onclick: () => { panel(null); view.focus(); } })), ...({ review: reviewPanel, writing: () => DE.writing.panel((f) => select(f.from, f.to)), outline: outlinePanel, check: checkPanel }[name]())); side.scrollTop = at_;
  }
  const grp = (title, ...c) => el('div', { className: 'grp' }, ...(title ? [el('h3', { textContent: title })] : []), ...c.filter(Boolean)), btn = (t, fn, o = {}) => el('button', { type: 'button', textContent: t, onclick: fn, ...o });
  async function askName() { if (DE.who.get()) return true; const r = await ask({ title: 'What name should others see?', text: 'It is shown next to your comments and changes, and kept only in this browser.', fields: [['n', 'Your name', '']], ok: 'Use this name' }); if (!r || !r.n) return false; DE.who.set(r.n); return true; }
  async function tracking(on) { if (on && !(await askName())) return panel('review', true); DE.cur.setTracking(on); badge(); panel('review', true); toast(on ? 'Your changes are now recorded' : 'Recording stopped'); view.focus(); }
  function decide(ok, c) { const all = !c; view.dispatch(c ? (c.kind === 'fmt' ? DE.settleChanges(view.state, ok, c.from, c.to, true) : DE.settleChanges(view.state, ok, c.from, c.to, false)) : DE.settleChanges(view.state, ok)); if (all) toast(ok ? 'All changes accepted' : 'All changes rejected'); panel('review', true); }
  function reviewPanel() {
    const list = DE.changeList(view.state.doc), out = [], see = $('desk').dataset.see, mode = el('select', { ariaLabel: 'What to show', onchange: () => { $('desk').dataset.see = mode.value; pages.later(30); } }, ...[['all', 'Show all changes'], ['final', 'Show how it will look'], ['before', 'Show how it was']].map(([v, t]) => el('option', { value: v, textContent: t, selected: v === see })));
    out.push(grp('Changes', el('label', { className: 'chk' }, el('input', { type: 'checkbox', checked: !!DE.cur.track, onchange: (e) => tracking(e.target.checked) }), 'Record my changes' + (DE.who.get() ? ` as ${DE.who.get()}` : '')), DE.who.get() ? btn('Change name', async () => { const r = await ask({ title: 'What name should others see?', fields: [['n', 'Your name', DE.who.get()]], ok: 'Use this name' }); if (r && r.n) { DE.who.set(r.n); panel('review', true); } }) : null, list.length ? mode : null, list.length ? btn('Accept all', () => decide(true)) : null, list.length ? btn('Reject all', () => decide(false)) : null,
      ...list.slice(0, 300).map((c) => { const t = c.text.replace(/\n/g, ' ¶ ').trim(), e = el('div', { className: 'card ' + c.kind }, el('button', { className: 'item', onclick: () => { select(c.from, Math.min(c.to, view.state.doc.content.size)); } }, el('b', { textContent: { ins: 'Added', del: 'Deleted', fmt: 'New look' }[c.kind] + (/^Compared with /.test(c.who) ? `, ${c.who[0].toLowerCase() + c.who.slice(1)}` : ` by ${c.who || 'someone'}`) }), el('span', { textContent: (t.length > 160 ? t.slice(0, 160) + '…' : t) || (c.kind === 'fmt' ? '' : 'Paragraph break') })), el('div', { className: 'card-acts' }, btn('Accept', () => decide(true, c)), btn('Reject', () => decide(false, c)))); return e; }), list.length > 300 ? el('p', { textContent: `And ${list.length - 300} more.` }) : null, list.length ? null : el('p', { className: 'quiet', textContent: 'No changes are waiting.' }), btn('Compare with an older version', compare)));
    const coms = DE.cur.commentList().map((c) => ({ ...c, at: DE.commentRange(view.state.doc, c.id) })).filter((c) => c.at).sort((a, b) => a.at.from - b.at.from);
    out.push(grp('Comments', btn('Comment on the selected text', () => compose()), ...coms.map(card), coms.length ? null : el('p', { className: 'quiet', textContent: 'No comments yet.' })));
    const notes = [...view.dom.querySelectorAll('.at-note[data-note]')]; if (notes.length) { const n = DE.cur.notes(); out.push(grp('Notes', ...notes.map((e) => { const k = e.dataset.note, q = n[k[0] === 'f' ? 'footnotes' : 'endnotes'].find((x) => x.id === k.slice(1)), i = el('button', { className: 'item', onclick: () => { mark(i); e.scrollIntoView({ block: 'center' }); }, ondblclick: () => editNote(k) }, `${e.dataset.n || ''}. ${q ? q.text : ''}`); i.dataset.key = 'n' + k; i.title = 'Double-click to edit'; return i; }))); }
    return out;
  }
  function writeBox(text, ok, done, cancel) { const t = el('textarea', { rows: 3, value: text, ariaLabel: 'Comment' }), b = el('div', { className: 'write' }, t, btn('Cancel', cancel), btn(ok, () => { const v = t.value.trim(); if (v) done(v); else cancel(); }, { className: 'main' })); t.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); b.lastChild.click(); } if (e.key === 'Escape') cancel(); }; setTimeout(() => t.focus(), 0); return b; }
  function card(c) {
    const again = () => { document.activeElement && document.activeElement.blur(); panel('review', true); badge(); pages.later(30); }, one = (q, top) => { const e = el('div', { className: top ? 'said' : 'said reply' }, el('b', { textContent: q.who }), el('i', { textContent: ago(q.when) }), el('p', { textContent: q.text })); return e; };
    const e = el('div', { className: 'card com' + (c.done ? ' done' : '') }, one(c, true), ...c.replies.map((r) => one(r))), acts = el('div', { className: 'card-acts' }); e.dataset.key = 'c' + c.id; e.firstChild.onclick = () => { mark(e); showAt(c.at.from); };
    const ids = [c.id, ...c.replies.map((r) => r.id)], write = (text, ok, done) => { acts.replaceWith(writeBox(text, ok, (v) => { done(v); again(); }, again)); };
    acts.append(btn('Reply', async () => { if (await askName()) write('', 'Reply', (v) => { const id = DE.cur.addComment(v, c.id), r = DE.commentRange(view.state.doc, c.id); if (r) { const tr = DE.markComment(view.state, id, r.from, r.flag ?? r.to); view.dispatch(tr); } }); }), btn(c.done ? 'Reopen' : 'Resolve', () => { DE.cur.resolveComment(c.id, !c.done); again(); U.status(); }), btn('Edit', () => write(c.text, 'Save', (v) => { DE.cur.editComment(c.id, v); U.status(); })), btn('Delete', () => { ids.forEach((i) => DE.cur.remember('comment', i)); view.dispatch(DE.unmarkComment(view.state, ids)); again(); }));
    e.append(acts); return e;
  }
  async function compose() {
    if (part) return; if (!(await askName())) return; const s = view.state.selection; let { from, to } = s; const $f = s.$from;
    if (from === to && $f.parent.type.name === 'paragraph') { const t = $f.parent.textBetween(0, $f.parent.content.size, null, () => '\ufffc'), o = $f.parentOffset, a = /[\p{L}\p{N}\p{M}'’-]*$/u.exec(t.slice(0, o))[0].length, b = /^[\p{L}\p{N}\p{M}'’-]*/u.exec(t.slice(o))[0].length; from -= a; to += b; }
    panel('review'); const g = [...side.querySelectorAll('.grp')].find((x) => x.querySelector('h3').textContent === 'Comments'), said = view.state.doc.textBetween(from, to, ' ', ' ').slice(0, 90), end = () => { document.activeElement && document.activeElement.blur(); panel('review'); badge(); }, box = writeBox('', 'Add comment', (v) => { const id = DE.cur.addComment(v); view.dispatch(DE.markComment(view.state, id, from, to)); end(); pages.later(30); view.focus(); }, () => { end(); view.focus(); });
    g.querySelector('h3').after(el('p', { className: 'quiet', textContent: said ? `On "${said}"` : 'On this place in the text' }), box); box.scrollIntoView({ block: 'nearest' });
  }
  const mark = (e) => { side.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); e.classList.add('on'); };
  function showNote(id) { if (id[0] === 'n') return editNote(id.slice(1)); if (panelName !== 'review') panel('review'); const list = DE.cur.commentList(), top = list.find((c) => 'c' + c.id === id || c.replies.some((r) => 'c' + r.id === id)), e = top && [...side.querySelectorAll('[data-key]')].find((x) => x.dataset.key === 'c' + top.id); if (e) { mark(e); e.scrollIntoView({ block: 'nearest' }); } }
  function outlinePanel() {
    const list = DE.headings(view.state.doc), low = Math.min(9, ...list.map((h) => h.level)); if (!list.length) return [grp('', el('p', { textContent: 'No headings yet. Choose a line and give it a heading style, and it shows up here.' }))];
    return [grp('', ...list.map((h) => { const i = el('button', { className: 'item', onclick: () => { mark(i); select(h.pos + 1); showAt(h.pos); } }, el('span', { textContent: (h.label ? h.label + ' ' : '') + h.text }), el('i', { textContent: pages.noOf(pages.pageOfPos(h.pos)) })); i.classList.add('ol'); i.style.paddingLeft = 8 + (h.level - low) * 14 + 'px'; if (h.level === low) i.style.fontWeight = 600; return i; }))];
  }
  function checkPanel() {
    const found = DE.checkDocument(view), by = new Map(); found.forEach((f) => { if (!by.has(f.group)) by.set(f.group, []); by.get(f.group).push(f); }); if (!found.length) return [grp('', el('p', { className: 'say', textContent: 'Nothing to report.' }), el('p', { textContent: 'Headings, spacing, repeated words, picture descriptions, references and light text all look fine.' }))];
    const again = () => setTimeout(() => panelName === 'check' && panel('check', true), 350), show = (f) => { if (f.label === 'review') return panel('review'); if (f.label === 'toc') { DE.updateToc(view, pages); return again(); } if (f.label === 'alt') { view.dispatch(view.state.tr.setSelection(PM.state.NodeSelection.create(view.state.doc, f.from))); showAt(f.from); return; } select(f.from, f.to); };
    return [...by].map(([t, l]) => grp(`${t} (${l.length})`, ...l.slice(0, 40).map((f) => el('div', { className: 'card' }, el('button', { className: 'item', textContent: f.text, onclick: () => show(f) }), f.fix ? el('div', { className: 'card-acts' }, btn('Fix', () => { f.fix(); again(); })) : f.label === 'toc' ? el('div', { className: 'card-acts' }, btn('Update', () => show(f))) : '')), l.length > 40 ? el('p', { textContent: `And ${l.length - 40} more.` }) : null, l.filter((f) => f.fix).length > 1 ? btn('Fix all of these', () => { [...l].filter((f) => f.fix).sort((a, b) => b.from - a.from).forEach((f) => f.fix()); again(); }) : null));
  }

  // ---- find ----
  function openFind() {
    const { from, to, empty } = view.state.selection, t = empty ? '' : view.state.doc.textBetween(from, to, ' ');
    U.find({ find: (q, cs) => DE.find.set(view, q, cs), step: (d) => DE.find.step(view, d), replace: (q, r, all) => DE.find.replace(view, r, all), close: () => { if (view) { DE.find.clear(view); view.focus(); } }, count: () => { const f = DE.findKey.getState(view.state); return f.hits.length ? `${f.at + 1} of ${f.hits.length}` : 'Not found'; } }, t.length < 60 ? t : '');
  }

  // ---- zoom, print, keys ----
  function setZoom(z) { zoom = Math.max(0.3, Math.min(3, z)); $('sheet').style.zoom = zoom; $('z-now').textContent = Math.round(zoom * 100) + '%'; if (pages) pages.later(80); }
  function fit() { const w = pages ? pages.g.w : DE.px(DE.cur.page.w), room = $('desk').clientWidth - (innerWidth < 760 ? 20 : 44); setZoom(room < w ? Math.floor((room / w) * 100) / 100 : 1); }
})();
