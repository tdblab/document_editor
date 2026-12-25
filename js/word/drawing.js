// Draws what a Word file keeps as drawings: charts, shapes, text boxes, diagrams, groups, WordArt and cropped pictures.
// The shape and chart engines are the same ones the slides and sheets use.
(function () {
  const DE = window.DE, { NS, Store } = DE, EMU = 9525, V = 'urn:schemas-microsoft-com:vml', { W, R } = NS;
  const kids = (e, n) => (e ? [...e.children].filter((c) => !n || c.localName === n) : []), kid = (e, n) => kids(e, n)[0] || null;
  const num = (e, n, d = 0) => { const v = e && e.getAttribute(n); return v == null || v === '' || !isFinite(+v) ? d : +v; };
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (cls, css, html) => { const d = document.createElement('div'); d.className = cls; d.style.cssText = css; if (html) d.innerHTML = html; return d; };

  // What the shape engine needs to know about the file: theme colors, fonts and where pictures are.
  function context(d, path) {
    if (!d.cxs) d.cxs = new Map();
    if (d.cxs.has(path)) return d.cxs.get(path);
    const pkg = {
      rels: (p) => d.relMaps.get(p) || new Map(), xml: (p) => d.parts.get(p) || null, has: (p) => d.parts.has(p) || d.zip.has(p),
      url: (t) => d.byTarget.get(t) || null, size: () => [64, 64],
    };
    if (!d.look) d.look = DE.Deck.prototype.theme.call({ themes: new Map(), pkg: { xml: () => d.theme } }, 'theme');
    const map = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
    const set = d.settings && DE.kid(d.settings.documentElement, 'clrSchemeMapping');
    if (set) for (const [k, n] of [['bg1', 'bg1'], ['t1', 'tx1'], ['bg2', 'bg2'], ['t2', 'tx2']]) { const v = { dark1: 'dk1', light1: 'lt1', dark2: 'dk2', light2: 'lt2' }[DE.at(set, k)]; if (v) map[n] = v; }
    const cx = { deck: { pkg, parents: () => [], slides: [] }, path, x: d.parts.get(path) || d.xml, theme: d.look, map };
    d.cxs.set(path, cx);
    return cx;
  }

  // The words inside a shape, with the document's own styles.
  function words(content, d, path) {
    const nodes = new DE.Reader(d, path).blocks(content), t = box('page', '');
    t.append(PM.model.DOMSerializer.fromSchema(DE.schema).serializeFragment(PM.model.Fragment.from(nodes)));
    t.querySelectorAll('p').forEach((p) => { if (!p.childNodes.length) p.append(document.createElement('br')); });
    const L = new DE.Labels(d);
    [...t.querySelectorAll('p.ps')].forEach((p, i) => { const n = nodes[i]; if (!n || n.type.name !== 'paragraph') return; const l = L.next(n.attrs); if (l && l.text) { const f = DE.paraEff(n.attrs).p.indF || 0; p.classList.add('li'); p.dataset.label = l.text; p.style.setProperty('--lw', f < 0 ? DE.px(-f) + 'px' : 'auto'); p.style.setProperty('--lg', f < 0 ? '.15em' : '.6em'); } });
    return t;
  }
  function textInto(host, content, body, area, color, d, path) {
    if (!content || !kids(content).length) return;
    const ins = (n, v) => num(body, n, v) / EMU, dir = body && body.getAttribute('vert');
    let css = `left:${r2(area[0])}px;top:${r2(area[1])}px;width:${r2(area[2] - area[0])}px;height:${r2(area[3] - area[1])}px;padding:${r2(ins('tIns', 45720))}px ${r2(ins('rIns', 91440))}px ${r2(ins('bIns', 45720))}px ${r2(ins('lIns', 91440))}px;justify-content:${{ ctr: 'center', b: 'flex-end' }[body && body.getAttribute('anchor')] || 'flex-start'};`;
    if (dir === 'vert' || dir === 'eaVert') css += 'writing-mode:vertical-rl;'; else if (dir === 'vert270') css += 'writing-mode:sideways-lr;';
    const t = box('tx', css), w = words(content, d, path);
    w.classList.add('tx-in'); if (color) w.style.color = color;
    if (body && body.getAttribute('wrap') === 'none') w.style.cssText += 'white-space:pre;width:max-content;';
    t.append(w); host.append(t);
  }

  const turnOf = (x) => ({ rot: num(x, 'rot') / 60000, fh: /^(1|true)$/.test((x && x.getAttribute('flipH')) || ''), fv: /^(1|true)$/.test((x && x.getAttribute('flipV')) || '') });
  const place = (b, t, cls = 'bx') => box('sp ' + cls, `left:${r2(b.x)}px;top:${r2(b.y)}px;width:${r2(b.w)}px;height:${r2(b.h)}px;${t.rot ? `transform:rotate(${r2(t.rot)}deg);` : ''}`);
  function shape(sp, b, cx, d, path) {
    const L = DE.shapeLook(sp, cx, { par: [] }), o = DE.drawOutline(L, b.w, b.h), t = turnOf(kid(kid(sp, 'spPr'), 'xfrm')), host = place(b, t);
    if (o.svg) host.append(box('fl', `${t.fh || t.fv ? `transform:scale(${t.fh ? -1 : 1},${t.fv ? -1 : 1});` : ''}${L.fx ? `filter:${L.fx};` : ''}`, o.svg));
    const fr = kid(kid(sp, 'style'), 'fontRef'), c = fr && DE.pColor(fr, cx), tb = kid(sp, 'txbx');
    textInto(host, tb && kid(tb, 'txbxContent'), kid(sp, 'bodyPr'), o.O.box || [0, 0, b.w, b.h], c ? DE.cssRgba(c) : '', d, path);
    return host;
  }
  const picture = (p, b, cx) => {
    const x = kid(kid(p, 'spPr'), 'xfrm'), off = kid(x, 'off'), ext = kid(x, 'ext'), w = num(ext, 'cx') / EMU || b.w, h = num(ext, 'cy') / EMU || b.h, t = box('', '');
    t.innerHTML = DE.drawShape(p, cx, null, {}, { x: num(off, 'x') / EMU, y: num(off, 'y') / EMU, kx: b.w / w, ky: b.h / h });
    const e = t.firstElementChild; if (e) { e.style.left = r2(b.x) + 'px'; e.style.top = r2(b.y) + 'px'; }
    return e;
  };
  function group(g, b, cx, d, path) {
    const pr = kid(g, 'grpSpPr'), x = kid(pr, 'xfrm'), co = kid(x, 'chOff'), ce = kid(x, 'chExt'), t = turnOf(x), host = place(b, t, 'grp');
    const cw = num(ce, 'cx'), ch = num(ce, 'cy'), kx = cw ? b.w / (cw / EMU) : 1, ky = ch ? b.h / (ch / EMU) : 1, ox = num(co, 'x') / EMU, oy = num(co, 'y') / EMU;
    const gf = DE.fillEl(pr), was = cx.grpFill; if (gf && gf.localName !== 'grpFill') cx.grpFill = DE.readFillOf(pr, cx);
    for (const c of kids(g)) {
      const n = c.localName;
      if (!['wsp', 'sp', 'cxnSp', 'pic', 'grpSp', 'wgp', 'graphicFrame'].includes(n)) continue;
      const cxf = n === 'graphicFrame' ? kid(c, 'xfrm') : kid(kid(c, n === 'grpSp' || n === 'wgp' ? 'grpSpPr' : 'spPr'), 'xfrm'), o = kid(cxf, 'off'), e = kid(cxf, 'ext');
      if (!e) continue;
      const q = { x: (num(o, 'x') / EMU - ox) * kx, y: (num(o, 'y') / EMU - oy) * ky, w: (num(e, 'cx') / EMU) * kx, h: (num(e, 'cy') / EMU) * ky };
      try {
        const el = n === 'pic' ? picture(c, q, cx) : n === 'grpSp' || n === 'wgp' ? group(c, q, cx, d, path) : n === 'graphicFrame' ? graphic(kids(kid(kid(c, 'graphic'), 'graphicData'))[0], q, cx, d, path) : shape(c, q, cx, d, path);
        if (el) host.append(el);
      } catch (err) { console.warn(err); }
    }
    cx.grpFill = was;
    return host;
  }
  function graphic(t, b, cx, d, path) {
    if (!t) return null;
    const n = t.localName;
    if (n === 'pic') return picture(t, b, cx);
    if (n === 'wsp') return shape(t, b, cx, d, path);
    if (n === 'wgp' || n === 'lockedCanvas') return group(t, b, cx, d, path);
    if (n === 'wpc') { const g = place(b, {}); for (const c of kids(t)) { const x = kid(kid(c, c.localName === 'wgp' ? 'grpSpPr' : 'spPr'), 'xfrm'), o = kid(x, 'off'), e = kid(x, 'ext'); if (!e) continue; const el = graphic(c, { x: num(o, 'x') / EMU, y: num(o, 'y') / EMU, w: num(e, 'cx') / EMU, h: num(e, 'cy') / EMU }, cx, d, path); if (el) g.append(el); } return g; }
    if (n === 'chart' || n === 'relIds') {
      const q = DE.drawGraphic(t, null, cx, b, {});
      if (!q || !q.html || /class="miss"/.test(q.html)) return null;
      const e = place(b, {}, q.cls || ''); e.innerHTML = q.html; return e;
    }
    return null;
  }

  // ---- the older kind of drawing (VML) ----
  const vcolor = (c) => { c = String(c || '').replace(/\s*\[.*$/, '').trim(); const t = document.createElement('i').style; t.color = c === 'window' ? 'white' : c === 'windowText' ? 'black' : c; return t.color || ''; };
  const vstyle = (e) => Object.fromEntries(((e && e.getAttribute('style')) || '').split(';').map((s) => s.split(':').map((x) => x.trim().toLowerCase())).filter((p) => p.length === 2));
  const len = (v, unit) => { const m = /^(-?[\d.]+)(pt|in|px|cm|mm|pc|emu)?$/.exec(v || ''); return m ? +m[1] * (m[2] ? { pt: 4 / 3, in: 96, px: 1, cm: 37.795, mm: 3.7795, pc: 16, emu: 1 / EMU }[m[2]] : unit || 1) : null; };
  function vml(e, b, d, path, types) {
    const n = e.localName, st = vstyle(e);
    if (n === 'group') {
      const cs = (e.getAttribute('coordsize') || '1000,1000').split(',').map(Number), co = (e.getAttribute('coordorigin') || '0,0').split(',').map(Number), kx = b.w / (cs[0] || 1000), ky = b.h / (cs[1] || 1000), g = place(b, { rot: parseFloat(st.rotation) || 0 }, 'grp');
      let any = false;
      for (const c of kids(e)) { const s = vstyle(c); if (s.width == null && c.localName !== 'line') continue; const el = vml(c, { x: ((len(s.left) || 0) - (co[0] || 0)) * kx, y: ((len(s.top) || 0) - (co[1] || 0)) * ky, w: (len(s.width) || 0) * kx, h: (len(s.height) || 0) * ky }, d, path, types); if (el) { g.append(el); any = true; } }
      return any ? g : null;
    }
    const type = types.get((e.getAttribute('type') || '').slice(1)), id = +((/_t(\d+)$/.exec(e.getAttribute('type') || '') || [])[1]);
    const im = kid(e, 'imagedata'), tp = kid(e, 'textpath'), tb = kid(e, 'textbox'), content = tb && [...tb.getElementsByTagNameNS(W, 'txbxContent')][0];
    const off = (a) => /^(f|false)$/i.test(e.getAttribute(a) || (type && type.getAttribute(a)) || '');
    const host = place(b, { rot: parseFloat(st.rotation) || 0 });
    if (im) { const u = d.mediaUrl(im.getAttributeNS(R, 'id'), path); if (!u) return null; const p = document.createElement('img'); p.src = u; p.alt = ''; p.style.cssText = 'width:100%;height:100%'; host.append(p); return host; }
    const fill = off('filled') ? 'none' : vcolor(e.getAttribute('fillcolor')) || 'white', sc = off('stroked') ? 'none' : vcolor(e.getAttribute('strokecolor')) || 'black', sw = len(e.getAttribute('strokeweight')) || 1;
    const op = kid(e, 'fill') && kid(e, 'fill').getAttribute('opacity'), alpha = op ? (/f$/.test(op) ? parseFloat(op) / 65536 : /%$/.test(op) ? parseFloat(op) / 100 : +op) : 1;
    if (tp && tp.getAttribute('string')) {
      const f = vstyle(tp)['font-family'] || 'Arial', t = tp.getAttribute('string'), s = `<svg class="g" width="${r2(b.w)}" height="${r2(b.h)}" viewBox="0 0 ${r2(b.w)} ${r2(b.h)}"><text x="0" y="${r2(b.h * 0.8)}" textLength="${r2(b.w)}" lengthAdjust="spacingAndGlyphs" font-size="${r2(b.h)}" ></text></svg>`;
      host.innerHTML = s; const x = host.querySelector('text'); x.textContent = t; x.setAttribute('font-family', DE.cssFont(f)); x.setAttribute('fill', fill === 'none' ? '#999' : fill); x.setAttribute('fill-opacity', alpha || 1);
      return host;
    }
    if (n === 'line') { const p = (a) => (e.getAttribute(a) || '0,0').split(',').map((v) => len(v) || 0), [x1, y1] = p('from'), [x2, y2] = p('to'); host.innerHTML = `<svg class="g" width="1" height="1"><path d="M${x1} ${y1}L${x2} ${y2}" stroke="${sc}" stroke-width="${sw}"/></svg>`; host.style.left = host.style.top = '0'; return host; }
    const s = { rect: 'M0 0hWvHh-Wz' }[n] || n === 'roundrect' || n === 'oval' || (n === 'shape' && (id === 202 || id === 109 || !id && content) ? 'r' : '');
    if (!s && !content) return null;
    const g = n === 'oval' ? `<ellipse cx="${r2(b.w / 2)}" cy="${r2(b.h / 2)}" rx="${r2(b.w / 2)}" ry="${r2(b.h / 2)}"` : `<rect width="${r2(b.w)}" height="${r2(b.h)}"${n === 'roundrect' ? ` rx="${r2(Math.min(b.w, b.h) * 0.17)}"` : ''}`;
    host.append(box('fl', '', `<svg class="g" width="${r2(b.w)}" height="${r2(b.h)}">${g} fill="${fill}" fill-opacity="${alpha}" stroke="${sc}" stroke-width="${r2(sw)}"/></svg>`));
    if (content) {
      const ins = (tb.getAttribute('inset') || '').split(',').map((v) => len(v.trim())), t = box('tx', `inset:0;padding:${[ins[1] ?? 4.8, ins[2] ?? 9.6, ins[3] ?? 4.8, ins[0] ?? 9.6].map(r2).join('px ')}px;justify-content:${{ middle: 'center', bottom: 'flex-end' }[st['v-text-anchor']] || 'flex-start'}`), w = words(content, d, path);
      w.classList.add('tx-in'); t.append(w); host.append(t);
    }
    return host;
  }

  // Finds the drawing to use when a file offers a new and an old version of the same one.
  const drawingOf = (el) => (el.localName === 'drawing' ? el : el.localName === 'AlternateContent' ? (kid(el, 'Choice') && kid(el, 'Choice').getElementsByTagNameNS(W, 'drawing')[0]) || null : null);
  const vmlOf = (el) => { const host = el.localName === 'AlternateContent' ? kid(el, 'Fallback') || el : el; return [...host.getElementsByTagNameNS(V, '*')].find((e) => /^(shape|rect|roundrect|oval|line|group)$/.test(e.localName)) || null; };
  // Where a drawing that floats over the page belongs: [measured from, distance or side].
  function spotOf(el) {
    const dr = drawingOf(el);
    if (dr) {
      const a = dr.firstElementChild;
      if (!a || a.localName !== 'anchor' || ['wrapSquare', 'wrapTight', 'wrapThrough', 'wrapTopAndBottom'].some((n) => kid(a, n))) return null;
      const read = (n) => { const p = kid(a, n), o = kid(p, 'posOffset'), l = kid(p, 'align'), pc = kids(p).find((c) => /^pctPos/.test(c.localName)); return [p ? p.getAttribute('relativeFrom') : 'page', l ? l.textContent.trim() : pc ? { pct: +pc.textContent / 1e5 } : (o ? +o.textContent : 0) / EMU]; };
      if (/^(1|true)$/.test(a.getAttribute('simplePos') || '')) { const s = kid(a, 'simplePos'); return { h: ['page', num(s, 'x') / EMU], v: ['page', num(s, 'y') / EMU], under: false }; }
      return { h: read('positionH'), v: read('positionV'), under: /^(1|true)$/.test(a.getAttribute('behindDoc') || '') };
    }
    const v = vmlOf(el), s = vstyle(v);
    if (!v || s.position !== 'absolute' || [...el.getElementsByTagName('*')].some((e) => e.localName === 'wrap' && /square|tight|through|topandbottom/i.test(e.getAttribute('type') || ''))) return null;
    const rel = (k) => ({ text: k === 'h' ? 'column' : 'paragraph', char: 'character' }[s[`mso-position-${k === 'h' ? 'horizontal' : 'vertical'}-relative`]] || s[`mso-position-${k === 'h' ? 'horizontal' : 'vertical'}-relative`] || (k === 'h' ? 'column' : 'paragraph'));
    const side = (k) => { const a = s[`mso-position-${k === 'h' ? 'horizontal' : 'vertical'}`]; return a && a !== 'absolute' ? a : null; };
    return { h: [rel('h'), side('h') || (len(s['margin-left']) || 0) + (len(s.left) || 0)], v: [rel('v'), side('v') || (len(s['margin-top']) || 0) + (len(s.top) || 0)], under: +s['z-index'] < 0 };
  }
  // A plain picture needs no drawing engine; one that is cropped, turned, framed or shaped does.
  const fancy = (pic) => {
    const b = kid(kid(pic, 'blipFill'), 'srcRect'), pr = kid(pic, 'spPr'), x = kid(pr, 'xfrm'), g = kid(pr, 'prstGeom'), ln = kid(pr, 'ln');
    return !!((b && b.attributes.length && [...b.attributes].some((a) => +a.value)) || (x && (num(x, 'rot') || turnOf(x).fh || turnOf(x).fv)) || (g && g.getAttribute('prst') !== 'rect') || kid(pr, 'custGeom') || (ln && !kid(ln, 'noFill') && kids(ln).length) || kid(kid(pr, 'effectLst'), 'outerShdw') || [...kids(kid(kid(pic, 'blipFill'), 'blip'))].some((e) => /^(duotone|grayscl|alphaModFix|lum)$/.test(e.localName)));
  };

  // The drawing as an element of the given size, or null when it cannot be drawn.
  function drawPiece(id, w, h, path) {
    const d = DE.cur, el = Store.get(id); path = path || d.main;
    if (!el) return null;
    if (!d.drawn) d.drawn = new Map();
    const key = [id, w, h, path, d.partRev || 0].join('|');
    if (!d.drawn.has(key)) {
      let out = null;
      try {
        const dr = drawingOf(el), b = { x: 0, y: 0, w, h }, cx = context(d, path);
        if (dr) { const gd = dr.getElementsByTagNameNS(NS.A, 'graphicData')[0]; out = graphic(gd && gd.firstElementChild, b, cx, d, path); } else {
          const types = new Map([...el.getElementsByTagNameNS(V, 'shapetype')].map((t) => [t.getAttribute('id'), t])), v = vmlOf(el); out = v && vml(v, b, d, path, types);
        }
      } catch (e) { console.warn(e); }
      if (out) { const f = box('slide dw', `width:${w}px;height:${h}px`); f.append(out); out = f; }
      d.drawn.set(key, out);
    }
    const o = d.drawn.get(key);
    return o && o.cloneNode(true);
  }
  // Every text box inside a drawing, so that its words can be edited.
  const textBoxes = (el) => { const dr = drawingOf(el), host = dr || vmlOf(el); return host ? [...host.getElementsByTagNameNS(W, 'txbxContent')] : []; };
  const chartOf = (id, path) => { const el = Store.get(id), c = el && [...el.getElementsByTagName('*')].find((e) => e.localName === 'chart' && e.namespaceURI === NS.CH), r = c && (DE.cur.relMaps.get(path || DE.cur.main) || new Map()).get(c.getAttributeNS(R, 'id')); return r ? r.target : null; };

  // Puts floating drawings where they belong. "tops" are the page tops in sheet pixels.
  function settle(root, sheet, z, gOf, tops, bodyTop, bodyBottom, gut) {
    const S = sheet.getBoundingClientRect(), pageOf = (y) => { const i = tops.findIndex((t, k) => y >= t - 1 && (k === tops.length - 1 || y < tops[k + 1] - 1)); return i < 0 ? 0 : i; };
    root.querySelectorAll('.img.abs').forEach((m) => {
      const s = JSON.parse(m.dataset.spot), e = m.firstElementChild; if (!e) return;
      const a = m.getBoundingClientRect(), ax = (a.left - S.left) / z, ay = (a.top - S.top) / z, w = e.offsetWidth, h = e.offsetHeight;
      const i = pageOf(ay);
      const g = gOf(i), L = g.x + g.left, Rt = g.x + g.w - g.right, E = g.x + g.w;
      const p = m.closest('p'), P = p && p.getBoundingClientRect(), cell = m.closest('td'), C = cell && cell.getBoundingClientRect();
      const left = C ? (C.left - S.left) / z : L, right = C ? (C.right - S.left) / z : Rt;
      const X = { page: [g.x, E], margin: [L, Rt], column: [left, right], character: [ax, ax], leftMargin: [g.x, L], rightMargin: [Rt, E], insideMargin: [g.x, L], outsideMargin: [Rt, E] }[s.h[0]] || [left, right];
      const T = tops[i], py = P ? (P.top - S.top) / z : ay, bt = bodyTop(i + 1), bb = bodyBottom(i + 1);
      const Y = { page: [T, T + g.h], margin: [T + bt, T + g.h - bb], paragraph: [py, py], line: [ay, ay], topMargin: [T, T + bt], bottomMargin: [T + g.h - bb, T + g.h], insideMargin: [T, T + bt], outsideMargin: [T + g.h - bb, T + g.h] }[s.v[0]] || [py, py];
      const at = ([q, v], [lo, hi], size) => (typeof v === 'number' ? lo + v : typeof v === 'object' ? lo + v.pct * (hi - lo) : { center: (lo + hi - size) / 2, right: hi - size, bottom: hi - size, outside: hi - size }[v] ?? lo);
      const x = at(s.h, X, w), y = at(s.v, Y, h), c = e.offsetParent, B = c ? c.getBoundingClientRect() : S;
      e.style.left = r2(x - (B.left - S.left) / z - (c ? c.clientLeft : 0)) + 'px'; const by = (B.top - S.top) / z, k = i - pageOf(by); e.style.top = `calc(${r2(y - by - (c ? c.clientTop : 0) - k * gut)}px + ${k} * var(--gut))`; // gaps between pages vanish on paper
    });
  }
  DE.Drawing = { piece: drawPiece, spotOf, fancy, drawingOf, vmlOf, textBoxes, chartOf, settle, context };
})();
