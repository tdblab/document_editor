// Charts and pictures on a sheet: showing, moving and adding them.
(function () {
  const DE = window.DE, { NS, xKid: kid, xKids: kids, MAXC } = DE;
  const XDR = (NS.XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing'), EMU = 9525, R = NS.R;

  // Live values for a chart reference such as Sheet1!$B$2:$B$9.
  DE.lookRange = (book, f) => {
    try {
      const k = book.calc, s0 = book.sheets.find((s) => !s.dead); let v = k.ev(DE.parseFormula(f), { bk: k, s: s0, r: 0, c: 0, arr: true, f: {} });
      const l = v instanceof DE.CX.Multi ? v.list : [v], out = []; let fmt = null;
      for (const g of l) { if (!(g instanceof DE.CX.Ref)) return null; const t = g; for (let r = t.r1; r <= t.r2 && out.length < 200000; r++) { if (t.rows > 1 && g.s.hiddenRow(r)) continue; for (let c = t.c1; c <= t.c2; c++) { const x = k.value(g.s, r, c); if (!fmt && typeof x === 'number') fmt = book.styles.get(g.s.style(r, c)).fmt; out.push(DE.CX.isErr(x) ? null : x); } } }
      return { v: out, fmt };
    } catch (e) { return null; }
  };
  const themeOf = (book) => (fill) => { const e = fill && fill.firstElementChild; if (!e) return null; let h = null; const st = book.styles.theme; if (e.localName === 'srgbClr') h = e.getAttribute('val'); else if (e.localName === 'sysClr') h = e.getAttribute('lastClr'); else if (e.localName === 'schemeClr') h = { bg1: st[0], tx1: st[1], bg2: st[2], tx2: st[3], lt1: st[0], dk1: st[1], lt2: st[2], dk2: st[3], accent1: st[4], accent2: st[5], accent3: st[6], accent4: st[7], accent5: st[8], accent6: st[9] }[e.getAttribute('val')]; if (!h) return null; for (const m of kids(e)) { const v = +m.getAttribute('val') / 100000, c = DE.toHsl(h); if (m.localName === 'lumMod') { c[2] *= v; h = DE.fromHsl(c); } else if (m.localName === 'lumOff') { c[2] = Math.min(1, c[2] + v); h = DE.fromHsl(c); } else if (m.localName === 'shade') h = DE.mix('000000', h, v); else if (m.localName === 'tint') h = DE.mix('FFFFFF', h, v); } return h.toUpperCase(); };

  DE.readObjects = (s) => {
    if (s.objects) return s.objects;
    const out = (s.objects = []), pkg = s.book.pkg, path = pkg.relOf(s.path, 'drawing'), x = path && pkg.xml(path); if (!x) return out;
    const rels = pkg.rels(path);
    for (const a of kids(x.documentElement)) {
      if (!/Anchor$/.test(a.localName)) continue;
      const alt = [...a.children].find((c) => c.localName === 'AlternateContent'), body = alt ? alt.firstElementChild : a;
      const el = kids(body).find((c) => ['pic', 'graphicFrame', 'sp', 'grpSp', 'cxnSp'].includes(c.localName)); if (!el) continue;
      const o = { a, el, path, kind: el.localName }, pr = el.getElementsByTagNameNS(XDR, 'cNvPr')[0]; o.name = pr ? pr.getAttribute('name') : ''; if (pr && pr.getAttribute('hidden') === '1') continue;
      if (o.kind === 'pic') { const b = el.getElementsByTagNameNS(NS.A, 'blip')[0], r = b && rels.get(b.getAttributeNS(R, 'embed')); o.src = r && pkg.url(r.target); } else if (o.kind === 'graphicFrame') { const c = [...el.getElementsByTagName('*')].find((q) => q.localName === 'chart' && q.namespaceURI === NS.CH), r = c && rels.get(c.getAttributeNS(R, 'id')); if (r && pkg.has(r.target)) { o.kind = 'chart'; o.chart = r.target; } } else o.text = [...el.getElementsByTagNameNS(NS.A, 't')].map((t) => t.textContent).join(' ');
      out.push(o);
    }
    return out;
  };
  const num = (e, n) => (kid(e, n) ? +kid(e, n).textContent : 0);
  // The place of an object in sheet pixels, before scrolling and zoom.
  DE.objectBox = (s, o, G) => {
    const a = o.a, f = kid(a, 'from'), t = kid(a, 'to'), ext = kid(a, 'ext'), off = (e, ax) => Math.min(num(e, ax === 'x' ? 'colOff' : 'rowOff') / EMU, ax === 'x' ? s.colW(num(e, 'col')) : s.rowH(num(e, 'row')));
    if (a.localName === 'absoluteAnchor') { const p = kid(a, 'pos'); return { x: +p.getAttribute('x') / EMU, y: +p.getAttribute('y') / EMU, w: +ext.getAttribute('cx') / EMU, h: +ext.getAttribute('cy') / EMU, r: 0, c: 0 }; }
    const x = G.x(num(f, 'col')) + off(f, 'x'), y = G.y(num(f, 'row')) + off(f, 'y'); if (!t) return { x, y, w: +ext.getAttribute('cx') / EMU, h: +ext.getAttribute('cy') / EMU, r: num(f, 'row'), c: num(f, 'col') };
    return { x, y, w: Math.max(2, G.x(num(t, 'col')) + off(t, 'x') - x), h: Math.max(2, G.y(num(t, 'row')) + off(t, 'y') - y), r: num(f, 'row'), c: num(f, 'col') };
  };
  const setCorner = (s, e, G, x, y) => { const c = G.col(Math.max(0, x)), r = G.row(Math.max(0, y)); kid(e, 'col').textContent = c; kid(e, 'colOff').textContent = Math.round((x - G.x(c)) * EMU); kid(e, 'row').textContent = r; kid(e, 'rowOff').textContent = Math.round((y - G.y(r)) * EMU); };
  DE.setObjectBox = (s, o, G, b) => { const f = kid(o.a, 'from'), t = kid(o.a, 'to'), ext = kid(o.a, 'ext'); if (f) setCorner(s, f, G, b.x, b.y); if (t) setCorner(s, t, G, b.x + b.w, b.y + b.h); if (ext) { ext.setAttribute('cx', Math.round(b.w * EMU)); ext.setAttribute('cy', Math.round(b.h * EMU)); } const x = o.el.getElementsByTagNameNS(NS.A, 'xfrm')[0]; if (x && kid(x, 'ext')) { kid(x, 'ext').setAttribute('cx', Math.round(b.w * EMU)); kid(x, 'ext').setAttribute('cy', Math.round(b.h * EMU)); } s.book.pkg.touch(o.path); };

  DE.chartSpec = (book, path) => DE.Chart.read(book.pkg.xml(path).documentElement, themeOf(book), (f) => DE.lookRange(book, f));
  DE.chartColors = (book) => book.styles.theme.slice(4, 10);

  // Puts the objects of the sheet on the page, above the cells.
  DE.mountObjects = (grid, s, hooks) => {
    const host = grid.objsIn; host.textContent = ''; grid.items = []; grid.picked = null;
    for (const o of DE.readObjects(s)) {
      const dom = document.createElement('div'); dom.className = 'sh-obj'; dom.tabIndex = 0;
      const inner = document.createElement('div'); inner.className = 'sh-obj-in'; dom.append(inner);
      if (o.kind === 'pic') { if (o.src) { const i = new Image(); i.src = o.src; i.draggable = false; inner.append(i); } else { inner.className += ' sh-obj-box'; inner.textContent = 'Picture'; } } else if (o.kind !== 'chart') { inner.className += ' sh-obj-box'; inner.textContent = o.text || 'Drawing'; inner.title = 'Kept in the file, but not shown here'; }
      const grip = document.createElement('span'); grip.className = 'sh-grip'; dom.append(grip);
      const item = { dom, o, box: (g) => { const b = o.live || DE.objectBox(s, o, g.G), z = g.zoom, f = s.freeze, fz = g.frozen(); o.now = b; const x = g.hw + (b.c < f.c ? b.x : b.x - g.sx) * z, y = DE.GRID_HEAD + (b.r < f.r ? b.y : b.y - g.sy) * z; void fz; if (x > g.W || y > g.H || x + b.w * z < 0 || y + b.h * z < 0) return null; return { x, y, w: b.w * z, h: b.h * z }; } };
      item.draw = () => { if (o.kind !== 'chart') return; try { const sp = (o.spec = DE.chartSpec(s.book, o.chart)), b = o.live || DE.objectBox(s, o, grid.G); if (!sp || !sp.series.length) throw 0; inner.innerHTML = DE.Chart.draw(sp, Math.max(60, Math.round(b.w)), Math.max(40, Math.round(b.h)), { colors: sp.made ? null : DE.chartColors(s.book) }); inner.firstChild.removeAttribute('width'); inner.firstChild.removeAttribute('height'); } catch (e) { inner.className = 'sh-obj-in sh-obj-box'; inner.textContent = 'Chart'; inner.title = 'Kept in the file, but this kind of chart cannot be shown here'; } };
      item.draw();
      const pick = () => { if (grid.picked) grid.picked.dom.classList.remove('sel'); grid.picked = item; dom.classList.add('sel'); hooks.pick(item); };
      dom.addEventListener('pointerdown', (e) => {
        if (e.button) return; e.preventDefault(); e.stopPropagation(); dom.focus(); pick(); dom.setPointerCapture(e.pointerId);
        const b0 = { ...DE.objectBox(s, o, grid.G) }, x0 = e.clientX, y0 = e.clientY, size = e.target === grip, z = grid.zoom; let moved = false;
        const mv = (ev) => { const dx = (ev.clientX - x0) / z, dy = (ev.clientY - y0) / z; if (Math.abs(dx) + Math.abs(dy) > 3) moved = true; if (!moved) return; o.live = size ? { ...b0, w: Math.max(40, b0.w + dx), h: o.kind === 'pic' && !ev.shiftKey ? (Math.max(40, b0.w + dx) * b0.h) / b0.w : Math.max(30, b0.h + dy) } : { ...b0, x: Math.max(0, b0.x + dx), y: Math.max(0, b0.y + dy) }; grid.draw(); if (size) item.draw(); };
        const up = () => { dom.removeEventListener('pointermove', mv); dom.removeEventListener('pointerup', up); if (moved) { const b = o.live; o.live = null; hooks.moved(o, b); } }; dom.addEventListener('pointermove', mv); dom.addEventListener('pointerup', up);
      });
      dom.addEventListener('keydown', (e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); hooks.remove(o); } if (e.key === 'Escape') hooks.leave(); });
      dom.addEventListener('dblclick', () => hooks.open(item)); dom.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); pick(); hooks.objMenu(e, item); });
      host.append(dom); grid.items.push(item);
    }
    grid.draw();
  };

  // ---- adding ----
  function drawing(s) {
    const b = s.book, pkg = b.pkg; let path = pkg.relOf(s.path, 'drawing');
    if (!path) { path = pkg.free('xl/drawings/drawing', '.xml'); pkg.set(path, `<xdr:wsDr xmlns:xdr="${XDR}" xmlns:a="${NS.A}"/>`); pkg.addType(path, 'application/vnd.openxmlformats-officedocument.drawing+xml'); const id = pkg.addRel(s.path, 'drawing', path); b.slot(s, 'drawing', true).setAttributeNS(R, 'r:id', id); }
    return path;
  }
  function anchor(s, G, path, box, inner, name) {
    const x = s.book.pkg.xml(path), id = Math.max(1, ...[...x.getElementsByTagNameNS(XDR, 'cNvPr')].map((e) => +e.getAttribute('id') || 0)) + 1, c = '<xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff>';
    const a = x.importNode(DE.parseXml(`<xdr:twoCellAnchor xmlns:xdr="${XDR}" xmlns:a="${NS.A}" xmlns:r="${R}"><xdr:from>${c}</xdr:from><xdr:to>${c}</xdr:to>${inner(id, `${name} ${id}`)}<xdr:clientData/></xdr:twoCellAnchor>`).documentElement, true); x.documentElement.append(a);
    DE.setObjectBox(s, { a, el: a, path }, G, box); s.book.pkg.touch(path); s.objects = null;
  }
  DE.addChart = (ops, s, G, spec, box) => ops.shape('Add chart', s, () => {
    const pkg = s.book.pkg, path = drawing(s), cp = pkg.free('xl/charts/chart', '.xml'); pkg.set(cp, DE.Chart.write(spec)); pkg.addType(cp, 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml'); const id = pkg.addRel(path, 'chart', cp);
    anchor(s, G, path, box, (n, nm) => `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${n}" name="${nm}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS.CH}"><c:chart xmlns:c="${NS.CH}" r:id="${id}"/></a:graphicData></a:graphic></xdr:graphicFrame>`, 'Chart'); return cp;
  }, { parts: true });
  DE.setChart = (ops, s, path, spec) => ops.shape('Change chart', s, () => { s.book.pkg.set(path, DE.Chart.write(spec)); s.objects = null; }, { parts: true });
  DE.addPicture = async (ops, s, G, file, at) => { const p = await DE.readPicture(file), k = Math.min(1, 560 / p.w), b = s.book; return ops.shape('Add picture', s, () => { const path = drawing(s), m = b.pkg.addMedia('xl', p.bytes, p.ext, p.type), id = b.pkg.addRel(path, 'image', m); anchor(s, G, path, { x: at.x, y: at.y, w: p.w * k, h: p.h * k }, (n, nm) => `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${n}" name="${nm}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(p.w * k * EMU)}" cy="${Math.round(p.h * k * EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`, 'Picture'); }, { parts: true }); };
  DE.dropObject = (ops, s, o) => ops.shape('Delete', s, () => { const pkg = s.book.pkg, ids = [...o.a.getElementsByTagName('*')].flatMap((e) => [...e.attributes].filter((t) => t.namespaceURI === R).map((t) => t.value)), x = pkg.xml(o.path); o.a.remove(); const left = new XMLSerializer().serializeToString(x); for (const id of ids) if (!left.includes(`"${id}"`)) { const r = pkg.rels(o.path).get(id); pkg.dropRel(o.path, id); if (r && !r.external && /charts\//.test(r.target)) pkg.remove(r.target); else if (r && !r.external && r.type === 'image') { let used = false; for (const p of pkg.zip.entries.keys()) if (/\.rels$/.test(p) && p !== pkg.relFile(o.path)) { const t = pkg.docs.has(p) ? new XMLSerializer().serializeToString(pkg.docs.get(p)) : pkg.texts.get(p) || ''; if (t.includes(r.target.split('/').pop())) used = true; } if (!used) pkg.gone.add(r.target); } } pkg.touch(o.path); s.objects = null; }, { parts: true });

  // ---- from a block of cells to a chart ----
  // Looks at the cells and works out names, labels and values.
  DE.chartData = (s, g) => {
    const u = s.used(), r2 = Math.min(g.r2, u.r2), c2 = Math.min(g.c2, u.c2), cols = []; const cal = s.book.calc;
    for (let c = g.c1; c <= c2; c++) if (s.colW(c)) { const v = []; for (let r = g.r1; r <= r2; r++) v.push(cal.value(s, r, c)); if (v.some((x) => x !== null)) cols.push({ c, v }); }
    if (!cols.length) return null;
    const isNum = (x) => typeof x === 'number', head = cols.some((k) => typeof k.v[0] === 'string' && k.v.slice(1).some(isNum)) || (cols.every((k) => typeof k.v[0] === 'string' || k.v[0] === null) && cols.some((k) => k.v.slice(1).some(isNum)));
    const Q = DE.quoteSheet(s.name) + '!', a = head ? 1 : 0, ref = (c, from, to) => `${Q}$${DE.colName(c)}$${from + 1}` + (to > from ? `:$${DE.colName(c)}$${to + 1}` : '');
    const list = cols.map((k) => { const v = k.v.slice(a), n = v.filter(isNum).length, t = v.filter((x) => typeof x === 'string' && x !== '').length, st = s.book.styles.get(s.style(g.r1 + a, k.c)); return { c: k.c, name: head && k.v[0] !== null ? String(k.v[0]) : 'Column ' + DE.colName(k.c), nameRef: head && k.v[0] !== null ? ref(k.c, g.r1, g.r1) : null, v, f: ref(k.c, g.r1 + a, r2), num: n > t, date: st.date, fmt: st.fmt, whole: v.every((x) => x === null || (isNum(x) && Number.isInteger(x))) }; });
    return { head, list, r1: g.r1 + a, r2, Q };
  };
  DE.groupsOf = (d) => { // columns as groups, or one column of names with one of values
    const nums = d.list.filter((k) => k.num && !k.date), txt = d.list.filter((k) => !k.num); const lab = txt.find((k) => new Set(k.v.filter((x) => x !== null)).size < k.v.filter((x) => x !== null).length);
    if (nums.length === 1 && lab) { const m = new Map(); lab.v.forEach((x, i) => { const v = nums[0].v[i]; if (x === null || typeof v !== 'number') return; const k = String(x).trim(); if (!m.has(k)) m.set(k, []); m.get(k).push(v); }); return { groups: [...m].map(([name, v]) => ({ name, v })), long: true, value: nums[0].name, label: lab.name }; }
    return { groups: nums.map((k) => ({ name: k.name, v: k.v.filter((x) => typeof x === 'number'), all: k.v })), long: false };
  };
  DE.buildChart = (s, o) => {
    const g = DE.parseRange(o.range), d = g && DE.chartData(s, g); if (!d) throw new Error('Choose some cells with numbers first.');
    const sp = { type: o.type, title: o.title || '', xTitle: o.xTitle || '', yTitle: o.yTitle || '', size: +o.size || 12, legend: o.legend === 'none' ? null : o.legend, labels: o.labels, trend: o.trend ? 'linear' : null, stacked: o.stacked, markers: o.markers !== false, grid: o.grid !== false, y: { log: o.logY, min: o.min === '' || o.min == null ? null : +o.min, max: o.max === '' || o.max == null ? null : +o.max }, x: { log: o.logX }, made: o };
    const wrap = (k) => Object.assign(k.v.map((x) => (typeof x === 'number' ? x : null)), { f: k.f, fmt: k.fmt });
    if (o.type === 'groups') {
      const G = DE.groupsOf(d).groups.filter((q) => q.v.length); if (!G.length) throw new Error('This chart needs one column of numbers for each group.');
      const st = DE.stat, m = G.map((q) => st.mean(q.v)), e = G.map((q) => { const n = q.v.length, sd = n > 1 ? Math.sqrt(st.variance(q.v)) : 0; return o.error === 'sd' ? sd : o.error === 'ci' ? (n > 1 ? (st.tInv2(0.05, n - 1) * sd) / Math.sqrt(n) : 0) : o.error === 'none' ? 0 : sd / Math.sqrt(n); });
      Object.assign(sp, { type: 'bar', gap: 70, legend: null, series: [{ name: 'Mean', cats: G.map((q) => q.name), vals: m, err: o.error === 'none' ? null : e, colors: G.map((_, i) => o.colors ? o.colors[i % o.colors.length] : DE.CHART_COLORS[i % 8]) }], dots: o.dots === false ? null : G.map((q) => q.v) }); return sp;
    }
    const nums = d.list.filter((k) => k.num);
    if (o.type === 'scatter') { const xs = nums[0], ys = nums.slice(1); if (!ys.length) { sp.series = [{ name: xs.name, nameRef: xs.nameRef, xs: Object.assign(xs.v.map((_, i) => i + 1), {}), vals: wrap(xs) }]; } else sp.series = ys.map((k) => ({ name: k.name, nameRef: k.nameRef, xs: wrap(xs), vals: wrap(k), joined: o.joined })); if (!sp.xTitle && o.auto !== false) sp.xTitle = xs.name; if (!sp.yTitle && ys.length === 1 && o.auto !== false) sp.yTitle = ys[0].name; } else {
      let lab = d.list.find((k) => !k.num) || (nums.length > 1 && (d.list[0].date || (d.list[0] === nums[0] && /^(year|day|time|date|hour|week|month|age|no\.?|id)\b/i.test(nums[0].name))) ? d.list[0] : null); let ys = nums.filter((k) => k !== lab); if (!ys.length) { ys = nums; lab = null; } if (!ys.length) throw new Error('There are no numbers in the chosen cells.');
      const cats = lab ? Object.assign(lab.v.map((x) => (x === null ? '' : typeof x === 'number' ? DE.formatValue(x, lab.fmt).text : String(x))), { f: lab.f }) : null;
      sp.series = (o.type === 'pie' || o.type === 'doughnut' ? ys.slice(0, 1) : ys).map((k) => ({ name: k.name, nameRef: k.nameRef, cats, vals: wrap(k) }));
    }
    if (o.colors) sp.series.forEach((k, i) => { k.color = o.colors[i % o.colors.length]; });
    return sp;
  };
})();
