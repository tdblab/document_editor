// Small building blocks used by every screen: messages, menus, buttons, icons and the find bar.
(function () {
  const DE = window.DE, $ = (id) => document.getElementById(id);
  DE.apps = {}; DE.app = null; // the screens (word, sheet, slide) and the one in use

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
      const acts = el('div', { className: 'acts' }), finish = (v) => { d.close(); done(v); if (DE.app) DE.app.focus(); };
      if (extra) acts.append(el('button', { type: 'button', textContent: extra, onclick: () => finish('extra') }));
      acts.append(el('button', { type: 'button', textContent: cancel, onclick: () => finish(null) }), el('button', { type: 'submit', className: 'main', textContent: ok }));
      f.append(acts);
      f.onsubmit = (e) => { e.preventDefault(); finish(Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]))); };
      d.oncancel = (e) => { e.preventDefault(); finish(null); };
      d.replaceChildren(f); d.showModal();
      const first = Object.values(inputs)[0]; if (first) first.select();
    });
  }

  // ---- icons and buttons ----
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
    fill: '<path d="m4 11 6-6 5.5 5.5-5 5a1.5 1.5 0 0 1-2 0zM4 11h11"/><path d="M17.3 13.2c.9 1.3.9 2.6 0 2.6s-.9-1.3 0-2.6z"/>', borders: '<rect x="3.5" y="3.5" width="13" height="13"/><path d="M10 3.5v13M3.5 10h13" stroke-dasharray="1.5 2"/>',
    wrap: '<path d="M3 5h14M3 10h11a2.5 2.5 0 0 1 0 5h-3M12.5 13 10.5 15l2 2M3 15h4"/>', merge: '<rect x="3" y="5" width="14" height="10" rx="1"/><path d="M6 10h8M8 8l-2 2 2 2M12 8l2 2-2 2"/>',
    less: '<text x="6" y="14" text-anchor="middle" style="font-size:11px;font-weight:500">.0</text><path d="M18 10h-6M14 7.5 11.5 10l2.5 2.5"/>', more: '<text x="6.5" y="14" text-anchor="middle" style="font-size:11px;font-weight:500">.00</text><path d="M13 10h5M16 7.5l2.2 2.5-2.2 2.5"/>',
    sum: '<path d="M14.5 6V4h-9l5 6-5 6h9v-2"/>', filter: '<path d="M3 4.5h14l-5.5 6.300V16l-3 1v-6.200z"/>', sort: '<path d="M6 4v12M3.5 13.5 6 16l2.5-2.5M11 5h6M11 10h4.5M11 15h3"/>', rules: '<rect x="3" y="4" width="14" height="12" rx="1"/><path d="M3 8h14M3 12h14"/><path d="M4 6h5M4 10h9M4 14h7" stroke-width="2.6" stroke="#0c9a69"/>',
    freeze: '<rect x="3" y="4" width="14" height="12" rx="1"/><path d="M3 8h14M7.5 4v12" stroke-width="2.2"/>', shapes: '<rect x="3" y="8.5" width="8.5" height="8.5"/><circle cx="12.5" cy="7.5" r="4.5"/>', textbox: '<rect x="3" y="4" width="14" height="12" rx="1" stroke-dasharray="2 1.8"/><path d="M7 8h6M10 8v5"/>', linew: '<path d="M4 16 16 4"/>',
    arrange: '<rect x="3" y="3" width="9" height="9"/><path d="M14.5 8H17v9H8v-2.5"/>', align: '<path d="M3 3v14M6 5h9v3.5H6zM6 11.5h5.5V15H6z"/>', scale: '<path d="M4 14h12" stroke-width="3"/><path d="M4 7v3M16 7v3M4 8.5h12"/>', notes: '<path d="M4 3.5h12v13H4zM7 7.5h6M7 10.5h6M7 13.5h3.5"/>', play: '<path d="M6 4v12l10-6z"/>',
    clear: '<path d="M5 5h9M9.5 5 8 13M4 16l12-1.5M13 9l4 4M17 9l-4 4"/>', find: '<circle cx="9" cy="9" r="5"/><path d="m13 13 4 4"/>',
    color: '<path d="M6 13 10 4l4 9M7.3 10h5.4"/><path class="ink" d="M4 17h12" stroke-width="3"/>', marker: '<path d="m7 11 6-7 3 2.6-6 7H7z"/><path class="ink" d="M4 17h12" stroke-width="3"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 20 20" aria-hidden="true">${I[k] || `<text x="10" y="15" text-anchor="middle" style="${{ B: '', I: 'font-style:italic;font-weight:500;font-family:Georgia,serif', U: 'text-decoration:underline;font-weight:500', S: 'text-decoration:line-through;font-weight:500' }[k] || ''}">${k}</text>`}</svg>`;
  const mac = /Mac|iPhone|iPad/.test(navigator.platform), key = (k) => ` (${mac ? '⌘' : 'Ctrl+'}${k})`;
  function button(host, icon, title, act, txt) {
    const b = el('button', { type: 'button', title });
    if (txt) { b.className = 'txt'; b.textContent = txt; } else { b.innerHTML = svg(icon); b.setAttribute('aria-label', title); }
    b.addEventListener('mousedown', (e) => e.preventDefault()); b.addEventListener('click', () => act(b)); host.append(b); return b;
  }

  // Menus
  let menu = null;
  const closeMenu = () => { if (menu) { menu.remove(); menu = null; } };
  function openMenu(b, ...content) {
    const again = menu && menu.owner === b; closeMenu(); if (again) return;
    menu = el('div', { className: 'menu' }, ...content); menu.owner = b; document.body.append(menu);
    const r = b.getBoundingClientRect(); menu.style.top = r.bottom + 4 + 'px'; menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px';
  }
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target) && !menu.owner.contains(e.target)) closeMenu(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu) { closeMenu(); if (DE.app) DE.app.focus(); } });

  // ---- find bar: each screen supplies its own way of searching ----
  let seeker = null;
  const showCount = () => { $('f-count').textContent = $('f-text').value && seeker ? seeker.count() : ''; };
  const look = () => { if (!seeker) return; seeker.find($('f-text').value, $('f-case').checked); showCount(); };
  const find = (s, start) => { seeker = s; $('find').hidden = false; if (start) $('f-text').value = start; $('f-text').focus(); $('f-text').select(); if ($('f-text').value) look(); };
  const closeFind = () => { $('find').hidden = true; const s = seeker; seeker = null; if (s) s.close(); };
  $('f-text').oninput = $('f-case').onchange = look;
  $('find').onsubmit = (e) => { e.preventDefault(); seeker.step(1); showCount(); }; $('f-prev').onclick = () => { seeker.step(-1); showCount(); }; $('f-close').onclick = closeFind;
  const swap = (all) => { const n = seeker.replace($('f-text').value, $('r-text').value, all, $('f-case').checked); if (all) toast(n ? `Replaced ${n}` : 'Nothing to replace'); look(); if (all && n) $('f-count').textContent = ''; };
  $('r-one').onclick = () => swap(false); $('r-all').onclick = () => swap(true);
  $('find').addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFind(); });

  // ---- odds and ends ----
  const download = (blob, name) => { const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const notice = (t) => { $('notice').hidden = !t; $('notice').firstElementChild.textContent = t || ''; };
  $('notice').lastElementChild.onclick = () => notice('');
  const printCss = (t) => { let p = $('print-size'); if (!p) { p = el('style', { id: 'print-size' }); document.head.append(p); } p.textContent = t; };
  let onPic = null; const pickPicture = (f) => { onPic = f; $('pick-img').value = ''; $('pick-img').click(); }; $('pick-img').onchange = () => { const f = $('pick-img').files[0]; if (f && onPic) onPic(f); };
  document.body.append(el('datalist', { id: 'sizes' }, ...[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 96].map((n) => el('option', { value: n }))));
  DE.ui = { $, el, toast, fail, ask, svg, icons: I, key, button, openMenu, closeMenu, menuOpen: () => !!menu, find, closeFind, showCount, download, notice, printCss, pickPicture, status: () => {} };
})();
