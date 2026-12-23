// Buttons, menus, opening and saving.
(function () {
  const DE = window.DE, $ = (id) => document.getElementById(id), C = PM.commands, T = PM.tables, H = PM.history;
  let view = null, pages = null, handle = null, savedDoc = null, zoom = 1, busy = false;

  // ---- messages ----
  let toastTimer;
  const toast = (text, bad) => { const t = $('toast'); t.textContent = text; t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ''), bad ? 7000 : 2600); };
  const fail = (e) => { console.error(e); toast(e && e.message ? e.message : 'Something went wrong.', true); };
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  function ask({ title, text, fields = [], ok, cancel = 'Cancel', extra }) {
    return new Promise((done) => {
      const d = $('ask'), f = el('form', { method: 'dialog' }), inputs = {};
      f.append(el('h2', { textContent: title }));
      if (text) f.append(el('p', { textContent: text }));
      for (const [k, label, value] of fields) { inputs[k] = el('input', { value: value || '', autocomplete: 'off' }); f.append(el('label', { textContent: label }, inputs[k])); }
      const acts = el('div', { className: 'acts' }), finish = (v) => { d.close(); done(v); if (view) view.focus(); };
      if (extra) acts.append(el('button', { type: 'button', textContent: extra, onclick: () => finish('extra') }));
      acts.append(el('button', { type: 'button', textContent: cancel, onclick: () => finish(null) }), el('button', { type: 'submit', className: 'main', textContent: ok }));
      f.append(acts);
      f.onsubmit = (e) => { e.preventDefault(); finish(Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]))); };
      d.oncancel = (e) => { e.preventDefault(); finish(null); };
      d.replaceChildren(f); d.showModal();
      const first = Object.values(inputs)[0]; if (first) first.select();
    });
  }

  // ---- opening ----
  const dirty = () => !!view && (view.state.doc !== savedDoc && !view.state.doc.eq(savedDoc));
  const okToLeave = async () => !dirty() || (await ask({ title: 'Leave without saving?', text: 'Your changes to this file have not been saved.', ok: 'Leave without saving', cancel: 'Go back' })) !== null;

  async function openFile(file, h) {
    if (busy) return;
    if (!(await okToLeave())) return;
    busy = true; document.body.style.cursor = 'wait';
    try { await show(await DE.DocFile.open(await file.arrayBuffer(), file.name), h || null); } catch (e) {
      console.error(e);
      if (view) toast(e.message, true); else $('w-error').textContent = e.message || 'This file could not be opened.';
    } finally { busy = false; document.body.style.cursor = ''; }
  }
  async function pickFile() {
    if (window.showOpenFilePicker) {
      try {
        const [h] = await showOpenFilePicker({ types: [{ description: 'Word documents', accept: { 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx', '.docm', '.dotx'] } }] });
        return openFile(await h.getFile(), h);
      } catch (e) { if (e.name === 'AbortError') return; }
    }
    $('pick').value = ''; $('pick').click();
  }
  async function newFile() {
    if (!(await okToLeave())) return;
    try { await show(await DE.DocFile.open(await (await DE.blank()).arrayBuffer(), 'Untitled.docx'), null); } catch (e) { fail(e); }
  }

  async function show(d, h) {
    const old = DE.cur, was = DE.Store.items.length;
    void was;
    const keep = { key: DE.Store.key, items: DE.Store.items, byText: DE.Store.byText };
    DE.Store.reset(); DE.cur = d;
    let doc;
    try { doc = DE.Reader.read(d); } catch (e) { DE.cur = old; Object.assign(DE.Store, keep); throw new Error('This file could not be read. ' + (e.message || '')); }
    if (pages) pages.destroy();
    if (view) view.destroy();
    if (old) old.close();
    let css = $('doc-css');
    if (!css) { css = el('style', { id: 'doc-css' }); document.head.append(css); }
    css.textContent = DE.styleSheet(d);
    d.onStyles = () => { css.textContent = DE.styleSheet(d); fillStyles(); };
    handle = h; document.body.classList.remove('start');
    $('welcome').hidden = true; $('top').hidden = $('foot').hidden = $('desk').hidden = false;
    $('name').value = d.name.replace(/\.(docx|docm|dotx)$/i, '');
    savedDoc = doc;
    $('mount').textContent = ''; $('desk').scrollTop = 0;
    fit();
    view = DE.createView($('mount'), doc, { change: changed, error: fail, note: showNote });
    DE.view = view; // handy when testing
    pages = DE.pagesNow = new DE.Pages(view, $('sheet'), $('layer'), (n) => { $('pages').textContent = n === 1 ? '1 page' : n + ' pages'; });
    pages.run();
    fillStyles(); fillFonts(); sidePanel(); notices(d); refresh(); count();
    closeFind();
    view.focus();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => pages.later(50));
    view.dom.querySelectorAll('img').forEach((i) => { if (!i.complete) i.addEventListener('load', () => pages.later(), { once: true }); });
  }

  function notices(d) {
    const out = [];
    if (d.columns > 1) out.push('text columns are shown as one column');
    if (d.sections > 1 && new Set([...d.body.getElementsByTagNameNS(DE.NS.W, 'pgSz')].map((s) => DE.at(s, 'w') + 'x' + DE.at(s, 'h'))).size > 1) out.push('all pages are shown at the same size');
    if (view.dom.querySelector('.imgbox, .kept, .at-object')) out.push('drawings or charts that cannot be shown appear as gray boxes');
    const n = $('notice');
    n.hidden = !out.length;
    if (out.length) { const s = out.join(', and '); n.firstElementChild.textContent = `${s[0].toUpperCase() + s.slice(1)}. In the file itself they stay exactly as they were.`; }
  }

  // ---- saving ----
  const fileName = () => ($('name').value.trim().replace(/[\\/:*?"<>|]/g, '-') || 'Untitled') + (/\.(docm|dotx)$/i.exec(DE.cur.name) || ['.docx'])[0].toLowerCase();
  async function save() {
    if (!view || busy) return;
    busy = true;
    try {
      const doc = view.state.doc, name = fileName();
      const renamed = handle && handle.name !== name;
      let target = renamed ? null : handle;
      if (!target && window.showSaveFilePicker) {
        try { target = await showSaveFilePicker({ suggestedName: name, types: [{ description: 'Word document', accept: { 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [name.slice(name.lastIndexOf('.'))] } }] }); } catch (e) { if (e.name === 'AbortError') return; target = null; }
      }
      const blob = await DE.save(DE.cur, doc);
      if (target) {
        const w = await target.createWritable();
        await w.write(blob); await w.close();
        handle = target; $('name').value = target.name.replace(/\.(docx|docm|dotx)$/i, ''); toast('Saved');
      } else {
        const a = el('a', { href: URL.createObjectURL(blob), download: name });
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        toast('Saved to your downloads folder');
      }
      savedDoc = doc; status();
    } catch (e) {
      fail(e.name === 'NotAllowedError' ? new Error('The browser was not given permission to save. Press Save again and choose Allow.') : e);
    } finally { busy = false; }
  }
  const status = () => { $('state').textContent = dirty() ? 'Not saved yet' : ''; };

  // ---- toolbar ----
  const I = {
    undo: '<path d="M4 9h8a4 4 0 0 1 0 8H8M4 9l4-4M4 9l4 4"/>', redo: '<path d="M16 9H8a4 4 0 0 0 0 8h4M16 9l-4-4M16 9l-4 4"/>',
    left: '<path d="M3 5h14M3 10h8M3 15h11"/>', center: '<path d="M3 5h14M6 10h8M4.5 15h11"/>', right: '<path d="M3 5h14M9 10h8M6 15h11"/>', justify: '<path d="M3 5h14M3 10h14M3 15h14"/>',
    bullets: '<path d="M8 5h9M8 10h9M8 15h9"/><circle cx="4" cy="5" r="1"/><circle cx="4" cy="10" r="1"/><circle cx="4" cy="15" r="1"/>',
    numbers: '<path d="M9 5h8M9 10h8M9 15h8M3.4 4.2 4.6 3.4v3.4M3.2 12.2c0-1.4 2-1.4 2 0 0 .9-2 1.5-2 2.6h2.2"/>',
    out: '<path d="M3 4h14M10 8.5h7M10 12h7M3 16h14M6.5 7.8 3.6 10.2l2.9 2.4"/>', in: '<path d="M3 4h14M10 8.5h7M10 12h7M3 16h14M3.6 7.8l2.9 2.4-2.9 2.4"/>',
    spacing: '<path d="M9 5h8M9 10h8M9 15h8M4.5 4v12M2.7 6l1.8-2 1.8 2M2.7 14l1.8 2 1.8-2"/>',
    link: '<path d="M8.5 11.5a3 3 0 0 0 4.3 0l2.6-2.6a3 3 0 0 0-4.3-4.3l-1 1M11.5 8.5a3 3 0 0 0-4.3 0l-2.6 2.6a3 3 0 0 0 4.3 4.3l1-1"/>',
    image: '<rect x="3" y="4" width="14" height="12" rx="1.5"/><circle cx="7.3" cy="8" r="1.2"/><path d="m3.5 14.5 4-3.6 2.6 2.2 3-3.2 3.7 3.6"/>',
    table: '<rect x="3" y="4" width="14" height="12" rx="1"/><path d="M3 8h14M3 12h14M8 4v12M12.5 4v12"/>',
    clear: '<path d="M5 5h9M9.5 5 8 13M4 16l12-1.5M13 9l4 4M17 9l-4 4"/>', find: '<circle cx="9" cy="9" r="5"/><path d="m13 13 4 4"/>',
    color: '<path d="M6 13 10 4l4 9M7.3 10h5.4"/><path class="ink" d="M4 17h12" stroke-width="3"/>', marker: '<path d="m7 11 6-7 3 2.6-6 7H7z"/><path class="ink" d="M4 17h12" stroke-width="3"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 20 20" aria-hidden="true">${I[k] || `<text x="10" y="15" text-anchor="middle" style="${{ B: '', I: 'font-style:italic;font-weight:500;font-family:Georgia,serif', U: 'text-decoration:underline;font-weight:500', S: 'text-decoration:line-through;font-weight:500' }[k] || ''}">${k}</text>`}</svg>`;
  const run = (cmd) => { if (!view) return; cmd(view.state, view.dispatch, view); view.focus(); };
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
  const mac = /Mac|iPhone|iPad/.test(navigator.platform), key = (k) => ` (${mac ? '⌘' : 'Ctrl+'}${k})`;
  const bar = $('tools');
  button(bar, 'undo', 'Undo' + key('Z'), cmd(H.undo)); button(bar, 'redo', 'Redo' + key('Y'), cmd(H.redo)); sep(bar);
  const style = el('select', { id: 't-style', title: 'Paragraph style' }), font = el('select', { id: 't-font', title: 'Font' }), size = el('input', { id: 't-size', title: 'Text size', inputMode: 'decimal', autocomplete: 'off' });
  for (const [e, l] of [[style, 'Paragraph style'], [font, 'Font'], [size, 'Text size']]) e.setAttribute('aria-label', l);
  size.setAttribute('list', 'sizes');
  bar.append(style, font, size, el('datalist', { id: 'sizes' }, ...[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72].map((n) => el('option', { value: n }))));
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
  button(bar, 'link', 'Link' + key('K'), (b) => linkBox(b)); button(bar, 'image', 'Add a picture', (b) => { void b; $('pick-img').value = ''; $('pick-img').click(); });
  button(bar, 'table', 'Add a table', (b) => tableMenu(b)); button(bar, 'find', 'Find and replace' + key('F'), (b) => { void b; openFind(); });

  const tb = $('table-tools');
  tb.append(el('b', { textContent: 'Table' }));
  for (const [t, c] of [['Row above', DE.grow(T.addRowBefore)], ['Row below', DE.grow(T.addRowAfter)], ['Column left', DE.grow(T.addColumnBefore, true)], ['Column right', DE.grow(T.addColumnAfter, true)]]) button(tb, '', t, cmd(c), null, t);
  sep(tb);
  for (const [t, c] of [['Delete row', T.deleteRow], ['Delete column', T.deleteColumn], ['Delete table', T.deleteTable]]) button(tb, '', t, cmd(c), null, t);
  sep(tb);
  const mergeB = button(tb, '', 'Merge the selected cells', cmd(T.mergeCells), null, 'Merge cells'), splitB = button(tb, '', 'Split a merged cell', cmd(T.splitCell), null, 'Split cell');
  button(tb, '', 'Cell color', (b) => colorMenu(b, 'cell'), null, 'Cell color');

  // Menus
  let menu = null;
  const closeMenu = () => { if (menu) { menu.remove(); menu = null; } };
  function openMenu(b, ...content) {
    const again = menu && menu.owner === b; closeMenu(); if (again) return;
    menu = el('div', { className: 'menu' }, ...content); menu.owner = b; document.body.append(menu);
    const r = b.getBoundingClientRect(); menu.style.top = r.bottom + 4 + 'px'; menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px';
  }
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target) && !menu.owner.contains(e.target)) closeMenu(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu) { closeMenu(); view.focus(); } });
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
    const l = DE.look(view.state), now = l && l.p.line;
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
    const s = view.state, r = DE.linkRange(s.selection.$from), sel = s.selection.empty;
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
  size.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); size.blur(); view.focus(); } });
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
    const s = view.state, l = DE.look(s);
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
    const f = DE.findKey.getState(s); if (!$('find').hidden) $('f-count').textContent = f.q ? (f.hits.length ? `${f.at + 1} of ${f.hits.length}` : 'Not found') : '';
  }
  let countTimer, uiFrame;
  const count = () => { const t = view.state.doc.textBetween(0, view.state.doc.content.size, ' ', ' '), n = (t.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’.\-]*/gu) || []).length; $('words').textContent = n.toLocaleString() + (n === 1 ? ' word' : ' words'); };
  function changed(v, tr) {
    if (tr.getMeta(DE.pagesKey)) return;
    if (tr.docChanged) { pages && pages.later(); clearTimeout(countTimer); countTimer = setTimeout(() => { if (view) { count(); status(); } }, 300); $('state').textContent = 'Not saved yet'; }
    cancelAnimationFrame(uiFrame); uiFrame = requestAnimationFrame(refresh);
  }

  // ---- comments and notes ----
  function sidePanel() {
    const n = DE.cur.notes(), s = $('side'), b = $('b-side'); s.textContent = ''; s.hidden = true; b.setAttribute('aria-expanded', 'false');
    const total = n.comments.length + n.footnotes.length + n.endnotes.length;
    b.hidden = !total;
    b.textContent = [n.comments.length && `${n.comments.length} comment${n.comments.length > 1 ? 's' : ''}`, n.footnotes.length + n.endnotes.length && `${n.footnotes.length + n.endnotes.length} note${n.footnotes.length + n.endnotes.length > 1 ? 's' : ''}`].filter(Boolean).join(', ');
    const jump = (sel) => { const e = view.dom.querySelector(sel); if (e) e.scrollIntoView({ block: 'center' }); };
    const part = (title, list, fn) => { if (list.length) s.append(el('h2', { textContent: title }), ...list.map(fn)); };
    part('Comments', n.comments, (c) => { const e = el('button', { className: 'item', onclick: () => { mark(e); jump(`[data-comment="${CSS.escape(c.id)}"]`); } }, el('b', { textContent: c.author }), c.text); e.dataset.for = 'c' + c.id; return e; });
    part('Footnotes', n.footnotes, (c, i) => { const e = el('button', { className: 'item', onclick: () => { mark(e); jump(`[data-note="${i + 1}"]`); } }, `${i + 1}. ${c.text}`); e.dataset.for = 'n' + (i + 1); return e; });
    part('Endnotes', n.endnotes, (c, i) => { const r = DE.formatNumber(i + 1, 'lowerRoman'); const e = el('button', { className: 'item', onclick: () => { mark(e); jump(`[data-note="${r}"]`); } }, `${r}. ${c.text}`); e.dataset.for = 'n' + r; return e; });
  }
  const mark = (e) => { $('side').querySelectorAll('.on').forEach((x) => x.classList.remove('on')); e.classList.add('on'); };
  const side = (on) => { $('side').hidden = !on; $('b-side').setAttribute('aria-expanded', String(on)); };
  function showNote(id) { const e = [...$('side').querySelectorAll('.item')].find((x) => x.dataset.for === id); if (e) { side(true); mark(e); e.scrollIntoView({ block: 'nearest' }); } }
  $('b-side').onclick = () => side($('side').hidden);

  // ---- find ----
  const findNow = () => DE.find.set(view, $('f-text').value, $('f-case').checked);
  function openFind() { $('find').hidden = false; const { from, to, empty } = view.state.selection; if (!empty) { const t = view.state.doc.textBetween(from, to, ' '); if (t.length < 60) $('f-text').value = t; } $('f-text').focus(); $('f-text').select(); if ($('f-text').value) findNow(); }
  function closeFind() { $('find').hidden = true; if (view && DE.findKey.getState(view.state).q) DE.find.clear(view); if (view) view.focus(); }
  $('f-text').oninput = $('f-case').onchange = findNow;
  $('find').onsubmit = (e) => { e.preventDefault(); DE.find.step(view, 1); };
  $('f-prev').onclick = () => DE.find.step(view, -1);
  $('f-close').onclick = closeFind;
  $('r-one').onclick = () => DE.find.replace(view, $('r-text').value, false);
  $('r-all').onclick = () => { const n = DE.find.replace(view, $('r-text').value, true); toast(n ? `Replaced ${n}` : 'Nothing to replace'); };
  $('find').addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFind(); });

  // ---- zoom, print, keys ----
  function setZoom(z) { zoom = Math.max(0.3, Math.min(3, z)); $('sheet').style.zoom = zoom; $('z-now').textContent = Math.round(zoom * 100) + '%'; if (pages) pages.later(80); }
  function fit() { const w = DE.px(DE.cur.page.w), room = $('desk').clientWidth - (innerWidth < 760 ? 20 : 44); setZoom(room < w ? Math.floor((room / w) * 100) / 100 : 1); }
  $('z-in').onclick = () => setZoom(Math.round(zoom * 10 + 1) / 10); $('z-out').onclick = () => setZoom(Math.round(zoom * 10 - 1) / 10); $('z-now').onclick = () => setZoom(1);
  const print = () => { if (!view) return; pages.run(); window.print(); };
  $('b-open').onclick = $('w-open').onclick = pickFile; $('b-new').onclick = $('w-new').onclick = newFile; $('b-save').onclick = save; $('b-print').onclick = print;
  $('b-save').title = 'Save' + key('S');
  $('notice').lastElementChild.onclick = () => { $('notice').hidden = true; };
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') view.focus(); });
  $('pick').onchange = () => { if ($('pick').files[0]) openFile($('pick').files[0]); };
  $('pick-img').onchange = () => { if ($('pick-img').files[0]) DE.insertImage(view, $('pick-img').files[0]).then(() => view.focus(), fail); };
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase(), act = { s: save, o: pickFile, p: view && print, f: view && openFind, k: view && linkBox }[k];
    if (act && !e.shiftKey) { e.preventDefault(); act(); }
  });
  // Dropping a Word file anywhere opens it.
  const hasFile = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  let overTimer;
  addEventListener('dragover', (e) => { if (!hasFile(e)) return; e.preventDefault(); const pic = [...e.dataTransfer.items].some((i) => i.type.startsWith('image/')); document.body.classList.toggle('over', !pic); clearTimeout(overTimer); overTimer = setTimeout(() => document.body.classList.remove('over'), 160); });
  addEventListener('drop', async (e) => {
    document.body.classList.remove('over');
    if (!hasFile(e) || e.defaultPrevented) return;
    e.preventDefault();
    const item = [...e.dataTransfer.items].find((i) => i.kind === 'file'), file = e.dataTransfer.files[0];
    let h = null;
    if (item && item.getAsFileSystemHandle) try { h = await item.getAsFileSystemHandle(); } catch (x) { h = null; }
    if (file) openFile(file, h && h.kind === 'file' ? h : null);
  }, false);
  addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
  if (window.launchQueue) launchQueue.setConsumer(async (p) => { if (p.files && p.files[0]) openFile(await p.files[0].getFile(), p.files[0]); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  DE.openFile = openFile;
})();
