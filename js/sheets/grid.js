// Draws the cells on a canvas, so that even a million rows scroll smoothly, and handles mouse and keyboard.
(function () {
  const DE = window.DE, { MAXR, MAXC } = DE, { isErr } = DE.CX;
  const HEAD = 24, isRich = (v) => v !== null && typeof v === 'object' && v.t !== undefined;

  // Where each row and column starts.
  class Geo {
    constructor(s) {
      this.s = s; const rs = [...s.rowInfo.entries()].filter(([, k]) => k.hidden || k.h !== undefined).sort((a, b) => a[0] - b[0]);
      this.rk = new Int32Array(rs.length); this.rd = new Float64Array(rs.length + 1); let d = 0; rs.forEach(([r, k], i) => { this.rk[i] = r; d += (k.hidden ? 0 : k.h) - s.defH; this.rd[i + 1] = d; });
      const n = Math.max(s.colInfo.length, 1); this.cx = new Float64Array(n + 1); for (let c = 0; c < n; c++) this.cx[c + 1] = this.cx[c] + s.colW(c); this.cn = n;
    }
    y(r) { let lo = 0, hi = this.rk.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.rk[m] < r) lo = m + 1; else hi = m; } return r * this.s.defH + this.rd[lo]; }
    x(c) { return c <= this.cn ? this.cx[c] : this.cx[this.cn] + (c - this.cn) * this.s.defW; }
    row(y) { let lo = 0, hi = MAXR - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.y(m) <= y) lo = m; else hi = m - 1; } return lo; }
    col(x) { let lo = 0, hi = MAXC - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.x(m) <= x) lo = m; else hi = m - 1; } return lo; }
  }

  class Grid {
    constructor(host, hooks) {
      this.host = host; this.hooks = hooks; this.zoom = 1; this.sx = 0; this.sy = 0; this.sel = [{ r1: 0, c1: 0, r2: 0, c2: 0 }]; this.at = { r: 0, c: 0 }; this.marks = [];
      host.innerHTML = '<canvas></canvas><div class="sh-objs"><div class="sh-objs-in"></div></div><div class="sh-scroll" tabindex="-1"><div></div></div><textarea class="sh-edit" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Cell"></textarea><div class="sh-tip" hidden></div>';
      this.cv = host.children[0]; this.objs = host.children[1]; this.objsIn = this.objs.firstChild; this.sc = host.children[2]; this.pad = this.sc.firstChild; this.ed = host.children[3]; this.tip = host.children[4]; this.g = this.cv.getContext('2d', { alpha: false });
      this.sc.addEventListener('scroll', () => { if (this.quiet) { this.quiet = false; return; } this.sx = this.sc.scrollLeft / this.zoom; this.sy = (this.sc.scrollTop / this.zoom) * this.ratio; this.draw(); }, { passive: true });
      new ResizeObserver(() => this.resize()).observe(host);
      this.mouse(); this.colors();
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { this.colors(); this.draw(); });
    }
    colors() { const c = getComputedStyle(document.documentElement), v = (n) => c.getPropertyValue(n).trim(); this.th = { bar: v('--bar'), line: v('--line'), ink: v('--ink'), soft: v('--soft'), accent: v('--accent'), on: v('--on') }; }
    show(s) { this.s = s; this.geo(); const p = s.view || { sx: 0, sy: 0 }; this.sx = p.sx; this.sy = p.sy; this.resize(); this.place(); }
    geo() { this.G = this.s.geo = new Geo(this.s); const u = this.s.used(), r = Math.min(MAXR, Math.max(u.r2 + 60, 200)), c = Math.min(MAXC, Math.max(u.c2 + 12, 40)); this.maxR = Math.max(r, this.maxR && this.last === this.s ? this.maxR : 0); this.maxC = Math.max(c, this.maxC && this.last === this.s ? this.maxC : 0); this.last = this.s; this.span(); }
    span() { const z = this.zoom, h = (this.G.y(this.maxR) + 200) * z, w = (this.G.x(this.maxC) + 200) * z, top = 12e6; this.ratio = h > top ? h / top : 1; this.pad.style.height = Math.min(h, top) + 'px'; this.pad.style.width = w + 'px'; }
    resize() { const W = this.host.clientWidth, H = this.host.clientHeight, d = window.devicePixelRatio || 1; if (!W || !H) return; this.W = W; this.H = H; if (this.cv.width !== Math.round(W * d) || this.cv.height !== Math.round(H * d)) { this.cv.width = Math.round(W * d); this.cv.height = Math.round(H * d); this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px'; } if (this.s) { this.sync(); this.paint(); this.follow(); } }
    sync() { const t = (this.sy * this.zoom) / this.ratio, l = this.sx * this.zoom; if (Math.abs(this.sc.scrollTop - t) > 0.6 || Math.abs(this.sc.scrollLeft - l) > 0.6) { this.quiet = true; this.sc.scrollTop = t; this.sc.scrollLeft = l; } }
    headW() { return Math.max(38, 14 + String(Math.min(MAXR, this.lastRow || 100)).length * 8) ; }
    draw() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); this.follow(); }); }

    // ---- places on the screen ----
    frozen() { const f = this.s.freeze; return { x: this.G.x(f.c), y: this.G.y(f.r) }; }
    px(c) { const f = this.s.freeze, z = this.zoom, x = this.G.x(c); return this.hw + (c < f.c || (c === f.c && f.c && false) ? x : x - this.sx) * z; }
    py(r) { const f = this.s.freeze, z = this.zoom, y = this.G.y(r); return HEAD + (r < f.r ? y : y - this.sy) * z; }
    rect(g) { const x = this.px(g.c1), y = this.py(g.r1), z = this.zoom, f = this.s.freeze, x2 = g.c2 >= f.c && g.c1 < f.c ? Math.max(this.hw + this.frozen().x * z, this.px(g.c2 + 1)) : this.px(g.c1) + (this.G.x(g.c2 + 1) - this.G.x(g.c1)) * z, y2 = g.r2 >= f.r && g.r1 < f.r ? Math.max(HEAD + this.frozen().y * z, this.py(g.r2 + 1)) : this.py(g.r1) + (this.G.y(g.r2 + 1) - this.G.y(g.r1)) * z; return { x, y, w: x2 - x, h: y2 - y }; }
    cellAt(px, py) { const f = this.frozen(), z = this.zoom, x = (px - this.hw) / z, y = (py - HEAD) / z; return { c: this.G.col(Math.max(0, x < f.x ? x : x + this.sx)), r: this.G.row(Math.max(0, y < f.y ? y : y + this.sy)) }; }
    whole(r, c) { const m = this.s.mergeAt(r, c); return m || { r1: r, c1: c, r2: r, c2: c }; }

    // ---- drawing ----
    paint() {
      const { s, g, W, H } = this; if (!s || !W) return;
      const d = window.devicePixelRatio || 1, z = this.zoom, G = this.G, f = s.freeze, fz = this.frozen(), th = this.th;
      const r0 = Math.max(f.r, G.row(this.sy + fz.y)), c0 = Math.max(f.c, G.col(this.sx + fz.x));
      this.lastRow = G.row(this.sy + H / z) + 1; this.hw = Math.round(this.headW());
      const rows = [], cols = []; for (let r = 0; r < f.r; r++) if (s.rowH(r)) rows.push(r); for (let r = r0, y = this.py(r0); y < H && r < MAXR; r++) { const h = s.rowH(r); if (h) rows.push(r); y += h * z; } for (let c = 0; c < f.c; c++) if (s.colW(c)) cols.push(c); for (let c = c0, x = this.px(c0); x < W && c < MAXC; c++) { const w = s.colW(c); if (w) cols.push(c); x += w * z; }
      this.vis = { r0, c0, r1: rows[rows.length - 1], c1: cols[cols.length - 1] };
      g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      const fx = this.hw + fz.x * z, fy = HEAD + fz.y * z;
      const part = (rs, cs, x, y, w, h) => { if (!rs.length || !cs.length || w <= 0 || h <= 0) return; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); this.cells(rs, cs); g.restore(); };
      const rf = rows.filter((r) => r < f.r), rn = rows.filter((r) => r >= f.r), cf = cols.filter((c) => c < f.c), cn = cols.filter((c) => c >= f.c);
      part(rn, cn, fx, fy, W - fx, H - fy); part(rf, cn, fx, HEAD, W - fx, fy - HEAD); part(rn, cf, this.hw, fy, fx - this.hw, H - fy); part(rf, cf, this.hw, HEAD, fx - this.hw, fy - HEAD);
      if (f.r || f.c) { g.strokeStyle = '#7d8b85'; g.lineWidth = 1; g.beginPath(); if (f.r) { g.moveTo(this.hw, fy - 0.5); g.lineTo(W, fy - 0.5); } if (f.c) { g.moveTo(fx - 0.5, HEAD); g.lineTo(fx - 0.5, H); } g.stroke(); }
      this.selection(); 
      // Headers
      const full = (g1) => this.sel.some(g1); g.font = `12px ${getComputedStyle(document.body).fontFamily}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = th.bar; g.fillRect(0, 0, W, HEAD); g.fillRect(0, 0, this.hw, H); g.strokeStyle = th.line; g.lineWidth = 1;
      const hCols = (cs, x0) => { g.save(); g.beginPath(); g.rect(x0, 0, W, HEAD); g.clip(); for (const c of cs) { const x = this.px(c), w = s.colW(c) * z, on = full((q) => c >= q.c1 && c <= q.c2); if (on) { g.fillStyle = th.on; g.fillRect(x, 0, w, HEAD); } g.fillStyle = on ? th.ink : th.soft; g.fillText(DE.colName(c), x + w / 2, HEAD / 2 + 0.5); g.beginPath(); g.moveTo(Math.round(x + w) - 0.5, 0); g.lineTo(Math.round(x + w) - 0.5, HEAD); g.stroke(); if (s.colInfo[c + 1] && s.colInfo[c + 1].hidden) { g.fillStyle = th.accent; g.fillRect(x + w - 2, 4, 3, HEAD - 8); } if (s.filter && c >= s.filter.c1 && c <= s.filter.c2) { /* drawn with the cells */ } } g.restore(); };
      const hRows = (rs, y0) => { g.save(); g.beginPath(); g.rect(0, y0, this.hw, H); g.clip(); for (const r of rs) { const y = this.py(r), h = s.rowH(r) * z, on = full((q) => r >= q.r1 && r <= q.r2); if (on) { g.fillStyle = th.on; g.fillRect(0, y, this.hw, h); } g.fillStyle = on ? th.ink : s.filter && r > s.filter.r1 && r <= s.filter.r2 && s.filter.cols.size ? th.accent : th.soft; if (h > 9) g.fillText(String(r + 1), this.hw / 2, y + h / 2 + 0.5); g.beginPath(); g.moveTo(0, Math.round(y + h) - 0.5); g.lineTo(this.hw, Math.round(y + h) - 0.5); g.stroke(); if (s.hiddenRow(r + 1) === 1) { g.fillStyle = th.accent; g.fillRect(6, y + h - 2, this.hw - 12, 3); } } g.restore(); };
      hCols(cn, fx); hCols(cf, this.hw); hRows(rn, fy); hRows(rf, HEAD);
      g.fillStyle = th.bar; g.fillRect(0, 0, this.hw, HEAD); g.beginPath(); g.moveTo(this.hw - 0.5, 0); g.lineTo(this.hw - 0.5, H); g.moveTo(0, HEAD - 0.5); g.lineTo(W, HEAD - 0.5); g.stroke();
      s.view = { sx: this.sx, sy: this.sy };
      this.moveObjects(fx, fy);
    }
    look(r, c) { const { s } = this, st = s.book.styles.get(s.style(r, c)), cf = DE.condAt(s, r, c), tb = this.tableLook(r, c); let fill = st.fill, font = st.font, border = st.border; if (tb) { if (!fill) fill = tb.fill; if (tb.ink && !st.font.color) font = { ...font, color: tb.ink, bold: tb.bold || font.bold }; } if (cf) { if (cf.fill) fill = cf.fill; if (cf.font) font = { ...font, ...cf.font }; if (cf.scale && (!font.color || font.color === '000000') && fill) { const n = parseInt(fill, 16); if ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 125) font = { ...font, color: 'FFFFFF' }; } if (cf.border) border = { ...border, ...cf.border }; } return { st, cf, fill, font, border }; }
    // A light look for tables, in the workbook's own accent color.
    tableLook(r, c) { const l = this.s.tables; if (!l || !l.length) return null; for (const t of l) if (r >= t.r1 && r <= t.r2 && c >= t.c1 && c <= t.c2) { if (!t.style) return null; const m = /(Light|Medium|Dark)(\d+)/.exec(t.style); const th = this.s.book.styles.theme, n = m ? +m[2] : 2, ac = m && (n - 1) % 7 ? th[3 + ((n - 1) % 7)] : '404040'; const light = m && m[1] === 'Light' && n < 8; if (t.head && r === t.r1) return light ? { ink: DE.tint(ac, -0.25), bold: true } : { fill: ac, ink: 'FFFFFF', bold: true }; if (t.total && r === t.r2) return { bold: true, ink: '000000' }; return t.bands && (r - t.r1 - (t.head ? 1 : 0)) % 2 === 0 ? { fill: DE.tint(ac, 0.82) } : null; } return null; }
    cells(rows, cols) {
      const { s, g, G } = this, z = this.zoom, cache = [], done = new Set();
      const mg = s.merges.length > 0;
      // Fills
      for (const r of rows) { const y = this.py(r), h = s.rowH(r) * z; for (const c of cols) { let L, rc = null; if (mg) { const m = s.mergeAt(r, c); if (m) { const k = m.r1 * MAXC + m.c1; if (done.has(k)) { cache.push(null); continue; } done.add(k); L = this.look(m.r1, m.c1); rc = this.rect(m); L.m = m; cache.push(L); if (L.fill) { g.fillStyle = '#' + L.fill; } else g.fillStyle = '#fff'; g.fillRect(rc.x, rc.y, rc.w, rc.h); L.rc = rc; continue; } } L = this.look(r, c); cache.push(L); if (L.fill) { g.fillStyle = '#' + L.fill; g.fillRect(this.px(c), y, s.colW(c) * z + 0.5, h + 0.5); } } }
      // Grid lines
      if (s.grid) { g.strokeStyle = '#dfe4e1'; g.lineWidth = 1; g.beginPath(); let i = 0; for (const r of rows) { const y = Math.round(this.py(r) + s.rowH(r) * z) - 0.5; for (const c of cols) { const L = cache[i++], x = this.px(c), w = s.colW(c) * z; if (!L) continue; if (L.rc) { if (!L.fill) { g.rect(Math.round(L.rc.x) - 0.5, Math.round(L.rc.y) - 0.5, Math.round(L.rc.w), Math.round(L.rc.h)); } continue; } if (L.fill) continue; const xr = Math.round(x + w) - 0.5; g.moveTo(x, y); g.lineTo(xr, y); g.moveTo(xr, this.py(r)); g.lineTo(xr, y); } } g.stroke(); }
      // Text that began in a column to the left of the screen
      const cw = (c) => s.colW(c) * z, blank = (r, c) => { const v = s.get(r, c); return (v === null || v === '') && !(mg && s.mergeAt(r, c)); };
      const first = cols[0]; if (first > 0 && first >= s.freeze.c) for (const r of rows) { if (!blank(r, first)) continue; for (let c = first - 1, n = 0; c >= s.freeze.c && n < 40; c--, n++) { if (!s.colW(c)) continue; if (!blank(r, c)) { const v = s.get(r, c); if (typeof v === 'string' || isRich(v)) { const L = this.look(r, c); if (!L.st.align.wrap && (!L.st.align.h || L.st.align.h === 'left' || L.st.align.h === 'general')) this.text(r, c, L, this.px(c), this.py(r), cw(c), s.rowH(r) * z, blank); } break; } } }
      let i = 0; const lines = [];
      for (const r of rows) { const y = this.py(r), h = s.rowH(r) * z; for (const c of cols) { const L = cache[i++]; if (!L) continue; const x = L.rc ? L.rc.x : this.px(c), w = L.rc ? L.rc.w : cw(c), yy = L.rc ? L.rc.y : y, hh = L.rc ? L.rc.h : h, rr = L.m ? L.m.r1 : r, cc = L.m ? L.m.c1 : c;
        if (L.cf && L.cf.bar) { const b = L.cf.bar, iw = w - 4; g.fillStyle = '#' + b.c; g.globalAlpha = 0.75; g.fillRect(x + 2 + iw * b.from, yy + 2, Math.max(1, iw * (b.to - b.from)), hh - 4); g.globalAlpha = 1; }
        if (L.cf && L.cf.icon) this.icon(L.cf.icon, x + 3, yy + hh / 2, Math.min(hh - 4, 13 * z));
        if (!(L.cf && ((L.cf.bar && L.cf.bar.only) || (L.cf.icon && L.cf.icon.only)))) this.text(rr, cc, L, x, yy, w, hh, blank);
        const B = L.border; if (L.m) { const E = (r2, c2) => s.book.styles.get(s.style(r2, c2)).border; const br = E(L.m.r2, L.m.c2); lines.push([{ l: B.l, t: B.t, r: B.r || br.r, b: B.b || br.b }, x, yy, w, hh]); } else if (B.l || B.r || B.t || B.b || B.d) lines.push([B, x, yy, w, hh]);
        if (s.notes.size && s.notes.has(rr * MAXC + cc)) { g.fillStyle = '#d49a00'; g.beginPath(); g.moveTo(x + w - 8 * z, yy); g.lineTo(x + w, yy); g.lineTo(x + w, yy + 8 * z); g.fill(); }
        const F = s.F.size ? s.F.get(rr * MAXC + cc) : null; if (F && s.book.calc.stuck.has(F)) { g.fillStyle = '#c0392b'; g.beginPath(); g.moveTo(x, yy + hh); g.lineTo(x, yy + hh - 7 * z); g.lineTo(x + 7 * z, yy + hh); g.fill(); }
        if (s.filter && rr === s.filter.r1 && cc >= s.filter.c1 && cc <= s.filter.c2) this.funnel(x + w, yy + hh, s.filter.cols.has(cc)); else for (const t of s.tables || []) if (t.head && t.filter !== false && rr === t.r1 && cc >= t.c1 && cc <= t.c2 && DE.xKid(t.el, 'autoFilter') && !s.filter) this.funnel(x + w, yy + hh, false);
      } }
      for (const l of lines) this.border(...l);
    }
    funnel(x, y, on) { const { g } = this, z = Math.min(this.zoom, 1.2), w = 15 * z; g.fillStyle = on ? this.th.accent : '#fff'; g.strokeStyle = '#8b9a93'; g.lineWidth = 1; g.beginPath(); g.roundRect(x - w - 2, y - w - 2, w, w, 3); g.fill(); g.stroke(); g.strokeStyle = on ? '#fff' : '#33413b'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - w + 2 * z, y - w / 2 - 4 * z); g.lineTo(x - w / 2 - 2, y - w / 2 + 1 * z); g.lineTo(x - 6 * z, y - w / 2 - 4 * z); g.stroke(); }
    icon(k, x, y, d) { const { g } = this; g.fillStyle = '#' + k.c; if (k.k === 'arrow') { g.save(); g.translate(x + d / 2, y); g.rotate((k.a * Math.PI) / 180); g.beginPath(); g.moveTo(d / 2, 0); g.lineTo(0, -d / 2); g.lineTo(0, -d / 5); g.lineTo(-d / 2, -d / 5); g.lineTo(-d / 2, d / 5); g.lineTo(0, d / 5); g.lineTo(0, d / 2); g.fill(); g.restore(); } else if (k.k === 'level') { g.strokeStyle = '#' + k.c; g.lineWidth = 1; g.strokeRect(x + 0.5, y - d / 2 + 0.5, d - 1, d - 1); g.fillRect(x, y + d / 2 - d * k.v, d, d * k.v); } else { g.beginPath(); g.arc(x + d / 2, y, d / 2, 0, 7); g.fill(); } }
    border(b, x, y, w, h) {
      const { g } = this, X = Math.round(x) - 0.5, Y = Math.round(y) - 0.5, X2 = Math.round(x + w) - 0.5, Y2 = Math.round(y + h) - 0.5;
      const ln = (e, x1, y1, x2, y2) => { if (!e) return; const t = e.style; g.strokeStyle = '#' + e.color; g.lineWidth = /medium/i.test(t) ? 2 : t === 'thick' ? 3 : 1; g.setLineDash(/dash/i.test(t) ? [4, 3] : /dot|hair/i.test(t) ? [1, 2] : []); g.beginPath(); if (t === 'double') { const dx = x1 === x2 ? 1 : 0, dy = y1 === y2 ? 1 : 0; g.moveTo(x1 - dx, y1 - dy); g.lineTo(x2 - dx, y2 - dy); g.moveTo(x1 + dx, y1 + dy); g.lineTo(x2 + dx, y2 + dy); } else { g.moveTo(x1, y1); g.lineTo(x2, y2); } g.stroke(); g.setLineDash([]); };
      ln(b.t, X, Y, X2, Y); ln(b.b, X, Y2, X2, Y2); ln(b.l, X, Y, X, Y2); ln(b.r, X2, Y, X2, Y2); if (b.d) { if (b.d.down) ln(b.d, X, Y, X2, Y2); if (b.d.up) ln(b.d, X, Y2, X2, Y); }
    }
    font(f, k = 1) { return `${f.italic ? 'italic ' : ''}${f.bold ? '700 ' : ''}${((f.size || 11) * 4 * this.zoom * k) / 3}px ${DE.cssFont(f.name || 'Calibri')}`; }
    text(r, c, L, x, y, w, h, blank) {
      const { s, g } = this, v = s.get(r, c); if (v === null) return;
      const raw = s.raw(r, c), z = this.zoom, st = L.st, al = st.align; let t, color = L.font.color;
      if (raw !== undefined) t = raw; else if (s.formulas && s.F.has(r * MAXC + c)) t = '=' + DE.toShow(s.F.get(r * MAXC + c).text); else { const q = DE.formatValue(v, (L.cf && L.cf.fmt) || st.fmt, s.book.calc.d1904); t = q.text; if (q.color) color = q.color.slice(1); }
      if (t === '') return;
      const num = typeof v === 'number', link = s.links.has(r * MAXC + c); let ha = al.h; if (!ha || ha === 'general') ha = num ? 'right' : typeof v === 'boolean' || isErr(v) ? 'center' : 'left'; if (s.formulas) ha = 'left'; if (ha === 'centerContinuous') ha = 'center'; if (ha === 'justify' || ha === 'distributed' || ha === 'fill') ha = 'left';
      const va = al.v || 'bottom', fs = ((L.font.size || 11) * 4 * z) / 3, pad = 3 * z, ind = (al.indent || 0) * 9 * z + (L.cf && L.cf.icon ? Math.min(h - 4, 13 * z) + 3 : 0);
      g.font = this.font(L.font); g.fillStyle = link && !color ? '#0b5a8a' : '#' + (color || '000000'); g.textBaseline = 'alphabetic';
      if (al.rot && al.rot !== 0) { const a = al.rot === 255 ? null : al.rot > 90 ? al.rot - 90 : -al.rot; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); if (a === null) { g.textAlign = 'center'; [...t].forEach((k, i) => g.fillText(k, x + w / 2, y + fs * (i + 1))); } else { g.translate(ha === 'center' ? x + w / 2 : ha === 'right' ? x + w - fs * 0.6 : x + fs * 0.9, va === 'top' ? y + pad : va === 'center' ? y + h / 2 : y + h - pad); g.rotate((a * Math.PI) / 180); g.textAlign = va === 'center' ? 'center' : (a < 0) === (va !== 'top') ? 'left' : 'right'; g.fillText(t, 0, fs * 0.35); } g.restore(); return; }
      const starred = t.indexOf('\u0001'); let fillCh = null; if (starred >= 0) { fillCh = t[starred + 1]; }
      const wrap = (al.wrap || t.includes('\n')) && !num;
      const base = (n) => { const lh = fs * 1.22, H = n * lh; return va === 'top' ? y + fs * 1.0 + 1 : va === 'center' || va === 'justify' || va === 'distributed' ? y + (h - H) / 2 + fs * 0.98 : y + h - H + fs * 0.98 - 1.5 * z; };
      if (wrap) {
        const ls = al.wrap ? this.wrapText(t, w - pad * 2 - ind) : t.split('\n'), y0 = Math.max(base(ls.length), y + fs * 0.98); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.textAlign = ha; ls.forEach((k, i) => { const yy = y0 + i * fs * 1.22; if (yy - fs > y + h) return; this.line(k, ha === 'left' ? x + pad + ind : ha === 'right' ? x + w - pad - ind : x + w / 2, yy, L.font, ha, fs, link); }); g.restore(); return;
      }
      if (fillCh) { const [a, b] = [t.slice(0, starred), t.slice(starred + 2)]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); const yy = base(1); g.textAlign = 'left'; g.fillText(a, x + pad, yy); g.textAlign = 'right'; const bw = g.measureText(b).width; if (bw + g.measureText(a).width > w - pad) g.fillText('#'.repeat(Math.max(1, Math.floor((w - pad * 2) / g.measureText('#').width))), x + w - pad, yy); else { g.fillText(b, x + w - pad, yy); if (fillCh !== ' ') { const cw = g.measureText(fillCh).width, room = w - pad * 2 - bw - g.measureText(a).width; g.textAlign = 'left'; g.fillText(fillCh.repeat(Math.max(0, Math.floor(room / cw))), x + pad + g.measureText(a).width, yy); } } g.restore(); return; }
      let tw = g.measureText(t).width; const room = w - pad * 2 - ind;
      if (tw > room && num && !s.formulas && raw === undefined) {
        // A number that does not fit is shortened if it has a free format, otherwise shown as ### like people expect.
        if (st.fmt === 'General' || !st.fmt) { let d = 10, k = t; while (d > 0 && g.measureText(k).width > room) { k = Math.abs(v) >= 1e11 || (v && Math.abs(v) < 1e-4) ? v.toExponential(Math.max(0, d - 6)).replace(/e([+-])(\d)$/, 'E$10$2').replace('e', 'E') : String(+v.toFixed(d)); d--; } t = g.measureText(k).width <= room ? k : null; } else t = null;
        if (t === null) { const hw = g.measureText('#').width; t = '#'.repeat(Math.max(1, Math.floor(room / hw))); }
        tw = g.measureText(t).width;
      }
      if (al.shrink && tw > room) { g.font = this.font(L.font, room / tw); tw = room; }
      let x1 = x, x2 = x + w; const spill = tw > room && !num && typeof v !== 'boolean' && !isErr(v) && !L.m;
      if (spill && blank) { const need = tw + pad * 2 + ind; if (ha !== 'right') { let e = x + w, k = c + 1; while (e < (ha === 'center' ? x + w / 2 + need / 2 : x + need) && k < MAXC && blank(r, k) && k !== s.freeze.c) { e += s.colW(k) * z; k++; } x2 = e; } if (ha !== 'left') { let e = x, k = c - 1; while (e > (ha === 'center' ? x + w / 2 - need / 2 : x + w - need) && k >= 0 && blank(r, k) && k !== s.freeze.c - 1) { e -= s.colW(k) * z; k--; } x1 = e; } }
      const yy = base(1), tx = ha === 'left' ? x + pad + ind : ha === 'right' ? x + w - pad - ind : x + w / 2;
      const clip = tw > room || fs * 1.3 > h; if (clip) { g.save(); g.beginPath(); g.rect(x1, y, x2 - x1, h); g.clip(); }
      if (isRich(v) && raw === undefined) this.rich(v, L, tx, yy, ha, tw); else this.line(t, tx, yy, L.font, ha, fs, link);
      if (clip) g.restore();
    }
    line(t, x, y, f, ha, fs, link) { const { g } = this; g.textAlign = ha; if (f.vert) { g.save(); g.font = this.font(f, 0.7); g.fillText(t, x, y + (f.vert === 'superscript' ? -fs * 0.35 : fs * 0.12)); g.restore(); return; } g.fillText(t, x, y); if ((f.ul && f.ul !== 'none') || f.strike || link) { const w = g.measureText(t).width, a = ha === 'left' ? x : ha === 'right' ? x - w : x - w / 2; g.fillRect(a, f.ul || link ? y + fs * 0.12 : y - fs * 0.3, w, Math.max(1, fs / 15)); if (f.strike && f.ul) g.fillRect(a, y - fs * 0.3, w, Math.max(1, fs / 15)); } }
    rich(v, L, x, y, ha, tw) {
      const { g } = this; if (!v.runs) { const d = DE.parseXml(`<x xmlns="${DE.NS.S}">${v.xml.replace(/<(\/?)\w+:/g, '<$1')}</x>`); v.runs = DE.xKids(d.documentElement).filter((e) => e.localName === 'r' || e.localName === 't').map((e) => ({ t: e.localName === 't' ? e.textContent : (DE.xKid(e, 't') || { textContent: '' }).textContent, f: DE.xKid(e, 'rPr') ? this.s.book.styles.font(DE.xKid(e, 'rPr')) : null })); }
      const clean = (f) => (f ? { ...L.font, bold: false, italic: false, ul: null, ...Object.fromEntries(Object.entries(f).filter(([, q]) => q !== undefined)) } : L.font);
      const ws = v.runs.map((k) => { g.font = this.font(clean(k.f), k.f && k.f.vert ? 0.7 : 1); return g.measureText(k.t).width; }), sum = ws.reduce((a, b) => a + b, 0); let cx = ha === 'left' ? x : ha === 'right' ? x - sum : x - sum / 2; void tw;
      v.runs.forEach((k, i) => { const f = clean(k.f); g.font = this.font(f); g.fillStyle = '#' + (f.color || '000000'); this.line(k.t, cx, y, f, 'left', ((f.size || 11) * 4 * this.zoom) / 3, false); cx += ws[i]; });
    }
    wrapText(t, w) { const { g } = this, out = []; for (const p of t.split('\n')) { let cur = ''; for (const word of p.split(/(?<=[\s-])/)) { if (cur && g.measureText((cur + word).trimEnd()).width > w) { out.push(cur.trimEnd()); cur = ''; } let k = word; while (g.measureText(k).width > w && k.length > 1) { let n = k.length - 1; while (n > 1 && g.measureText(k.slice(0, n)).width > w) n--; out.push(k.slice(0, n)); k = k.slice(n); } cur += k; } out.push(cur.trimEnd()); } return out; }
    selection() {
      const { g, th, s } = this, z = this.zoom; g.save(); g.beginPath(); g.rect(this.hw, HEAD, this.W, this.H); g.clip();
      const a = this.whole(this.at.r, this.at.c), multi = this.sel.length > 1 || this.sel[0].r1 !== a.r1 || this.sel[0].c1 !== a.c1 || this.sel[0].r2 !== a.r2 || this.sel[0].c2 !== a.c2;
      if (multi) { g.fillStyle = '#0c6b4b1c'; for (const q of this.sel) { const k = this.rect(q); g.fillRect(k.x, k.y, k.w, k.h); } }
      const l = this.sel[this.sel.length - 1], k = this.rect(l); g.strokeStyle = '#0c6b4b'; g.lineWidth = 2; if (this.sel.length === 1) g.strokeRect(k.x - 0.5, k.y - 0.5, k.w, k.h); if (multi) { const b = this.rect(a); g.lineWidth = this.sel.length > 1 ? 2 : 1; g.strokeRect(b.x, b.y, b.w - 1, b.h - 1); }
      if (this.sel.length === 1 && !this.editing) { g.fillStyle = '#0c6b4b'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.fillRect(k.x + k.w - 4, k.y + k.h - 4, 7, 7); g.strokeRect(k.x + k.w - 4, k.y + k.h - 4, 7, 7); }
      if (this.fillTo) { const f = this.rect(this.fillTo); g.setLineDash([4, 3]); g.strokeStyle = '#0c6b4b'; g.lineWidth = 1.5; g.strokeRect(f.x, f.y, f.w - 1, f.h - 1); g.setLineDash([]); }
      if (this.ants) for (const q of this.ants.sheet === s ? this.ants.list : []) { const f = this.rect(q); g.setLineDash([5, 4]); g.strokeStyle = '#0c6b4b'; g.lineWidth = 1.5; g.strokeRect(f.x + 1, f.y + 1, f.w - 3, f.h - 3); g.setLineDash([]); }
      for (const m of this.marks) if (m.sheet === s) { const f = this.rect(m.g); g.strokeStyle = m.c; g.lineWidth = 2; g.strokeRect(f.x, f.y, f.w - 1, f.h - 1); g.fillStyle = m.c + '18'; g.fillRect(f.x, f.y, f.w, f.h); }
      void z; void th; g.restore();
    }

    // ---- choosing cells ----
    place() { this.at = { ...(this.s.sel || { r: 0, c: 0 }) }; const m = this.whole(this.at.r, this.at.c); this.anchor = { ...this.at }; this.sel = [{ ...m }]; this.draw(); this.hooks.select(); }
    grow(g) { let ch = true; while (ch) { ch = false; for (const m of this.s.merges) if (m.r1 <= g.r2 && m.r2 >= g.r1 && m.c1 <= g.c2 && m.c2 >= g.c1 && (m.r1 < g.r1 || m.r2 > g.r2 || m.c1 < g.c1 || m.c2 > g.c2)) { g.r1 = Math.min(g.r1, m.r1); g.r2 = Math.max(g.r2, m.r2); g.c1 = Math.min(g.c1, m.c1); g.c2 = Math.max(g.c2, m.c2); ch = true; } } return g; }
    select(r, c, o = {}) {
      r = Math.max(0, Math.min(MAXR - 1, r)); c = Math.max(0, Math.min(MAXC - 1, c));
      if (o.extend) { const a = this.anchor, g = this.grow({ r1: Math.min(a.r, r), c1: Math.min(a.c, c), r2: Math.max(a.r, r), c2: Math.max(a.c, c) }); if (o.whole === 'r') { g.c1 = 0; g.c2 = MAXC - 1; } if (o.whole === 'c') { g.r1 = 0; g.r2 = MAXR - 1; } this.sel[this.sel.length - 1] = g; this.head = { r, c }; } else {
        const m = this.whole(r, c); this.at = { r: m.r1, c: m.c1 }; this.anchor = { ...this.at }; this.head = { ...this.at }; const g = o.whole === 'r' ? { r1: r, c1: 0, r2: r, c2: MAXC - 1 } : o.whole === 'c' ? { r1: 0, c1: c, r2: MAXR - 1, c2: c } : { ...m }; if (o.add) this.sel.push(g); else this.sel = [g];
      }
      this.s.sel = { ...this.at }; if (!o.still) this.reveal(o.extend ? this.head.r : this.at.r, o.extend ? this.head.c : this.at.c, o.whole); this.draw(); this.hooks.select();
    }
    setRange(g) { this.at = { r: g.r1, c: g.c1 }; this.anchor = { ...this.at }; this.head = { r: g.r2, c: g.c2 }; this.sel = [{ ...g }]; this.s.sel = { ...this.at }; this.reveal(g.r1, g.c1); this.draw(); this.hooks.select(); }
    reveal(r, c, whole) {
      const G = this.G, z = this.zoom, f = this.s.freeze, fz = this.frozen(), w = (this.W - this.hw - 16) / z - fz.x, h = (this.H - HEAD - 16) / z - fz.y; if (!this.W) return;
      if (r + 40 > this.maxR || c + 10 > this.maxC) { this.maxR = Math.min(MAXR, Math.max(this.maxR, r + 100)); this.maxC = Math.min(MAXC, Math.max(this.maxC, c + 20)); this.span(); }
      if (r >= f.r && whole !== 'c') { const y = G.y(r) - fz.y, y2 = G.y(r + 1) - fz.y; if (y < this.sy) this.sy = y; else if (y2 > this.sy + h) this.sy = Math.min(y, y2 - h); } if (c >= f.c && whole !== 'r') { const x = G.x(c) - fz.x, x2 = G.x(c + 1) - fz.x; if (x < this.sx) this.sx = x; else if (x2 > this.sx + w) this.sx = Math.min(x, x2 - w); }
      this.sx = Math.max(0, this.sx); this.sy = Math.max(0, this.sy); this.sync();
    }
    // The next filled edge in a direction, as with Ctrl and an arrow key.
    edge(r, c, dr, dc) { const s = this.s, u = s.used(), has = (y, x) => s.get(y, x) !== null, max = dr ? (dr > 0 ? MAXR - 1 : 0) : dc > 0 ? MAXC - 1 : 0; let y = r + dr, x = c + dc; if (y < 0 || x < 0 || y >= MAXR || x >= MAXC) return { r, c }; const stop = () => (dr > 0 ? y > u.r2 : dc > 0 ? x > u.c2 : y < 0 || x < 0); if (has(r, c) && has(y, x)) { while (!stop() && has(y, x)) { y += dr; x += dc; } return { r: y - dr, c: x - dc }; } while (!stop() && !has(y, x)) { y += dr; x += dc; } return stop() ? (dr ? { r: max, c } : { r, c: max }) : { r: y, c: x }; }
    step(dr, dc, ext) { const p = ext ? this.head || this.at : this.at; let r = p.r, c = p.c; if (!ext) { const m = this.whole(r, c); if (dr > 0) r = m.r2; if (dc > 0) c = m.c2; } do { r += dr; c += dc; } while (r >= 0 && c >= 0 && r < MAXR && c < MAXC && ((dr && !this.s.rowH(r)) || (dc && !this.s.colW(c)))); if (r < 0 || c < 0 || r >= MAXR || c >= MAXC) return; this.select(r, c, { extend: ext }); }
    follow() { this.hooks.moved(); }

    // ---- mouse ----
    mouse() {
      const pos = (e) => { const b = this.host.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
      const near = (x, y) => { // edges of headers, for resizing
        if (y < HEAD && x > this.hw) { const { c } = this.cellAt(x, HEAD + 1); const l = this.px(c), r = l + this.s.colW(c) * this.zoom; if (Math.abs(x - r) < 5) return { k: 'c', i: c }; if (Math.abs(x - l) < 4 && c > 0) { let p = c - 1; return { k: 'c', i: p }; } } if (x < this.hw && y > HEAD) { const { r } = this.cellAt(this.hw + 1, y); const t = this.py(r), b = t + this.s.rowH(r) * this.zoom; if (Math.abs(y - b) < 4) return { k: 'r', i: r }; if (Math.abs(y - t) < 3 && r > 0) return { k: 'r', i: r - 1 }; } return null; };
      const handle = (x, y) => { if (this.sel.length !== 1 || this.editing) return false; const k = this.rect(this.sel[0]); return Math.abs(x - k.x - k.w) < 7 && Math.abs(y - k.y - k.h) < 7; };
      const inFunnel = (x, y) => { const s = this.s, { r, c } = this.cellAt(x, y), w = 17 * Math.min(this.zoom, 1.2); const t = s.filter ? (r === s.filter.r1 && c >= s.filter.c1 && c <= s.filter.c2 ? s.filter : null) : (s.tables || []).find((q) => q.head && r === q.r1 && c >= q.c1 && c <= q.c2 && DE.xKid(q.el, 'autoFilter')); if (!t) return null; const k = this.rect(this.whole(r, c)); return x > k.x + k.w - w - 2 && y > k.y + k.h - w - 2 ? { r, c, t } : null; };
      this.sc.addEventListener('pointerdown', (e) => {
        if (!this.s) return; const [x, y] = pos(e); if (x > this.sc.clientWidth || y > this.sc.clientHeight) return;
        if (e.button === 2) { const { r, c } = this.cellAt(x, y), w = y < HEAD ? 'c' : x < this.hw ? 'r' : null; if (!this.sel.some((g) => (w === 'c' ? c >= g.c1 && c <= g.c2 && g.r2 === MAXR - 1 : w === 'r' ? r >= g.r1 && r <= g.r2 && g.c2 === MAXC - 1 : DE.inRange(g, r, c)))) this.select(r, c, { whole: w, still: true }); return; }
        if (e.button) return; e.preventDefault();
        this.sc.setPointerCapture(e.pointerId);
        const edge = near(x, y), s = this.s;
        if (edge) { const st = edge.k === 'c' ? x : y, size = edge.k === 'c' ? s.colW(edge.i) : s.rowH(edge.i); let now = size; const mv = (ev) => { const [mx, my] = pos(ev); now = Math.max(0, Math.round(size + ((edge.k === 'c' ? mx : my) - st) / this.zoom)); if (edge.k === 'c') { const k = s.colInfo[edge.i] || (s.colInfo[edge.i] = {}); k.was = k.was || { w: k.w, hidden: k.hidden }; k.w = now; k.hidden = now === 0; } else { const k = s.info(edge.i); k.was = k.was || { h: k.h, hidden: k.hidden, own: k.own, pt: k.pt }; k.h = now; k.pt = null; k.hidden = now === 0; k.own = true; } this.geo(); this.draw(); }; drag(mv, () => { const k = edge.k === 'c' ? s.colInfo[edge.i] : s.rowInfo.get(edge.i); if (!k || !k.was || now === size) { if (k) delete k.was; return; } Object.assign(k, k.was); delete k.was; this.geo(); this.hooks.resize(edge.k, edge.i, now); }); return; }
        if (x < this.hw && y < HEAD) { this.sel = [{ r1: 0, c1: 0, r2: MAXR - 1, c2: MAXC - 1 }]; this.draw(); this.hooks.select(); this.hooks.focus(); return; }
        const point = this.hooks.pointing && this.hooks.pointing(); const p0 = this.cellAt(x, y), whole = y < HEAD ? 'c' : x < this.hw ? 'r' : null;
        if (point) { const show = (q) => { const m = this.whole(p0.r, p0.c); point(whole === 'c' ? { r1: 0, r2: MAXR - 1, c1: Math.min(p0.c, q.c), c2: Math.max(p0.c, q.c) } : whole === 'r' ? { r1: Math.min(p0.r, q.r), r2: Math.max(p0.r, q.r), c1: 0, c2: MAXC - 1 } : { r1: Math.min(m.r1, q.r), c1: Math.min(m.c1, q.c), r2: q.r === p0.r ? m.r1 : Math.max(p0.r, q.r), c2: q.c === p0.c ? m.c1 : Math.max(p0.c, q.c) }); }; show(p0); drag((ev) => { const [a, b] = pos(ev); show(this.cellAt(Math.max(this.hw, a), Math.max(HEAD, b))); }, () => {}); return; }
        this.hooks.commit();
        if (handle(x, y)) { const g = this.sel[0]; drag((ev) => { const [a, b] = pos(ev), q = this.cellAt(Math.max(this.hw, a), Math.max(HEAD, b)); const dr = q.r > g.r2 ? q.r - g.r2 : q.r < g.r1 ? q.r - g.r1 : 0, dc = q.c > g.c2 ? q.c - g.c2 : q.c < g.c1 ? q.c - g.c1 : 0; this.fillTo = !dr && !dc ? null : Math.abs(dr) >= Math.abs(dc) ? { ...g, r1: dr < 0 ? q.r : g.r1, r2: dr > 0 ? q.r : g.r2 } : { ...g, c1: dc < 0 ? q.c : g.c1, c2: dc > 0 ? q.c : g.c2 }; this.draw(); }, () => { const t = this.fillTo; this.fillTo = null; if (t) this.hooks.fill(g, t); this.draw(); }); return; }
        const fn = !whole && inFunnel(x, y); if (fn) { this.hooks.filter(fn, e); return; }
        const lk = !whole && s.links.get(p0.r * MAXC + p0.c); if (lk && (e.ctrlKey || e.metaKey)) { this.hooks.link(lk); return; }
        this.select(p0.r, p0.c, { extend: e.shiftKey, add: (e.ctrlKey || e.metaKey) && !e.shiftKey, whole, still: true }); this.hooks.focus();
        drag((ev) => { const [a, b] = pos(ev); this.auto(a, b); const q = this.cellAt(Math.max(this.hw + 1, a), Math.max(HEAD + 1, b)); if (!this.head || q.r !== this.head.r || q.c !== this.head.c) this.select(whole === 'c' ? 0 : q.r, whole === 'r' ? 0 : q.c, { extend: true, whole, still: true }); }, () => clearInterval(this.autoT));
      });
      const drag = (mv, up) => { const m = (e) => mv(e), u = () => { this.sc.removeEventListener('pointermove', m); this.sc.removeEventListener('pointerup', u); this.sc.removeEventListener('pointercancel', u); clearInterval(this.autoT); up(); }; this.sc.addEventListener('pointermove', m); this.sc.addEventListener('pointerup', u); this.sc.addEventListener('pointercancel', u); };
      this.auto = (x, y) => { clearInterval(this.autoT); const dx = x > this.W - 24 ? 1 : x < this.hw ? -1 : 0, dy = y > this.H - 24 ? 1 : y < HEAD ? -1 : 0; if (dx || dy) this.autoT = setInterval(() => { const h = this.head || this.at; this.select(Math.max(0, h.r + dy), Math.max(0, h.c + dx), { extend: true }); }, 50); };
      this.sc.addEventListener('pointermove', (e) => { if (!this.s || e.buttons) return; const [x, y] = pos(e), k = near(x, y); this.sc.style.cursor = k ? (k.k === 'c' ? 'col-resize' : 'row-resize') : handle(x, y) ? 'crosshair' : y < HEAD || x < this.hw ? 'default' : inFunnel(x, y) ? 'pointer' : 'cell'; const p = y > HEAD && x > this.hw ? this.cellAt(x, y) : null; this.hint(p, x, y); });
      this.sc.addEventListener('pointerleave', () => { this.tip.hidden = true; });
      this.sc.addEventListener('dblclick', (e) => { const [x, y] = pos(e), k = near(x, y); if (k) { this.hooks.fit(k.k, k.i); return; } if (x < this.hw || y < HEAD) return; if (handle(x, y)) { this.hooks.fillDown(); return; } this.hooks.edit(); });
      this.sc.addEventListener('contextmenu', (e) => { e.preventDefault(); this.hooks.menu(e); });
      this.sc.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.hooks.zoom(e.deltaY < 0 ? 0.1 : -0.1); return; } if (this.ratio > 1) { e.preventDefault(); const u = e.deltaMode === 1 ? 20 : 1; this.sy = Math.max(0, Math.min(this.G.y(this.maxR), this.sy + (e.deltaY * u) / this.zoom)); this.sx = Math.max(0, this.sx + (e.deltaX * u) / this.zoom); this.sync(); this.draw(); } }, { passive: false });
    }
    hint(p, x, y) {
      const s = this.s; let t = ''; if (p) { const m = this.whole(p.r, p.c), k = m.r1 * MAXC + m.c1, n = s.notes.get(k), l = s.links.get(k), f = s.F.get(k); if (n) t = (n.who ? n.who + ':\n' : '') + n.text; if (l) t += (t ? '\n' : '') + (l.href || l.place) + '\nCtrl + click to open'; if (f && s.book.calc.stuck.has(f)) t += (t ? '\n' : '') + `${f.unknown ? 'The function ' + f.unknown : 'Part of this formula'} cannot be worked out here. The last saved result is shown, and other programs will update it.`; const v = s.get(m.r1, m.c1); if (!t && isErr(v)) t = { '#DIV/0!': 'Dividing by zero or by an empty cell.', '#N/A': 'The value was not found.', '#VALUE!': 'A value of the wrong kind, such as text where a number is needed.', '#REF!': 'Points to cells that no longer exist.', '#NAME?': 'A name or function that is not known. Check the spelling.', '#NUM!': 'The number is too large or not possible.', '#SPILL!': 'The result needs more empty cells beside it.', '#CIRC!': 'The formula depends on itself.', '#CALC!': 'There is nothing to show, for example because no row matches.', '#NULL!': 'The two ranges do not meet.' }[v.e] || ''; }
      this.tip.hidden = !t; if (t) { this.tip.textContent = t; const w = this.tip.offsetWidth, h = this.tip.offsetHeight; this.tip.style.left = Math.min(x + 14, this.W - w - 8) + 'px'; this.tip.style.top = Math.min(y + 18, this.H - h - 8) + 'px'; }
    }

    // ---- pictures and charts lying on the sheet ----
    moveObjects(fx, fy) { const l = this.items || []; this.objs.style.clipPath = `inset(${HEAD}px 0 0 ${this.hw}px)`; void fx; void fy; for (const o of l) { const b = o.box(this); if (!b) { o.dom.style.display = 'none'; continue; } o.dom.style.display = ''; o.dom.style.transform = `translate(${b.x}px,${b.y}px)`; if (o.w !== b.w || o.h !== b.h) { o.w = b.w; o.h = b.h; o.dom.style.width = b.w + 'px'; o.dom.style.height = b.h + 'px'; } } }
  }
  DE.Grid = Grid; DE.GRID_HEAD = HEAD;
})();
