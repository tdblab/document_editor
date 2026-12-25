// Every change to a workbook goes through here, so that it can be undone and so that formulas stay correct.
(function () {
  const DE = window.DE, { MAXR, MAXC, xKid: kid, xKids: kids, NS } = DE;
  const inside = (g, r, c) => r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2;

  class Ops {
    constructor(book, on) { this.book = book; this.on = on; this.undoList = []; this.redoList = []; this.step = 0; this.savedAt = 0; }
    get dirty() { return this.step !== this.savedAt; }
    saved() { this.savedAt = this.step; }
    push(e) { e.id = ++this.ids || (this.ids = 1); this.undoList.push(e); if (this.undoList.length > 200) this.undoList.shift(); this.redoList.length = 0; this.last = e.id; this.step = e.id; }
    undo() { const e = this.undoList.pop(); if (!e) return false; e.undo(); this.redoList.push(e); const p = this.undoList[this.undoList.length - 1]; this.step = p ? p.id : 0; this.on(e); return true; }
    redo() { const e = this.redoList.pop(); if (!e) return false; e.redo(); this.undoList.push(e); this.step = e.id; this.on(e); return true; }

    // ---- changing cells ----
    // "fn" receives a writer. Everything it writes becomes one undo step.
    cells(label, s, fn, sel) {
      const old = new Map(), calc = this.book.calc, touched = [];
      const keep = (r, c) => { const k = r * MAXC + c; if (old.has(k)) return; const f = s.F.get(k), d = s.data[c]; old.set(k, { v: d ? d.v[r] : undefined, st: d ? d.s[r] : undefined, x: d && d.x ? d.x[r] : undefined, f: f ? snapF(f) : null, ex: s.extra.get(k) }); };
      const w = {
        value: (r, c, v) => { if (r >= MAXR || c >= MAXC || r < 0 || c < 0) return; const own = s.owner.get(r * MAXC + c); if (own) { if (own.typed) { /* clears the way: the block will report that it is blocked */ s.owner.delete(r * MAXC + c); if (v == null) { touched.push([own.s, own.r, own.c]); return; } } else throw new Error('This cell is part of a block formula. Change the first cell of the block instead.'); } keep(r, c); calc.drop(s, r, c); s.extra.delete(r * MAXC + c); s.put(r, c, v); touched.push([s, r, c]); },
        formula: (r, c, text, o = {}) => { if (r >= MAXR || c >= MAXC || r < 0 || c < 0) return; w.value(r, c, null); keep(r, c); const f = calc.add(s, r, c, text, { arr: true, typed: true, ...o }); touched.push([s, r, c]); return f; },
        style: (r, c, i) => { keep(r, c); s.setStyle(r, c, i); },
        change: (r, c, ch) => { const i = s.style(r, c), j = this.book.styles.change(i, ch); if (j !== i) w.style(r, c, j); },
        raw: (r, c, x) => { const d = s.col(c); if (!d.x) d.x = []; d.x[r] = x; },
      };
      let res;
      try { res = fn(w); } catch (e) { this.put(s, old); throw e; }
      if (!old.size && !touched.length) return res;
      this.book.markEdited(s);
      const after = () => { const n = new Map(); for (const k of old.keys()) { const r = Math.floor(k / MAXC), c = k % MAXC, f = s.F.get(k), d = s.data[c]; n.set(k, { v: d ? d.v[r] : undefined, st: d ? d.s[r] : undefined, x: d && d.x ? d.x[r] : undefined, f: f ? snapF(f) : null, ex: s.extra.get(k) }); } return n; };
      const next = after(); calc.changed(touched);
      const where = touched.length > 200000 ? null : touched.map(([q, r, c]) => [q, r, c]);
      this.push({ label, sheet: s, sel, undo: () => { this.put(s, old); this.book.markEdited(s); calc.changed(where || [...old.keys()].map((k) => [s, Math.floor(k / MAXC), k % MAXC])); }, redo: () => { this.put(s, next); this.book.markEdited(s); calc.changed(where || [...old.keys()].map((k) => [s, Math.floor(k / MAXC), k % MAXC])); } });
      this.on();
      return res;
    }
    put(s, m) { const calc = this.book.calc; for (const [k, o] of m) { const r = Math.floor(k / MAXC), c = k % MAXC, d = s.col(c); const f = s.F.get(k); if (f) { if (f.spread) for (const q of f.spread) if (s.owner.get(q) === f) { s.owner.delete(q); s.put(Math.floor(q / MAXC), q % MAXC, null); } calc.drop(s, r, c); } if (o.v === undefined) { if (r < d.v.length) d.v[r] = undefined; } else { d.v[r] = o.v; if (r >= s.rows) s.rows = r + 1; if (c >= s.cols) s.cols = c + 1; } if (o.st === undefined) { if (r < d.s.length) d.s[r] = undefined; } else d.s[r] = o.st; if (o.x !== undefined) { if (!d.x) d.x = []; d.x[r] = o.x; } else if (d.x && r < d.x.length) d.x[r] = undefined; if (o.ex) s.extra.set(k, o.ex); else s.extra.delete(k); if (o.f) { const g = calc.add(s, r, c, o.f.text, o.f); if (o.f.keep) { g.keep = o.f.keep; calc.unlink(g); g.ast = null; } g.cm = o.f.cm; } } }

    // ---- changes to rows, columns, sheets and everything else ----
    // Takes a picture of the affected parts before and after.
    shape(label, s, fn, o = {}) {
      const a = this.shot(s, o); let r;
      try { r = fn(); } catch (e) { this.restore(a); throw e; }
      this.book.markEdited(s);
      if (o.cells) { this.book.calc.relink(); if (this.count() < 150000) this.book.calc.all(); }
      const b = this.shot(s, o);
      this.push({ label, sheet: s, undo: () => { this.restore(a); this.book.markEdited(s); }, redo: () => { this.restore(b); this.book.markEdited(s); } });
      this.on(); return r;
    }
    count() { return this.book.sheets.reduce((n, s) => n + s.F.size, 0); }
    shot(s, o) {
      const z = { s, o, rowInfo: new Map([...s.rowInfo].map(([k, v]) => [k, { ...v }])), colInfo: s.colInfo.map((x) => (x ? { ...x } : x)), merges: s.merges.map((m) => ({ ...m })), freeze: { ...s.freeze }, grid: s.grid, skel: s.skel.cloneNode(true), filter: s.filter ? { ...s.filter, cols: new Map(s.filter.cols) } : null };
      if (o.cells) {
        z.data = s.data.map((d) => ({ v: d.v.slice(), s: d.s.slice(), x: d.x && d.x.slice() })); z.dim = [s.rows, s.cols]; z.extra = new Map(s.extra); z.links = new Map(s.links); z.notes = new Map(s.notes); z.F = this.book.sheets.map((q) => [...q.F.values()].map(snapF)); z.own = this.book.sheets.map((q) => q.edited);
        z.names = [...this.book.calc.names.values()].map((n) => [n, n.text]);
      }
      if (o.cells || o.parts) { const pkg = this.book.pkg; z.parts = new Map(); for (const p of new Set([...pkg.docs.keys(), ...pkg.texts.keys()])) if (/tables\/|drawings\/|charts\/chart|comments|threadedComments|worksheets\/_rels|Content_Types/i.test(p) || p === pkg.main || (o.parts && /workbook\.xml\.rels$/.test(p))) { const x = pkg.xml(p); if (x) z.parts.set(p, x.cloneNode(true)); } z.gone = new Set(pkg.gone); }
      return z;
    }
    restore(z) {
      const s = z.s, b = this.book;
      s.rowInfo = new Map([...z.rowInfo].map(([k, v]) => [k, { ...v }])); s.colInfo = z.colInfo.map((x) => (x ? { ...x } : x)); s.merges = z.merges.map((m) => ({ ...m })); s.mIndex = null; s.freeze = { ...z.freeze }; s.grid = z.grid; s.skel = z.skel.cloneNode(true); s.colsDirty = s.mergeDirty = s.viewDirty = true; s.cf = null; s.geo = null; s.filter = z.filter ? { ...z.filter, cols: new Map(z.filter.cols) } : null;
      if (z.parts) { for (const [p, x] of z.parts) { b.pkg.docs.set(p, x.cloneNode(true)); b.pkg.texts.delete(p); b.pkg.touch(p); } b.pkg.relMaps.clear(); b.pkg.gone = new Set(z.gone); b.wb = b.pkg.xml(b.pkg.main); for (const q of b.sheets) q.objects = null; }
      if (z.data) {
        s.data = z.data.map((d) => ({ v: d.v.slice(), s: d.s.slice(), x: d.x && d.x.slice() })); [s.rows, s.cols] = z.dim; s.extra = new Map(z.extra); s.links = new Map(z.links); s.notes = new Map(z.notes);
        z.names.forEach(([n, t]) => { b.calc.setName(n.name, t, n.sheetId).el = n.el; });
        b.sheets.forEach((q, i) => { if (!z.F[i]) return; q.F.clear(); q.owner.clear(); for (const f of z.F[i]) { const g = b.calc.add(q, f.r, f.c, f.text, f); if (f.keep) { g.keep = f.keep; g.ast = null; } g.cm = f.cm; if (f.ref && (f.ref.r2 > f.ref.r1 || f.ref.c2 > f.ref.c1)) { g.spread = []; for (let r = f.ref.r1; r <= f.ref.r2; r++) for (let c = f.ref.c1; c <= f.ref.c2; c++) if (r !== f.r || c !== f.c) { g.spread.push(r * MAXC + c); q.owner.set(r * MAXC + c, g); } } } });
        for (const q of b.sheets) for (const k of [...b.calc.tables.keys()]) if (b.calc.tables.get(k).s === q) b.calc.tables.delete(k); for (const q of b.sheets) if (!q.dead) b.readTables(q);
        b.calc.relink(); if (this.count() < 150000) b.calc.all();
      }
    }

    // Moves a range when rows or columns are added (n > 0) or removed (n < 0) at position "at".
    static move(g, axis, at, n) {
      const [a, b] = axis === 'r' ? ['r1', 'r2'] : ['c1', 'c2'], max = axis === 'r' ? MAXR : MAXC, o = { ...g };
      if (n > 0) { if (o[a] >= at) o[a] += n; if (o[b] >= at && !(o[b] === max - 1)) o[b] += n; if (o[a] >= max) return null; o[b] = Math.min(o[b], max - 1); return o; }
      const k = -n, end = at + k; if (o[a] >= at && o[b] < end) return null;
      if (o[a] >= end) o[a] -= k; else if (o[a] >= at) o[a] = at;
      if (o[b] >= end) { if (o[b] !== max - 1 || o[a] !== 0) o[b] -= k; } else if (o[b] >= at) o[b] = at - 1;
      return o;
    }
    lines(s, axis, at, n) {
      const book = this.book, calc = book.calc, max = axis === 'r' ? MAXR : MAXC;
      if (n > 0) { const u = s.used(); if ((axis === 'r' ? u.r2 : u.c2) + n >= max) throw new Error('There is no room left on this sheet.'); }
      for (const f of s.F.values()) if (f.arr && !f.typed && f.ref && (axis === 'r' ? f.ref.r1 < at + (n < 0 ? -n : 0) && f.ref.r2 >= at && !(n < 0 && f.ref.r1 >= at && f.ref.r2 < at - n) && f.ref.r1 !== f.ref.r2 && !(n > 0 && f.ref.r1 >= at) : f.ref.c1 < at + (n < 0 ? -n : 0) && f.ref.c2 >= at && !(n < 0 && f.ref.c1 >= at && f.ref.c2 < at - n) && f.ref.c1 !== f.ref.c2 && !(n > 0 && f.ref.c1 >= at))) throw new Error('A block formula crosses this place, so it cannot be split.');
      return this.shape(n > 0 ? 'Insert' : 'Delete', s, () => {
        const mv = (g) => Ops.move(g, axis, at, n), pos = (r, c) => { const g = mv({ r1: r, c1: c, r2: r, c2: c }); return g ? [g.r1, g.c1] : null; };
        // Formulas everywhere
        const fix = (text, home) => DE.mapRefs(text, (g, sh) => { if (sh ? sh.toLowerCase() !== s.name.toLowerCase() : home !== s) return g; const m = mv({ r1: g.a.r, c1: g.a.c, r2: g.b.r, c2: g.b.c }); return m ? { ...g, a: { ...g.a, r: m.r1, c: m.c1 }, b: { ...g.b, r: m.r2, c: m.c2 } } : null; });
        for (const q of book.sheets) { const list = [...q.F.values()]; if (q !== s) { let hit = false; for (const f of list) { if (f.keep) continue; const t = fix(f.text, q); if (t !== f.text) { hit = true; f.text = t; try { f.ast = DE.parseFormula(t); } catch (e) { f.ast = null; } } } if (hit) book.markEdited(q); continue; }
          // Spread results are put back by the formula that owns them.
          for (const f of list) if (f.spread && f.typed) for (const k of f.spread) q.put(Math.floor(k / MAXC), k % MAXC, null);
          q.F = new Map(); q.owner = new Map();
          for (const f of list) { const p = pos(f.r, f.c); if (!p) continue; f.text = f.keep ? f.text : fix(f.text, q); f.r = p[0]; f.c = p[1]; if (f.ref) f.ref = mv(f.ref); if (f.keep && f.ref) f.keep = f.keep.replace(/ref="[^"]*"/, `ref="${DE.rangeName(f.ref)}"`); if (!f.keep) try { f.ast = DE.parseFormula(f.text); } catch (e) { f.ast = null; } f.spread = null; q.F.set(f.r * MAXC + f.c, f); if (f.arr && !f.typed && f.ref) { f.spread = []; for (let r = f.ref.r1; r <= f.ref.r2; r++) for (let c = f.ref.c1; c <= f.ref.c2; c++) if (r !== f.r || c !== f.c) { f.spread.push(r * MAXC + c); q.owner.set(r * MAXC + c, f); } } }
        }
        for (const nm of calc.names.values()) { const t = fix(nm.text, null); if (t !== nm.text) { calc.setName(nm.name, t, nm.sheetId).el = nm.el; if (nm.el) nm.el.textContent = t; book.pkg.touch(book.pkg.main); } }
        // The cells themselves
        if (axis === 'r') { for (const d of s.data) if (d) for (const l of [d.v, d.s, d.x]) if (l && l.length > at) { if (n > 0) { const tail = l.splice(at); for (let i = 0; i < n; i++) l.push(undefined); for (const v of tail) l.push(v); } else l.splice(at, -n); } if (n > 0 && at > 0) s.data.forEach((d) => { if (d) for (let i = 0; i < n; i++) if (d.s[at - 1] !== undefined) d.s[at + i] = d.s[at - 1]; }); } else { for (let i = 0; i < s.data.length; i++) if (!s.data[i]) s.data[i] = { v: [], s: [], x: null }; if (n > 0) { while (s.data.length < at) s.data.push({ v: [], s: [], x: null }); const like = at > 0 && s.data[at - 1]; s.data.splice(at, 0, ...Array.from({ length: n }, () => ({ v: [], s: like ? like.s.slice() : [], x: null }))); } else s.data.splice(at, -n); }
        s.rows = 0; s.cols = s.data.length; s.data.forEach((d) => { s.rows = Math.max(s.rows, d.v.length, d.s.length); });
        const remap = (m) => { const o = new Map(); for (const [k, v] of m) { const p = pos(Math.floor(k / MAXC), k % MAXC); if (p) o.set(p[0] * MAXC + p[1], v); } return o; };
        s.extra = remap(s.extra); s.links = remap(s.links); s.notes = remap(s.notes);
        if (axis === 'r') { const o = new Map(); for (const [r, v] of s.rowInfo) { const p = pos(r, 0); if (p) o.set(p[0], v); } s.rowInfo = o; } else { const o = []; s.colInfo.forEach((v, c) => { const p = v && pos(0, c); if (p) o[p[1]] = v; }); if (n > 0 && at > 0 && s.colInfo[at - 1]) for (let i = 0; i < n; i++) o[at + i] = { ...s.colInfo[at - 1], hidden: false }; s.colInfo = o; s.colsDirty = true; }
        s.merges = s.merges.map(mv).filter((g) => g && (g.r1 !== g.r2 || g.c1 !== g.c2)); s.mIndex = null; s.mergeDirty = true;
        const fz = axis === 'r' ? 'r' : 'c'; if (s.freeze[fz] > at) { s.freeze[fz] = Math.max(at, s.freeze[fz] + n); s.viewDirty = true; }
        if (s.filter) { const g = mv(s.filter); if (!g) s.filter = null; else { if (axis === 'c') { const m = new Map(); for (const [c, v] of s.filter.cols) { const p = pos(0, c); if (p) m.set(p[1], v); } s.filter.cols = m; } Object.assign(s.filter, g); } }
        this.fixXml(s, mv, (t) => fix(t, s), axis, at, n);
        this.fixParts(s, mv, fix, axis, at, n);
        s.cf = null; s.geo = null; for (const q of book.sheets) q.objects = null;
      }, { cells: true });
    }
    // References kept in the sheet file: conditional formats, checks, links and so on.
    fixXml(s, mv, fix) {
      const shift = (v) => v.split(/\s+/).map((x) => { const g = DE.parseRange(x); const m = g && mv(g); return m ? DE.rangeName(m) : null; }).filter(Boolean).join(' ');
      for (const e of [...s.skel.getElementsByTagName('*')]) {
        for (const a of ['sqref', 'ref']) if (e.hasAttribute(a) && !['mergeCell', 'dimension'].includes(e.localName)) { const v = shift(e.getAttribute(a)); if (v) e.setAttribute(a, v); else if (!['selection'].includes(e.localName)) { const p = e.parentNode; e.remove(); if (p && p.localName && !p.firstElementChild && ['hyperlinks', 'dataValidations', 'ignoredErrors', 'protectedRanges'].includes(p.localName)) p.remove(); else if (p && p.hasAttribute && p.hasAttribute('count')) p.setAttribute('count', kids(p).length); } }
        if (e.localName === 'sqref' && e.textContent) { const v = shift(e.textContent.trim()); if (v) e.textContent = v; else if (e.parentNode) e.parentNode.remove(); }
        if (['formula', 'formula1', 'formula2', 'f'].includes(e.localName) && !e.firstElementChild && e.textContent) e.textContent = fix(e.textContent);
      }
    }
    fixParts(s, mv, fix, axis, at, n) {
      const pkg = this.book.pkg;
      const shiftIn = (path) => { const x = pkg.xml(path); if (!x) return null; pkg.touch(path); return x; };
      for (const [id, r] of [...pkg.rels(s.path)]) {
        if (!pkg.has(r.target)) continue;
        if (r.type === 'comments' || r.type === 'threadedComment') { const x = shiftIn(r.target); for (const e of [...x.getElementsByTagName('*')]) if (e.hasAttribute('ref')) { const g = DE.parseRange(e.getAttribute('ref')), m = g && mv(g); if (m) e.setAttribute('ref', DE.rangeName(m)); else e.remove(); } } else if (r.type === 'vmlDrawing') { const x = shiftIn(r.target); for (const e of [...x.getElementsByTagName('*')]) if (e.localName === 'Row' || e.localName === 'Column') { const v = +e.textContent, g = mv(e.localName === 'Row' ? { r1: v, r2: v, c1: axis === 'c' ? -1 : 0, c2: axis === 'c' ? -1 : 0 } : { c1: v, c2: v, r1: axis === 'r' ? -1 : 0, r2: axis === 'r' ? -1 : 0 }); if (g) e.textContent = e.localName === 'Row' ? (axis === 'r' ? g.r1 : v) : axis === 'c' ? g.c1 : v; } } else if (r.type === 'drawing') { const x = shiftIn(r.target); for (const e of x.getElementsByTagName('*')) if (e.localName === 'from' || e.localName === 'to') { const k = kid(e, axis === 'r' ? 'row' : 'col'), v = +k.textContent, g = mv(axis === 'r' ? { r1: v, r2: v, c1: 0, c2: 0 } : { c1: v, c2: v, r1: 0, r2: 0 }); k.textContent = g ? (axis === 'r' ? g.r1 : g.c1) : at; } } else if (r.type === 'table') {
          const x = shiftIn(r.target), e = x.documentElement, g = DE.parseRange(e.getAttribute('ref')), m = mv(g);
          if (!m) { pkg.dropRel(s.path, id); pkg.remove(r.target); for (const tp of [...s.skel.getElementsByTagName('*')]) if (tp.localName === 'tablePart' && tp.getAttributeNS(NS.R, 'id') === id) { const pa = tp.parentNode; tp.remove(); if (!kids(pa).length) pa.remove(); else pa.setAttribute('count', kids(pa).length); } this.book.calc.tables.delete((e.getAttribute('displayName') || '').toLowerCase()); continue; }
          e.setAttribute('ref', DE.rangeName(m)); for (const f of e.getElementsByTagName('*')) { if (f.localName === 'autoFilter' || f.localName === 'sortState' || f.localName === 'sortCondition') { const q = DE.parseRange(f.getAttribute('ref') || ''), w = q && mv(q); if (w) f.setAttribute('ref', DE.rangeName(w)); } if (f.localName === 'calculatedColumnFormula' || f.localName === 'totalsRowFormula') f.textContent = fix(f.textContent, s); }
          if (axis === 'r' && n < 0 && g.r1 >= at && g.r1 < at - n && e.getAttribute('headerRowCount') !== '0') e.setAttribute('headerRowCount', 0);
          if (axis === 'c') {
            const tc = kid(e, 'tableColumns'), l = kids(tc);
            if (n < 0) l.forEach((q, i) => { const c = g.c1 + i; if (c >= at && c < at - n) q.remove(); });
            else if (at > g.c1 && at <= g.c2) { const names = new Set(l.map((q) => q.getAttribute('name').toLowerCase())); let top = Math.max(...l.map((q) => +q.getAttribute('id'))); for (let i = 0; i < n; i++) { let k = 1; while (names.has('column' + k)) k++; names.add('column' + k); const q = x.createElementNS(NS.S, 'tableColumn'); q.setAttribute('id', ++top); q.setAttribute('name', 'Column' + k); tc.insertBefore(q, l[at - g.c1] || null); if (e.getAttribute('headerRowCount') !== '0') s.put(m.r1, at + i, 'Column' + k); } }
            tc.setAttribute('count', kids(tc).length);
          }
        }
      }
      for (const k of [...this.book.calc.tables.keys()]) if (this.book.calc.tables.get(k).s === s) this.book.calc.tables.delete(k);
      this.book.readTables(s);
      for (const p of new Set([...pkg.docs.keys(), ...pkg.texts.keys()])) if (/charts\/chart[^/]*\.xml$/i.test(p)) { const x = pkg.xml(p); let hit = false; for (const e of x.getElementsByTagNameNS(NS.CH, 'f')) { const t = fix(e.textContent, null); if (t !== e.textContent) { e.textContent = t; hit = true; } } if (hit) pkg.touch(p); } else if (/pivotCacheDefinition\d*\.xml$/i.test(p)) { const x = pkg.xml(p); for (const e of x.getElementsByTagNameNS(NS.S, 'worksheetSource')) if (e.getAttribute('sheet') === s.name && e.getAttribute('ref')) { const m = mv(DE.parseRange(e.getAttribute('ref'))); if (m) { e.setAttribute('ref', DE.rangeName(m)); pkg.touch(p); } } }
    }

    // ---- sheets ----
    renameSheet(s, name) {
      name = name.trim();
      if (!name || name.length > 31 || /[\\/?*[\]:]/.test(name) || /^'|'$/.test(name)) throw new Error('A sheet name can have up to 31 characters, without \\ / ? * [ ] or :');
      if (this.book.sheets.some((q) => q !== s && q.name.toLowerCase() === name.toLowerCase())) throw new Error('Another sheet already has this name.');
      const old = s.name; if (old === name) return;
      const go = (from, to) => { const b = this.book, sw = (t) => DE.mapRefs(t, (g) => g, (n, v) => (n.toLowerCase() === from.toLowerCase() ? DE.quoteSheet(to) + '!' : v)); s.name = to; s.el.setAttribute('name', to); b.pkg.touch(b.pkg.main); for (const q of b.sheets) { let hit = false; for (const f of q.F.values()) { const t = f.keep ? f.text : sw(f.text); if (t !== f.text) { f.text = t; try { f.ast = DE.parseFormula(t); } catch (e) { f.ast = null; } hit = true; } } if (hit) b.markEdited(q); if (!q.dead) for (const e of q.skel.getElementsByTagName('*')) if (['formula', 'formula1', 'formula2', 'f'].includes(e.localName) && !e.firstElementChild && e.textContent.includes('!')) { const t = sw(e.textContent); if (t !== e.textContent) { e.textContent = t; b.markEdited(q); } } } for (const n of b.calc.names.values()) { const t = sw(n.text); if (t !== n.text) { b.calc.setName(n.name, t, n.sheetId).el = n.el; if (n.el) n.el.textContent = t; } } for (const p of new Set([...b.pkg.docs.keys(), ...b.pkg.texts.keys()])) if (/charts\/chart[^/]*\.xml$/i.test(p)) for (const e of b.pkg.xml(p).getElementsByTagNameNS(NS.CH, 'f')) { const t = sw(e.textContent); if (t !== e.textContent) { e.textContent = t; b.pkg.touch(p); } } b.calc.relink(); };
      go(old, name); this.push({ label: 'Rename', sheet: s, undo: () => go(name, old), redo: () => go(old, name) }); this.on();
    }
    addSheet(at, copy) {
      const b = this.book, pkg = b.pkg; let n = 1; const has = (x) => b.sheets.some((q) => q.name.toLowerCase() === x.toLowerCase());
      let name = copy ? copy.name.slice(0, 26) + ' (2)' : 'Sheet1'; while (has(name)) name = copy ? copy.name.slice(0, 26) + ` (${++n + 1})` : 'Sheet' + ++n;
      const path = pkg.free('xl/worksheets/sheet', '.xml'), s = new DE.Sheet(b, name), D = b.wb;
      s.kind = 'worksheet'; s.path = path; s.px = ''; s.F = new Map(); s.tables = []; s.notes = new Map(); s.sel = { r: 0, c: 0 };
      if (copy) { s.skel = copy.skel.cloneNode(true); for (const e of [...s.skel.getElementsByTagName('*')]) if (['drawing', 'legacyDrawing', 'legacyDrawingHF', 'tableParts', 'picture', 'oleObjects', 'controls', 'pivotTableDefinition'].includes(e.localName)) e.remove(); for (const e of [...s.skel.getElementsByTagName('*')]) if (e.localName === 'hyperlink' && e.hasAttributeNS(NS.R, 'id')) e.remove(); else if (e.localName === 'pageSetup') e.removeAttributeNS(NS.R, 'id'); s.px = copy.px; s.data = copy.data.map((d) => d && { v: d.v.slice(), s: d.s.slice(), x: d.x && d.x.slice() }); s.rows = copy.rows; s.cols = copy.cols; s.rowInfo = new Map([...copy.rowInfo].map(([k, v]) => [k, { ...v }])); s.colInfo = copy.colInfo.map((x) => x && { ...x }); s.merges = copy.merges.map((m) => ({ ...m })); s.freeze = { ...copy.freeze }; s.grid = copy.grid; s.defW = copy.defW; s.defH = copy.defH; } else s.skel = DE.parseXml(`<worksheet xmlns="${NS.S}" xmlns:r="${NS.R}"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData/></worksheet>`);
      pkg.set(path, '<worksheet xmlns="' + NS.S + '"/>'); pkg.touched.delete(path); pkg.addType(path, 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml');
      const rid = pkg.addRel(pkg.main, 'worksheet', path), e = D.createElementNS(NS.S, (b.wb.documentElement.prefix ? b.wb.documentElement.prefix + ':' : '') + 'sheet'); e.setAttribute('name', name); e.setAttribute('sheetId', Math.max(0, ...b.sheets.map((q) => +q.el.getAttribute('sheetId') || 0)) + 1); e.setAttributeNS(NS.R, 'r:id', rid); s.el = e;
      const put = () => { b.sheets.splice(at, 0, s); this.order(); b.markEdited(s); }; put();
      if (copy) for (const f of copy.F.values()) { const g = b.calc.add(s, f.r, f.c, f.text, { arr: f.arr, ref: f.ref && { ...f.ref }, typed: f.typed }); g.keep = f.keep; if (f.spread) { g.spread = f.spread.slice(); f.spread.forEach((k) => s.owner.set(k, g)); } }
      b.calc.relink(); const off = () => { b.sheets.splice(b.sheets.indexOf(s), 1); this.order(); b.calc.relink(); };
      pkg.gone.delete(path); this.push({ label: 'Add sheet', sheet: s, undo: () => { off(); pkg.gone.add(path); }, redo: () => { pkg.gone.delete(path); put(); b.calc.relink(); } }); this.on(); return s;
    }
    deleteSheet(s) {
      const b = this.book, at = b.sheets.indexOf(s); if (b.sheets.filter((q) => q.state === 'visible' && !q.dead).length < 2) throw new Error('A workbook needs at least one visible sheet.');
      const files = [s.path, ...[...b.pkg.rels(s.path).values()].filter((r) => ['comments', 'vmlDrawing', 'drawing', 'table', 'threadedComment'].includes(r.type)).map((r) => r.target)], ct = b.pkg.xml('[Content_Types].xml'), had = kids(ct.documentElement).filter((e) => files.some((f) => e.getAttribute('PartName') === '/' + f)), rid = s.el.getAttributeNS(NS.R, 'id'), rx = b.pkg.xml(b.pkg.relFile(b.pkg.main)), rel = kids(rx.documentElement).find((e) => e.getAttribute('Id') === rid), info = b.pkg.rels(b.pkg.main).get(rid);
      const off = () => { b.sheets.splice(at, 1); this.order(); had.forEach((e) => e.remove()); if (rel) rel.remove(); b.pkg.rels(b.pkg.main).delete(rid); files.forEach((f) => { b.pkg.gone.add(f); b.pkg.gone.add(b.pkg.relFile(f)); }); b.pkg.touch('[Content_Types].xml'); b.pkg.touch(b.pkg.relFile(b.pkg.main)); b.calc.relink(); b.calc.all(); };
      const back = () => { b.sheets.splice(at, 0, s); this.order(); ct.documentElement.append(...had); if (rel) rx.documentElement.append(rel); b.pkg.rels(b.pkg.main).set(rid, info); files.forEach((f) => { b.pkg.gone.delete(f); b.pkg.gone.delete(b.pkg.relFile(f)); }); b.calc.relink(); b.calc.all(); };
      off(); this.push({ label: 'Delete sheet', sheet: b.sheets[Math.max(0, at - 1)], undo: back, redo: off }); this.on();
    }
    moveSheet(s, to) { const b = this.book, from = b.sheets.indexOf(s); if (to === from || to < 0 || to >= b.sheets.length) return; const go = (i, j) => { b.sheets.splice(j, 0, ...b.sheets.splice(i, 1)); this.order(); }; go(from, to); this.push({ label: 'Move sheet', sheet: s, undo: () => go(to, from), redo: () => go(from, to) }); this.on(); }
    showSheet(s, state) { const go = (v) => { s.state = v; if (v === 'visible') s.el.removeAttribute('state'); else s.el.setAttribute('state', v); this.book.pkg.touch(this.book.pkg.main); }, old = s.state; if (state !== 'visible' && this.book.sheets.filter((q) => q.state === 'visible' && !q.dead).length < 2) throw new Error('A workbook needs at least one visible sheet.'); go(state); this.push({ label: 'Hide sheet', sheet: s, undo: () => go(old), redo: () => go(state) }); this.on(); }
    // Keeps the workbook's own list of sheets, and names tied to a sheet, in step with the tabs.
    order() { const b = this.book, l = kid(b.wb.documentElement, 'sheets'); const names = [...b.calc.names.values()].filter((n) => n.el && n.sheetId != null); l.textContent = ''; b.sheets.forEach((q) => l.append(q.el)); names.forEach((n) => { const i = b.sheets.findIndex((q) => q.id === n.sheetId); if (i >= 0) { n.el.setAttribute('localSheetId', i); if (!n.el.parentNode && n.home) n.home.append(n.el); } else { n.home = n.el.parentNode || n.home; n.el.remove(); } }); const v = kid(kid(b.wb.documentElement, 'bookViews'), 'workbookView'); if (v) { v.removeAttribute('firstSheet'); v.setAttribute('activeTab', Math.max(0, Math.min(b.sheets.length - 1, b.active || 0))); } b.pkg.touch(b.pkg.main); b.dirtyBook = true; }
  }
  const snapF = (f) => ({ r: f.r, c: f.c, text: f.text, arr: f.arr, typed: f.typed, ref: f.ref ? { ...f.ref } : null, keep: f.keep, cm: f.cm });
  Object.assign(DE, { Ops, inRange: inside });

  // What a person typed, turned into a value. Nothing is guessed: names such as MARCH1 or 1-2 stay text.
  DE.typedValue = (t, fmt) => {
    if (fmt === '@') return { v: t };
    if (t[0] === "'") return { v: t.slice(1), quote: true };
    const s = t.trim(); if (s === '') return { v: null };
    const v = DE.safeValue(s); if (v && typeof v === 'object') return { v: v.date, fmt: 'yyyy-mm-dd' };
    if (typeof v !== 'string') return { v };
    if (/^(true|false)$/i.test(s)) return { v: /^t/i.test(s) };
    let m = /^([-+]?)(\d{1,3}(?:,\d{3})+|\d+|\d*(?=\.\d))(\.\d+)?$/.exec(s); if (m && s.replace(/\D/g, '').length <= 15 && !/^[-+]?0\d/.test(s)) return { v: +s.replace(/,/g, ''), fmt: s.includes(',') ? (m[3] ? '#,##0.' + '0'.repeat(m[3].length - 1) : '#,##0') : null };
    m = /^([-+]?\d*\.?\d+)\s?%$/.exec(s); if (m) return { v: +(+m[1] / 100).toPrecision(15), fmt: m[1].includes('.') ? '0.00%' : '0%' };
    m = /^(-?)([$€£₹¥])\s?(\d{1,3}(?:,\d{3})*|\d+)(\.\d+)?$/.exec(s); if (m) return { v: +(m[1] + m[3].replace(/,/g, '') + (m[4] || '')), fmt: m[2] + '#,##0' + (m[4] ? '.00' : '') };
    if (/\d{4}/.test(s) || /^\d{1,2}:\d{2}(:\d{2})?(\s*[ap]m)?$/i.test(s)) { const d = DE.parseDate(s); if (d != null) return { v: d, fmt: d < 1 ? (/[ap]m/i.test(s) ? 'h:mm AM/PM' : /:\d+:/.test(s) ? 'h:mm:ss' : 'h:mm') : /[A-Za-z]{3}/.test(s) ? 'd mmm yyyy' : (/^\d{4}/.test(s) ? 'yyyy-mm-dd' : DE.shortDate) + (d % 1 ? ' h:mm' : '') }; }
    if (/^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!)$/i.test(s)) return { v: DE.CX.err(s.toUpperCase()) };
    return { v: t };
  };
})();
