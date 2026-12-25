// Opening, saving and switching between the Word, sheet and slide screens.
(function () {
  const DE = window.DE, { $, el, toast, fail, ask, key } = DE.ui;
  let handle = null, busy = false;
  const KINDS = [
    { kind: 'word', name: 'Word documents', ext: ['.docx', '.docm', '.dotx'], mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
    { kind: 'sheet', name: 'Sheets', ext: ['.xlsx', '.xlsm', '.xltx'], mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    { kind: 'slide', name: 'Slides', ext: ['.pptx', '.pptm', '.ppsx', '.potx'], mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
    { kind: 'sheet', name: 'Tables as text', ext: ['.csv', '.tsv'], mime: 'text/csv' },
  ];
  const EXT = /\.(docx|docm|dotx|xlsx|xlsm|xltx|csv|tsv|txt|pptx|pptm|ppsx|potx)$/i;
  const kindOf = (name) => { const e = (/\.\w+$/.exec(name.toLowerCase()) || [''])[0]; const k = KINDS.find((x) => x.ext.includes(e)); return k ? k.kind : e === '.txt' ? 'sheet' : null; };

  let back = false; // true right after unsaved work was brought back
  const dirty = () => !!DE.app && (back || DE.app.dirty());
  const okToLeave = async () => !dirty() || (await ask({ title: 'Leave without saving?', text: 'Your changes to this file have not been saved.', ok: 'Leave without saving', cancel: 'Go back' })) !== null;
  // Called by a screen once its file is ready to be shown.
  DE.enter = (kind) => {
    const next = DE.apps[kind], old = DE.app;
    DE.ui.closeFind(); DE.ui.closeMenu();
    if (old && old !== next) { DE.app = null; old.leave(); $(old.root).hidden = true; }
    DE.app = next; document.body.className = 'on-' + kind; $('welcome').hidden = true; $('top').hidden = $('foot').hidden = $(next.root).hidden = false;
    for (const e of document.querySelectorAll('[data-for]')) e.hidden = !e.dataset.for.split(' ').includes(kind);
    $('pages').textContent = $('words').textContent = '';
  };
  async function work(f) {
    if (busy) return; if (!(await okToLeave())) return;
    busy = true; document.body.style.cursor = 'wait'; $('w-error').textContent = '';
    try { await f(); back = false; Safe.clear(); $('state').textContent = ''; } catch (e) { console.error(e); if (DE.app) toast(e.message || 'This file could not be opened.', true); else $('w-error').textContent = e.message || 'This file could not be opened.'; } finally { busy = false; document.body.style.cursor = ''; }
  }
  const openFile = (file, h) => work(async () => {
    let k = kindOf(file.name); const buffer = await file.arrayBuffer();
    if (!k) { const e = (/\.(\w+)$/.exec(file.name) || [])[1]; if (/^(doc|xls|ppt)$/i.test(e || '')) await DE.openZip(buffer); throw new Error('This type of file cannot be opened here. The app opens .docx, .xlsx, .pptx and .csv files.'); }
    // The name can be wrong, so the content decides.
    if (!/\.(csv|tsv|txt)$/i.test(file.name)) { const z = await DE.openZip(buffer.slice(0)); k = z.has('word/document.xml') ? 'word' : z.has('xl/workbook.xml') ? 'sheet' : z.has('ppt/presentation.xml') ? 'slide' : k; }
    await DE.apps[k].open(buffer, file.name); handle = h || null; $('name').value = file.name.replace(EXT, '');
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
        $('leaf').querySelector('.acts').before(box);
      } catch (e) { /* no safety copies in this browser */ }
    }
    setInterval(keep, 5000); offer(); return { keep, clear };
  })();
  DE.safety = Safe;

  // ---- buttons and keys that every screen shares ----
  const newMenu = (b) => DE.ui.openMenu(b, ...[['word', 'Document'], ['sheet', 'Sheet'], ['slide', 'Slides']].map(([k, t]) => el('button', { type: 'button', className: 'wide', textContent: t, onclick: () => { DE.ui.closeMenu(); blank(k); } })));
  $('b-open').onclick = $('w-open').onclick = pickFile; $('b-new').onclick = () => newMenu($('b-new')); $('b-save').onclick = () => save(); $('b-print').onclick = () => DE.app && DE.app.print();
  for (const k of ['word', 'sheet', 'slide']) $('w-' + k).onclick = () => blank(k);
  $('z-in').onclick = () => DE.app.zoom(0.1); $('z-out').onclick = () => DE.app.zoom(-0.1); $('z-now').onclick = () => DE.app.zoom(0);
  $('b-save').title = 'Save' + key('S');
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') DE.app.focus(); });
  $('pick').onchange = () => { if ($('pick').files[0]) openFile($('pick').files[0]); };
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const a = DE.app, act = { s: () => save(), o: pickFile, p: a && (() => a.print()), f: a && (() => a.find()), k: a && a.link && (() => a.link()) }[e.key.toLowerCase()];
    if (act) { e.preventDefault(); act(); }
  });
  // Dropping a file anywhere opens it.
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
    if (file && file.type.startsWith('image/') && DE.app && DE.app.dropPicture) return DE.app.dropPicture(file, e);
    if (file) openFile(file, h && h.kind === 'file' ? h : null);
  }, false);
  addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
  if (window.launchQueue) launchQueue.setConsumer(async (p) => { if (p.files && p.files[0]) openFile(await p.files[0].getFile(), p.files[0]); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  DE.openFile = openFile; DE.saveAs = save;
})();
