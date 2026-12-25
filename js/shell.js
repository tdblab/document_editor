// Opening, saving and switching between the Word, sheet and slide screens.
(function () {
  const DE = window.DE, { $, el, toast, fail, ask, key } = DE.ui;
  let handle = null, busy = false;
  const NAMES = { word: 'A document', sheet: 'A sheet', slide: 'Slides' };
  const KINDS = [
    { kind: 'word', name: 'Word documents', ext: ['.docx', '.docm', '.dotx'], mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
    { kind: 'sheet', name: 'Sheets', ext: ['.xlsx', '.xlsm', '.xltx'], mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    { kind: 'slide', name: 'Slides', ext: ['.pptx', '.pptm', '.ppsx', '.potx'], mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
    { kind: 'sheet', name: 'Tables as text', ext: ['.csv', '.tsv'], mime: 'text/csv' },
  ];
  const EXT = /\.(docx|docm|dotx|xlsx|xlsm|xltx|csv|tsv|txt|md|log|pptx|pptm|ppsx|potx|doc|xls|ppt)$/i;
  let back = false; // true right after unsaved work was brought back
  const dirty = () => !!DE.app && (back || DE.app.dirty());
  const okToLeave = async () => !dirty() || (await ask({ title: 'Leave without saving?', text: 'Your changes to this file have not been saved.', ok: 'Leave without saving', cancel: 'Go back' })) !== null;
  // Called by a screen once its file is ready to be shown.
  DE.enter = (kind) => {
    const next = DE.apps[kind], old = DE.app;
    DE.ui.closeFind(); DE.ui.closeMenu();
    if (old && old !== next) { DE.app = null; old.leave(); $(old.root).hidden = true; }
    DE.app = next; if (!(history.state && history.state.open)) history.pushState({ open: true }, ''); document.body.className = 'on-' + kind; $('welcome').hidden = true; $('top').hidden = $('foot').hidden = $(next.root).hidden = false;
    for (const e of document.querySelectorAll('[data-for]')) e.hidden = !e.dataset.for.split(' ').includes(kind);
    $('pages').textContent = $('words').textContent = '';
  };
  // ---- back to the start page ----
  let leaving = false; // true when the question about unsaved work has been answered already
  function closeAll() {
    const a = DE.app; if (!a) return;
    DE.ui.closeFind(); DE.ui.closeMenu(); DE.app = null; a.leave(); $(a.root).hidden = $('top').hidden = $('foot').hidden = true;
    handle = null; back = false; $('name').value = $('state').textContent = ''; DE.ui.notice(''); tell(); Safe.clear();
    document.body.className = 'start'; $('welcome').hidden = false; $('w-open').focus({ preventScroll: true });
  }
  async function goHome() { if (!DE.app || busy || !(await okToLeave())) return; if (history.state && history.state.open) { leaving = true; history.back(); } else closeAll(); }
  // The Back button of the browser does the same.
  addEventListener('popstate', async (e) => {
    if (!DE.app || (e.state && e.state.open)) return;
    if (leaving || !dirty()) { leaving = false; return closeAll(); }
    history.pushState({ open: true }, ''); goHome();
  });

  // ---- messages on the start page ----
  const tell = (m) => { const box = $('w-error'); box.textContent = ''; if (m) box.append(el('b', { textContent: m.head || 'This file could not be opened.' }), m.message || ''); };
  const oops = (e) => { const m = e.head ? e : { message: e.message }; if (DE.app) toast((e.head ? e.head + ' ' : '') + (e.message || 'This file could not be opened.'), true); else tell(m); };
  async function work(f) {
    if (busy) return; if (!(await okToLeave())) return;
    busy = true; document.body.style.cursor = 'wait'; tell();
    try { await f(); back = false; Safe.clear(); $('state').textContent = ''; } catch (e) { if (!e.head) console.error(e); oops(e); } finally { busy = false; document.body.style.cursor = ''; sign(); }
  }
  const openFile = (file, h) => work(async () => {
    const got = await DE.recognize(file); sign(got.kind, file.name, `${NAMES[got.kind]}. Opening it now.`); await new Promise((ok) => setTimeout(ok, 30));
    await DE.apps[got.kind].open(got.buffer, got.name); handle = got.name === file.name ? await Promise.race([h, new Promise((ok) => setTimeout(ok, 800))]) || null : null; $('name').value = file.name.replace(EXT, '');
  });
  const blank = (kind) => work(async () => { await DE.apps[kind].blank(); handle = null; $('name').value = 'Untitled'; });
  async function pickFile() {
    if (window.showOpenFilePicker) {
      try {
        const all = { description: 'Documents, sheets and slides', accept: Object.fromEntries(KINDS.map((k) => [k.mime, k.ext])) };
        const [h] = await showOpenFilePicker({ types: [all] });
        return openFile(await h.getFile(), h);
      } catch (e) { if (e.name === 'AbortError') return; }
    }
    $('pick').value = ''; $('pick').click();
  }

  // ---- saving ----
  const fileName = () => ($('name').value.trim().replace(/[\\/:*?"<>|]/g, '-') || 'Untitled') + DE.app.ext();
  async function save(as) {
    if (!DE.app || busy) return;
    busy = true;
    try {
      const name = typeof as === 'string' ? fileName().replace(/\.\w+$/, as) : fileName(), k = KINDS.find((x) => x.ext.includes(name.slice(name.lastIndexOf('.')).toLowerCase())) || KINDS[0];
      let target = handle && handle.name === name ? handle : null;
      if (!target && window.showSaveFilePicker) {
        try { target = await showSaveFilePicker({ suggestedName: name, types: [{ description: k.name, accept: { [k.mime]: [name.slice(name.lastIndexOf('.')).toLowerCase()] } }] }); } catch (e) { if (e.name === 'AbortError') return; target = null; }
      }
      const blob = await DE.app.blob(target ? target.name : name);
      if (target) { const w = await target.createWritable(); await w.write(blob); await w.close(); handle = target; $('name').value = target.name.replace(EXT, ''); toast('Saved'); } else { DE.ui.download(blob, name); toast('Saved to your downloads folder'); }
      DE.app.saved(); back = false; Safe.clear(); status(); DE.app.focus();
    } catch (e) { fail(e.name === 'NotAllowedError' ? new Error('The browser was not given permission to save. Press Save again and choose Allow.') : e); } finally { busy = false; }
  }
  const status = (DE.ui.status = () => { $('state').textContent = dirty() ? 'Not saved yet' : ''; });

  // ---- a safety copy, in case the browser closes by accident ----
  // It is locked with a key that only this browser tab holds, so nobody else who uses this computer can open it.
  // It disappears when you save, open another file or leave on purpose.
  const Safe = (() => {
    const S = window.sessionStorage, live = () => window.isSecureContext && window.indexedDB && crypto.subtle; let last = 0, wait = 20000;
    const store = (mode, fn) => new Promise((ok, bad) => { const r = indexedDB.open('editor-safety', 1); r.onupgradeneeded = () => r.result.createObjectStore('copies', { keyPath: 'id' }); r.onerror = () => bad(r.error); r.onsuccess = () => { const t = r.result.transaction('copies', mode), q = fn(t.objectStore('copies')); t.oncomplete = () => { r.result.close(); ok(q && q.result); }; t.onerror = t.onabort = () => { r.result.close(); bad(t.error); }; }; });
    const key = async (make) => { let k = null; try { k = JSON.parse(S.getItem('safety-key') || 'null'); } catch (e) { k = null; } if (!k && make) { k = { id: crypto.randomUUID(), raw: [...crypto.getRandomValues(new Uint8Array(32))] }; S.setItem('safety-key', JSON.stringify(k)); } return k && { id: k.id, key: await crypto.subtle.importKey('raw', new Uint8Array(k.raw), 'AES-GCM', false, ['encrypt', 'decrypt']) }; };
    async function keep() {
      if (!live() || busy || !dirty() || document.hidden && Date.now() - last < 60000 || Date.now() - last < wait) return; last = Date.now();
      try { const app = DE.app, name = fileName(), t0 = performance.now(), b = await (await app.copy()).arrayBuffer(); if (b.byteLength > 6e7 || app !== DE.app) return; const k = await key(true), iv = crypto.getRandomValues(new Uint8Array(12)), data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k.key, b); if (!dirty()) return; await store('readwrite', (s) => s.put({ id: k.id, t: Date.now(), kind: app.kind, name, iv, data })); wait = Math.max(20000, (performance.now() - t0) * 25); } catch (e) { wait = 120000; }
    }
    async function clear() { last = Date.now(); if (!live()) return; try { const k = await key(false); if (k) await store('readwrite', (s) => s.delete(k.id)); } catch (e) { /* nothing was kept */ } }
    async function offer() {
      if (!live()) return; try {
        const all = await store('readonly', (s) => s.getAll()), old = all.filter((c) => Date.now() - c.t > 6048e5); if (old.length) await store('readwrite', (s) => { old.forEach((c) => s.delete(c.id)); });
        const k = await key(false), c = k && all.find((x) => x.id === k.id); if (!c || DE.app) return;
        const box = el('div', { id: 'w-back' }, el('p', { textContent: `"${c.name.replace(/\.\w+$/, '')}" was not saved when this page closed (${new Date(c.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}).` }), el('button', { type: 'button', className: 'main', textContent: 'Bring it back', onclick: async () => { try { const b = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: c.iv }, k.key, c.data); await DE.apps[c.kind].open(b, c.kind === 'sheet' ? c.name.replace(/\.(csv|tsv|txt)$/i, '.xlsx') : c.name); handle = null; back = true; $('name').value = c.name.replace(EXT, ''); box.remove(); status(); } catch (e) { fail(new Error('The safety copy could not be read.')); } } }), el('button', { type: 'button', textContent: 'Delete it', onclick: () => { clear(); box.remove(); } }));
        $('leaf').prepend(box);
      } catch (e) { /* no safety copies in this browser */ }
    }
    setInterval(keep, 5000); offer(); return { keep, clear };
  })();
  DE.safety = Safe;

  // ---- buttons and keys that every screen shares ----
  const newMenu = (b) => DE.ui.openMenu(b, ...[['word', 'Document'], ['sheet', 'Sheet'], ['slide', 'Slides']].map(([k, t]) => el('button', { type: 'button', className: 'wide', textContent: t, onclick: () => { DE.ui.closeMenu(); blank(k); } })));
  $('b-open').onclick = $('w-open').onclick = pickFile; $('b-new').onclick = () => newMenu($('b-new')); $('b-save').onclick = () => save(); $('b-print').onclick = () => DE.app && DE.app.print();
  // These are links, so opening one in a new tab works the way it does everywhere else.
  const plain = (e) => !(e.ctrlKey || e.metaKey || e.shiftKey || e.button);
  for (const k of ['word', 'sheet', 'slide']) $('w-' + k).onclick = (e) => { if (plain(e)) { e.preventDefault(); blank(k); } };
  $('b-home').onclick = (e) => { if (plain(e)) { e.preventDefault(); goHome(); } };
  $('leaf').onclick = (e) => { if (!e.target.closest('button, #w-back, #w-error') && !String(getSelection())) pickFile(); };
  $('z-in').onclick = () => DE.app.zoom(0.1); $('z-out').onclick = () => DE.app.zoom(-0.1); $('z-now').onclick = () => DE.app.zoom(0);
  $('b-save').title = 'Save' + key('S');
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') DE.app.focus(); });
  $('pick').onchange = () => { if ($('pick').files[0]) openFile($('pick').files[0]); };
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const a = DE.app, act = { s: () => save(), o: pickFile, p: a && (() => a.print()), f: a && (() => a.find()), k: a && a.link && (() => a.link()) }[e.key.toLowerCase()];
    if (act) { e.preventDefault(); act(); }
  });
  // ---- dropping a file ----
  // A file can be let go anywhere in the window. While it is held over the window, one sheet of yellow covers everything and says what will happen.
  // Pictures are the exception when a file is open: those go into the document, so the screen below handles them.
  const PIC = Object.fromEntries(['word', 'sheet', 'slide'].map((k) => [k, $('w-' + k).querySelector('svg')]));
  let shown = '', wait = 0;
  function sign(kind, head, text) {
    clearTimeout(wait); const now = head ? [kind, head, text].join('|') : ''; if (now === shown) return; shown = now; $('drop').hidden = !head; if (!head) return;
    $('d-pic').replaceChildren(...(PIC[kind] ? [PIC[kind]] : kind ? [] : Object.values(PIC)).map((p) => p.cloneNode(true))); $('d-head').textContent = head; $('d-text').textContent = text;
  }
  const typeKind = (t) => (/wordprocessingml|msword/.test(t) ? 'word' : /spreadsheetml|ms-excel|csv/.test(t) ? 'sheet' : /presentationml|ms-powerpoint/.test(t) ? 'slide' : null);
  const has = (e, t) => !!e.dataTransfer && [...e.dataTransfer.types].includes(t);
  const files = (e) => [...e.dataTransfer.items].filter((i) => i.kind === 'file'), pics = (l) => l.length > 0 && l.every((i) => i.type.startsWith('image/'));
  const forApp = (e) => DE.app && (!has(e, 'Files') || pics(files(e)));
  const over = (e) => {
    if (forApp(e)) { if (has(e, 'Files')) e.preventDefault(); return; }
    e.preventDefault(); e.stopPropagation(); if (busy) return;
    if (!has(e, 'Files')) return;
    try { e.dataTransfer.dropEffect = 'copy'; } catch (x) { /* some sources do not allow it */ }
    const l = files(e), k = l.length === 1 && typeKind(l[0].type), extra = DE.app ? 'It opens in place of the file you have open now.' : '';
    if (pics(l)) sign('none', 'This looks like a picture', 'Start or open a document first, then drop the picture into it.');
    else if (k) sign(k, { word: 'This is a document', sheet: 'This is a sheet', slide: 'These are slides' }[k], 'Let go anywhere to open it. ' + extra);
    else sign(null, 'Let go anywhere', 'The page sees what kind of file it is and opens it. ' + extra);
    // Browsers repeat this event for as long as the file is held over the window, some of them only about twice a second.
    wait = setTimeout(sign, 1200);
  };
  addEventListener('dragenter', over, true); addEventListener('dragover', over, true);
  addEventListener('dragleave', (e) => { if (!e.relatedTarget && (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= innerWidth || e.clientY >= innerHeight)) sign(); }, true);
  addEventListener('drop', (e) => {
    if (forApp(e)) return;
    e.preventDefault(); e.stopPropagation(); sign(); if (busy) return;
    const list = [...e.dataTransfer.files], item = files(e)[0];
    if (!list.length) return oops({ head: 'That was a link or some text, not a file.', message: 'Download the file first, then drop it here.' });
    const entry = item && item.webkitGetAsEntry && item.webkitGetAsEntry();
    if (list.length === 1 && entry && entry.isDirectory) return oops({ head: 'That is a folder.', message: 'Open the folder and drop one of the files inside it.' });
    const i = Math.max(0, list.findIndex((f) => /\.(docx|docm|dotx|xlsx|xlsm|xltx|csv|tsv|pptx|pptm|ppsx|potx)$/i.test(f.name))), it = files(e)[i];
    // The handle lets Save write straight back to the same file. It is asked for on the side, so that a slow answer never holds up the opening.
    const h = it && it.getAsFileSystemHandle ? it.getAsFileSystemHandle().then((x) => (x && x.kind === 'file' ? x : null), () => null) : null;
    openFile(list[i], h).then(() => { if (list.length > 1 && DE.app) toast(`Opened "${list[i].name}". One file opens at a time, so drop the others in new tabs.`); });
  }, true);
  // A picture dropped on an open file, wherever the document itself did not take it.
  addEventListener('drop', (e) => { if (!DE.app || !has(e, 'Files') || e.defaultPrevented) return; e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && DE.app.dropPicture) DE.app.dropPicture(f, e); });
  // A file that was copied in a folder can also be pasted on the start page.
  addEventListener('paste', (e) => { if (!DE.app && e.clipboardData && e.clipboardData.files[0]) { e.preventDefault(); openFile(e.clipboardData.files[0]); } });
  addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
  if (window.launchQueue) launchQueue.setConsumer(async (p) => { if (p.files && p.files[0]) openFile(await p.files[0].getFile(), p.files[0]); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  // index.html#new=word starts with an empty document, and the same goes for sheet and slide.
  if (history.state) history.replaceState(null, '');
  const want = /^#new=(word|sheet|slide)$/.exec(location.hash); if (want) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; } blank(want[1]); }
  DE.home = goHome; DE.openFile = openFile; DE.saveAs = save;
})();
