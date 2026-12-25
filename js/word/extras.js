// Bigger helpers for documents: table of contents, picture settings, checking, and saving as other kinds of files.
(function () {
  const DE = window.DE, { NS, kid, kids, at, mk, Store } = DE, { W, R, A } = NS, EMU = 9525;
  const S = () => DE.schema;

  // ---- headings and the table of contents ----
  const plainHeadings = (doc) => { const out = []; doc.descendants((n, pos) => { if (n.type.name === 'paragraph') { const o = DE.paraEff(n.attrs).p.outline; if (o != null && n.textContent.trim() && !/^toc/i.test((DE.cur.styleMap.get(n.attrs.style) || {}).name || '')) out.push({ node: n, pos, level: o + 1, text: n.textContent.replace(/\s+/g, ' ').trim() }); return false; } return true; }); return out; };
  const instrOf = (n) => (n.type.name === 'atom' ? Store.all(n.attrs.xml).map((e) => (e.localName === 'instrText' ? e.textContent : '')).join('') : ''), fldOf = (n) => (n.type.name === 'atom' && n.attrs.kind === 'mark' ? Store.all(n.attrs.xml).map((e) => (e.localName === 'fldChar' ? at(e, 'fldCharType') : '')).join('') : '');
  // Finds the paragraphs that make up a table of contents.
  DE.findToc = (doc) => {
    let hit = null;
    const scan = (parent, off) => { let open = null, depth = 0; parent.forEach((n, o, i) => { if (hit) return; if (n.type.name === 'wrapper') { scan(n, off + o + 1); return; } if (n.type.name !== 'paragraph') return; n.forEach((c) => { const f = fldOf(c); if (f === 'begin') depth++; if (/^\s*TOC\b/.test(instrOf(c)) && !open) open = { from: off + o, i, instr: instrOf(c), depth, label: DE.cur.styleMap.get(n.attrs.style) }; if (f === 'end') { if (open && depth === open.depth && !hit) hit = { ...open, to: off + o + n.nodeSize, last: n }; depth--; } }); }); };
    scan(doc, 0); return hit;
  };
  function tocStyle(level) {
    const d = DE.cur, name = 'toc ' + level, have = d.styleByName(name); if (have) return have.id;
    const id = d.ensureStyle(name), el = d.styleMap.get(id).el, x = el.ownerDocument; 
    el.append(mk(x, 'pPr', null, mk(x, 'spacing', { after: 60 }), mk(x, 'ind', { left: 220 * (level - 1) })));
    const q = kid(el, 'qFormat'); if (q) q.remove(); d.styleCache.clear(); d.readStyles(); if (d.onStyles) d.onStyles(); return id;
  }
  const entries = (tr, instr, pages) => {
    const d = DE.cur, N = S().nodes, x = d.xml, range = /\\o\s*"(\d)-(\d)"/.exec(instr) || [0, 1, 3], list = DE.headings(tr.doc).filter((h) => h.level >= +range[1] && h.level <= +range[2] && h.text !== 'Contents');
    const ch = (t) => N.atom.create({ kind: 'mark', lvl: 'r', xml: Store.put(mk(x, 'fldChar', { fldCharType: t })) }), code = mk(x, 'instrText'); code.textContent = instr; code.setAttribute('xml:space', 'preserve');
    let top = d.bmTop || 0; if (!top) { for (const e of x.getElementsByTagNameNS(W, 'bookmarkStart')) top = Math.max(top, +at(e, 'id') || 0); top += 5000; }
    const g = d.sectionList(tr.doc)[0], tabs = Store.put(mk(x, 'pPr', null, mk(x, 'tabs', null, mk(x, 'tab', { val: 'right', leader: 'dot', pos: g.w - g.left - g.right }))));
    const out = list.map((h) => {
      const node = tr.doc.nodeAt(h.pos); let name = null;
      node.forEach((c) => c.marks.forEach((m) => { if (m.type.name === 'bm' && /^_Toc/.test(m.attrs.name)) name = name || m.attrs.name; })); if (!name && node.attrs.bm) for (const e of Store.all(node.attrs.bm)) if (/^_Toc/.test(at(e, 'name') || '')) name = at(e, 'name');
      if (!name) { const id = String(++top); name = '_Toc' + (4e8 + top + Math.floor(Math.random() * 1e6) * 100); tr.setNodeMarkup(h.pos, null, { ...node.attrs, bm: Store.put([...Store.all(node.attrs.bm), mk(x, 'bookmarkStart', { id, name }), mk(x, 'bookmarkEnd', { id })]) }); }
      const link = [S().marks.link.create({ anchor: name })], no = pages ? pages.noOf(pages.pageOfPos(h.pos)) : 1, fld = mk(x, 'fldSimple', { instr: ` PAGEREF ${name} \\h ` }, mk(x, 'r', null, Object.assign(mk(x, 't'), { textContent: String(no) }))), lab = h.label ? [S().text(h.label, link), N.tab.create(null, null, link)] : [];
      return N.paragraph.create({ style: tocStyle(h.level), ppr: tabs }, [...lab, S().text(h.text, link), N.tab.create(null, null, link), N.atom.create({ kind: 'field', lvl: 'p', text: String(no), xml: Store.put([fld]) }, null, link)]);
    });
    d.bmTop = top;
    if (!out.length) out.push(N.paragraph.create(null, S().text('No headings yet. Give your headings a heading style, then press Update.')));
    const first = out[0], last = out[out.length - 1]; out[0] = first.copy(first.content.addToStart(ch('separate')).addToStart(N.atom.create({ kind: 'mark', lvl: 'r', xml: Store.put(code) })).addToStart(ch('begin')));
    const end = out.length === 1 ? out[0] : last; out[out.length - 1] = end.copy(end.content.addToEnd(ch('end')));
    return out;
  };
  const withLabels = (doc) => { const L = new DE.Labels(DE.cur), m = new Map(); doc.descendants((n, pos) => { if (n.type.name === 'paragraph') { const l = L.next(n.attrs); if (l && l.lvl.fmt !== 'bullet') m.set(pos, l.text); return false; } return true; }); return m; };
  DE.headings = (doc) => { const m = withLabels(doc); return plainHeadings(doc).map((h) => ({ ...h, label: m.get(h.pos) || '' })); };
  DE.insertToc = (view, pages) => {
    const { state } = view, N = S().nodes, x = DE.cur.xml, tr = state.tr, $p = state.selection.$from, at_ = $p.depth ? $p.before(1) : 0;
    const box = mk(x, 'sdt', null, mk(x, 'sdtPr', null, mk(x, 'docPartObj', null, mk(x, 'docPartGallery', { val: 'Table of Contents' }), mk(x, 'docPartUnique'))), mk(x, 'sdtContent'));
    const list = entries(tr, ' TOC \\o "1-3" \\h \\z \\u ', null), head = N.paragraph.create({ after: 120 }, S().text('Contents', [S().marks.bold.create({ v: true }), S().marks.size.create({ v: 14 })]));
    tr.insert(at_, N.wrapper.create({ xml: Store.put(box, true) }, [head, ...list]));
    view.dispatch(tr.setMeta('notrack', true).scrollIntoView()); pages.run(); DE.updateToc(view, pages, true);
  };
  DE.updateToc = (view, pages, quiet) => {
    const t = DE.findToc(view.state.doc); if (!t) return false; pages.run(); const tr = view.state.tr, list = entries(tr, t.instr, pages);
    tr.replaceWith(t.from, t.to, list); if (quiet) tr.setMeta('addToHistory', false); view.dispatch(tr.setMeta('notrack', true)); return true;
  };

  // ---- pictures ----
  const drOf = (el) => DE.Drawing.drawingOf(el), part = (e, n) => [...e.children].find((c) => c.localName === n) || null;
  const tweak = (view, pos, fn) => { const n = view.state.doc.nodeAt(pos), el = Store.get(n.attrs.xml).cloneNode(true), dr = drOf(el); if (!dr) return false; const more = fn(dr, dr.firstElementChild, n.attrs) || {}; const tr = view.state.tr.setNodeMarkup(pos, null, { ...n.attrs, ...more, xml: Store.put(el) }, n.marks); view.dispatch(tr.setSelection(PM.state.NodeSelection.create(tr.doc, pos))); return true; };
  DE.pictureAlt = (view, pos, alt) => tweak(view, pos, (dr, box) => { const p = part(box, 'docPr'); if (p) { if (alt) p.setAttribute('descr', alt); else p.removeAttribute('descr'); } return { alt }; });
  // side: null keeps the picture in the line of text; left and right let the text flow around it.
  DE.pictureSide = (view, pos, side) => tweak(view, pos, (dr, box, a) => {
    const wp = NS.WP, x = dr.ownerDocument, el = (n, attrs, ...c) => { const e = x.createElementNS(wp, 'wp:' + n); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...c); return e; }, keep = (n) => part(box, n), w = Math.round(a.w * EMU), h = Math.round(a.h * EMU);
    const ext = el('extent', { cx: w, cy: h }), pr = keep('docPr') || el('docPr', { id: 1, name: 'Picture' }), nv = keep('cNvGraphicFramePr'), g = keep('graphic'), ee = keep('effectExtent'); let out;
    if (!side) out = el('inline', { distT: 0, distB: 0, distL: 0, distR: 0 }, ext, ...(ee ? [ee] : []), pr, ...(nv ? [nv] : []), g); else {
      const t = (n, v) => { const e = el(n, {}); e.textContent = v; return e; };
      out = el('anchor', { distT: 45720, distB: 45720, distL: 114300, distR: 114300, simplePos: 0, relativeHeight: 251658240, behindDoc: 0, locked: 0, layoutInCell: 1, allowOverlap: 1 }, el('simplePos', { x: 0, y: 0 }), el('positionH', { relativeFrom: 'column' }, t('align', side)), el('positionV', { relativeFrom: 'paragraph' }, t('posOffset', 0)), ext, ...(ee ? [ee] : []), el('wrapSquare', { wrapText: 'bothSides' }), pr, ...(nv ? [nv] : []), g);
    }
    box.replaceWith(out); return { float: side, spot: null };
  });
  DE.pictureSwap = async (view, pos, file) => {
    const keep = view.state.doc.nodeAt(pos), box = { v: null }, fake = { state: view.state, dispatch: (tr) => { tr.doc.descendants((n) => { if (n.type.name === 'image' && !box.v && n.attrs.src && ![...srcs].includes(n.attrs.src)) box.v = n; return !box.v; }); } }, srcs = new Set(); view.state.doc.descendants((n) => { if (n.type.name === 'image' && n.attrs.src) srcs.add(n.attrs.src); return true; });
    await DE.insertImage(fake, file, pos); if (!box.v) return;
    const a = box.v.attrs, id = drOf(Store.get(a.xml)).getElementsByTagNameNS(A, 'blip')[0].getAttributeNS(R, 'embed');
    tweak(view, pos, (dr) => { const b = dr.getElementsByTagNameNS(A, 'blip')[0]; b.setAttributeNS(R, 'r:embed', id); [...b.children].forEach((c) => { if (c.localName === 'extLst') c.remove(); }); const sr = dr.getElementsByTagNameNS(A, 'srcRect')[0]; if (sr) sr.remove(); return { src: a.src, w: keep.attrs.w, h: Math.max(1, Math.round((keep.attrs.w * a.h) / a.w)), drawn: false }; });
  };
  // The chart or shape as a sharp vector picture.
  DE.pieceSvg = (a) => { const p = DE.Drawing.piece(a.xml, a.w, a.h, a.part), s = p && p.querySelector('.cht svg'); if (!s) return null; s.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); if (!s.getAttribute('viewBox')) s.setAttribute('viewBox', `0 0 ${a.w} ${a.h}`); s.setAttribute('width', a.w); s.setAttribute('height', a.h); return new XMLSerializer().serializeToString(s); };

  // ---- saving as other kinds of files ----
  const b64 = async (u) => { const i = new Image(); await new Promise((ok, bad) => { i.onload = ok; i.onerror = bad; i.src = u; }); const c = document.createElement('canvas'), k = Math.min(1, 1800 / i.naturalWidth); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/png'); };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  DE.exportAs = async (doc, kind, title) => {
    const html = kind === 'html', md = kind === 'md', L = new DE.Labels(DE.cur), notes = [], pics = new Map();
    if (html) { const todo = []; doc.descendants((n) => { if (n.type.name === 'image' && n.attrs.src && !n.attrs.drawn) todo.push(n.attrs.src); return true; }); for (const u of new Set(todo)) try { pics.set(u, await b64(u)); } catch (e) { /* left out */ } }
    const mdText = (t) => t.replace(/([\\`*_[\]<>])/g, '\\$1'), has = (r, m, k) => { const x = m.find((q) => q.type.name === k); return x ? x.attrs.v : r[k]; };
    const noteText = (key) => { const q = DE.cur.noteEl(key); return q && q.el ? kids(q.el, 'p').map((p) => [...p.getElementsByTagNameNS(W, 't')].map((t) => t.textContent).join('')).join(' ').trim() : ''; };
    const inline = (p, eff) => { let out = '', run = null;
      const flush = () => { if (!run) return; let t = run.t; const [lead, core, tail] = [/^\s*/.exec(t)[0], t.trim(), /\s*$/.exec(t)[0]]; if (!core) { out += html ? esc(t) : t; run = null; return; } let s = html ? esc(core) : md ? mdText(core) : core; const f = run.f;
        if (md) { if (f.b) s = `**${s}**`; if (f.i) s = `*${s}*`; if (f.s) s = `~~${s}~~`; if (f.v) s = f.v === 'superscript' ? `<sup>${s}</sup>` : `<sub>${s}</sub>`; if (f.h) s = `[${s}](${f.h})`; }
        if (html) { if (f.b) s = `<strong>${s}</strong>`; if (f.i) s = `<em>${s}</em>`; if (f.u) s = `<u>${s}</u>`; if (f.s) s = `<s>${s}</s>`; if (f.v) s = f.v === 'superscript' ? `<sup>${s}</sup>` : `<sub>${s}</sub>`; if (f.c) s = `<span style="color:#${f.c}">${s}</span>`; if (f.hl) s = `<mark>${s}</mark>`; if (f.h) s = `<a href="${esc(f.h)}">${s}</a>`; }
        out += lead + s + tail; run = null; };
      p.forEach((n) => {
        const tm = n.marks.find((m) => m.type.name === 'track'); if (tm && !/ins|To/.test(tm.attrs.kind)) return;
        if (n.isText || n.type.name === 'tab' || (n.type.name === 'atom' && /^(field|control|sym)$/.test(n.attrs.kind))) {
          const r = eff.r, st = eff.styleP.outline != null, lk = n.marks.find((m) => m.type.name === 'link'), c = has(r, n.marks, 'color'), f = { b: !st && !!has(r, n.marks, 'bold'), i: !!has(r, n.marks, 'italic'), u: !lk && !!has({}, n.marks, 'ul') && has({}, n.marks, 'ul') !== 'none', s: !!has(r, n.marks, 'strike'), v: has(r, n.marks, 'vert'), h: lk ? DE.safeUrl(lk.attrs.href) : '', c: html && !st && c && c !== 'auto' && c !== '000000' ? c : '', hl: !!has({}, n.marks, 'hl') };
          if (f.v === 'baseline') f.v = null; const key = JSON.stringify(f), t = n.isText ? n.text : n.type.name === 'tab' ? (kind === 'txt' ? '\t' : ' ') : n.attrs.text; if (run && run.key === key) run.t += t; else { flush(); run = { key, f, t }; } return;
        }
        flush(); const a = n.attrs;
        if (n.type.name === 'hard_break') out += html ? '<br>' : md ? '  \n' : '\n';
        else if (n.type.name === 'atom' && a.kind === 'math') { const e = Store.get(a.xml), tex = DE.mathToTex(e), big = e.localName === 'oMathPara'; out += html ? DE.math(e).outerHTML : md && tex ? (big ? `$$${tex}$$` : `$${tex}$`) : a.text; }
        else if (n.type.name === 'atom' && a.kind === 'note') { const e = Store.get(a.xml), k = e.localName[0] + at(e, 'id'); let i = notes.findIndex((q) => q.k === k); if (i < 0) i = notes.push({ k, t: noteText(k) }) - 1; out += html ? `<sup><a href="#n${i + 1}" id="r${i + 1}">${i + 1}</a></sup>` : md ? `[^${i + 1}]` : `[${i + 1}]`; }
        else if (n.type.name === 'image') { const svg = DE.pieceSvg(a); if (html) out += svg ? svg.replace('<svg', `<svg role="img" aria-label="${esc(a.alt || 'Chart')}"`) : pics.has(a.src) ? `<img src="${pics.get(a.src)}" width="${a.w}" alt="${esc(a.alt)}">` : ''; else out += md ? `*(Picture${a.alt ? ': ' + a.alt : ''})*` : `[Picture${a.alt ? ': ' + a.alt : ''}]`; }
      }); flush(); return out; };
    const lists = [], close = (n, out) => { while (lists.length > n) out.push(`</li></${lists.pop()}>`); };
    const blocks = (parent, out, cell) => { parent.forEach((n) => {
      if (n.type.name === 'wrapper') { blocks(n, out, cell); return; }
      if (n.type.name === 'table') {
        if (html) { close(0, out); out.push('<table>'); n.forEach((r) => { out.push('<tr>'); r.forEach((c) => { const q = []; blocks(c, q, true); close(0, q); out.push(`<td${c.attrs.colspan > 1 ? ` colspan="${c.attrs.colspan}"` : ''}${c.attrs.rowspan > 1 ? ` rowspan="${c.attrs.rowspan}"` : ''}>${q.join('')}</td>`); }); out.push('</tr>'); }); out.push('</table>'); return; }
        const m = PM.tables.TableMap.get(n), seen = new Set(), rows = Array.from({ length: m.height }, (_, r) => Array.from({ length: m.width }, (_x, c) => { const p = m.map[r * m.width + c]; if (seen.has(p)) return ''; seen.add(p); const q = []; blocks(n.nodeAt(p), q, true); return q.filter(Boolean).join(md ? '<br>' : ' ').replace(/\n+/g, md ? '<br>' : ' ').replace(/\|/g, md ? '\\|' : '|'); }));
        out.push(md ? [rows[0], rows[0].map(() => '---'), ...rows.slice(1)].map((r) => `| ${r.join(' | ')} |`).join('\n') : rows.map((r) => r.join('\t')).join('\n')); return;
      }
      if (n.type.name !== 'paragraph') { if (n.attrs.text) out.push(html ? `<p>${esc(n.attrs.text)}</p>` : n.attrs.text); return; }
      const eff = DE.paraEff(n.attrs), lab = L.next(n.attrs), lv = eff.p.outline ?? (/^title$/i.test((DE.cur.styleMap.get(n.attrs.style) || {}).name || '') ? 0 : null), t = inline(n, eff), depth = lab ? DE.cur.listOf(n.attrs).ilvl : 0;
      if (lv != null && lv < 6 && !cell) { if (html) { close(0, out); out.push(`<h${lv + 1}>${lab ? esc(lab.text) + ' ' : ''}${t}</h${lv + 1}>`); } else out.push((md ? '#'.repeat(lv + 1) + ' ' : '') + (lab ? lab.text + ' ' : '') + t); return; }
      if (lab) { const bullet = lab.lvl.fmt === 'bullet'; if (html) { const tag = bullet ? 'ul' : 'ol'; if (lists.length > depth + 1) close(depth + 1, out); if (lists.length === depth + 1) { if (lists[depth] !== tag) { close(depth, out); } else out.push('</li>'); } while (lists.length < depth + 1) { lists.push(tag); out.push(`<${tag}>`); if (lists.length < depth + 1) out.push('<li>'); } out.push(`<li>${t}`); } else out.push('  '.repeat(depth) + (md ? (bullet ? '- ' : /^\d+[.)]$/.test(lab.text) ? lab.text.replace(')', '.') + ' ' : '1. ') : (bullet ? '• ' : lab.text + ' ')) + t + '\u0000'); return; }
      if (html) { close(0, out); const al = eff.p.align; out.push(t.trim() ? `<p${al && al !== 'left' && al !== 'justify' ? ` style="text-align:${al}"` : ''}>${t}</p>` : ''); } else if (t.trim() || !md) out.push(t);
    }); };
    const out = []; blocks(doc, out); if (html) close(0, out);
    if (!html) { let s = ''; out.forEach((l, i) => { const li = l.endsWith('\u0000'); s += (li ? l.slice(0, -1) : l) + (kind === 'txt' ? '\n' : li && out[i + 1] && out[i + 1].endsWith('\u0000') ? '\n' : '\n\n'); }); if (notes.length) s += '\n' + notes.map((q, i) => (md ? `[^${i + 1}]: ${q.t}` : `[${i + 1}] ${q.t}`)).join('\n') + '\n'; return s; }
    return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n<style>body{max-width:44rem;margin:3rem auto;padding:0 1.2rem;font:1.05rem/1.6 ${esc(DE.cssFont(DE.cur.defaults.r.font)).replace(/&quot;/g, "'")};color:#1a1a1a}img,svg{max-width:100%;height:auto}table{border-collapse:collapse;margin:1rem 0}td{border:1px solid #bbb;padding:.35rem .6rem;vertical-align:top}td p{margin:0}h1,h2,h3,h4{line-height:1.25;margin:1.8em 0 .5em}</style>\n</head>\n<body>\n${out.filter(Boolean).join('\n')}\n${notes.length ? `<hr>\n<ol>${notes.map((q, i) => `<li id="n${i + 1}">${esc(q.t)} <a href="#r${i + 1}">↩</a></li>`).join('')}</ol>\n` : ''}</body>\n</html>\n`;
  };

  // ---- checking a document ----
  // Each finding says what is wrong, where it is, and can carry a one-click fix.
  DE.checkDocument = (view) => {
    const { doc } = view.state, out = [], add = (group, text, from, to, fix, label) => out.push({ group, text, from, to, fix, label });
    let last = 0; const heads = DE.headings(doc); heads.forEach((h, i) => { if (last && h.level > last + 1) add('Headings', `"${h.text.slice(0, 50)}" jumps from level ${last} to level ${h.level}.`, h.pos, h.pos + h.node.nodeSize); last = h.level; if (/[.:;]$/.test(h.text) && !/\.\.\.$/.test(h.text)) add('Headings', `"${h.text.slice(0, 50)}" ends with "${h.text.slice(-1)}".`, h.pos, h.pos + h.node.nodeSize); if (i && heads[i - 1].text.toLowerCase() === h.text.toLowerCase()) add('Headings', `"${h.text.slice(0, 50)}" appears twice in a row.`, h.pos, h.pos + h.node.nodeSize); });
    const cut = (from, to, text) => () => { const tr = view.state.tr; if (text) tr.replaceWith(from, to, S().text(text, tr.doc.resolve(from + 1).marks())); else tr.delete(from, to); view.dispatch(tr); };
    let blanks = 0, blankAt = 0, long = 0; const caps = new Map();
    doc.descendants((n, pos, parent) => {
      if (n.type.name === 'image' && !n.attrs.alt && (n.attrs.src || n.attrs.drawn) && n.attrs.w > 24) add('Pictures without a description', 'People who cannot see this picture have no words for it.', pos, pos + 1, null, 'alt');
      if (n.type.name !== 'paragraph') return true;
      const t = n.textBetween(0, n.content.size, null, () => '\ufffc'), same = t.length === n.content.size, p = pos + 1, eff = DE.paraEff(n.attrs);
      if (!n.content.size && parent.type.name === 'doc') { blanks++; if (blanks === 3) { blankAt = pos; add('Spacing', 'Several empty lines in a row. A page break or paragraph spacing holds its place better.', blankAt, pos + 2); } } else blanks = 0;
      if (!same) return false; let m;
      for (const re = /(\S)( {2,})(?=\S)/g; (m = re.exec(t));) { const a = p + m.index + 1, b = a + m[2].length; if (!/[.!?]/.test(m[1]) || m[2].length > 2) add('Spacing', `Extra spaces after "${t.slice(Math.max(0, m.index - 18), m.index + 1).trim()}".`, a, b, cut(a, b, ' '), 'Fix'); }
      for (const re = /(\S) +([,.;:!?])(?=\s|$)/g; (m = re.exec(t));) { const a = p + m.index + 1, b = p + m.index + m[0].length - 1; if (m[2] !== '.' || !/^ +\.\d/.test(t.slice(m.index + 1))) add('Spacing', `Space before "${m[2]}" after "${t.slice(Math.max(0, m.index - 18), m.index + 1).trim()}".`, a, b, cut(a, b), 'Fix'); }
      for (const re = /(?<![\p{L}\p{N}'’\-])([\p{L}]{2,})\s+(\1)(?![\p{L}\p{N}'’\-])/giu; (m = re.exec(t));) if (!/^(that|had|very|bye|no|so|blah|ha)$/i.test(m[1])) { const a = p + m.index + m[1].length, b = p + m.index + m[0].length; add('Repeated words', `"${m[0]}"`, a, b, cut(a, b), 'Fix'); }
      if (/Error! (Reference|Bookmark)/i.test(t)) add('Broken references', t.slice(0, 80), p, p + n.content.size);
      n.forEach((c, o) => { if (c.type.name === 'atom' && /Error!/.test(c.attrs.text)) add('Broken references', c.attrs.text.slice(0, 80), p + o, p + o + 1); });
      // Letters that hardly stand out from the page
      n.forEach((c, o) => { if (!c.isText || !c.text.trim()) return; const cm = c.marks.find((k) => k.type.name === 'color'), hl = c.marks.find((k) => k.type.name === 'hl'), col = cm ? cm.attrs.v : eff.r.color; if (!col || col === 'auto' || (hl && hl.attrs.v !== 'none')) return; const $p = doc.resolve(pos); for (let d = $p.depth; d >= 0; d--) if ($p.node(d).type.name === 'table_cell') return; if (DE.shadeCss(Store.get(n.attrs.ppr)) || !DE.lumOf) return; const l = DE.lumOf(col), k = 1.05 / (l + 0.05); if (k < 2.6) { const key = col; caps.set(key, (caps.get(key) || 0) + 1); if (caps.get(key) === 1) add('Hard to read', `Text in a very light color: "${c.text.trim().slice(0, 50)}"`, p + o, p + o + c.nodeSize); } });
      for (const s of t.split(/(?<=[.!?])\s+(?=\p{Lu})/u)) { const w = (s.match(/[\p{L}\p{N}]+/gu) || []).length; if (w > 45) { long++; const i = t.indexOf(s); if (long <= 12) add('Long sentences', `${w} words: "${s.slice(0, 70)}…"`, p + i, p + i + s.length); } }
      return false;
    });
    const open = DE.changeList(doc).length, com = DE.cur.commentList().filter((c) => DE.commentRange(doc, c.id)).length;
    if (open) add('Before you share it', `${open} tracked change${open > 1 ? 's are' : ' is'} still waiting for a decision.`, 0, 0, null, 'review'); if (com) add('Before you share it', `${com} comment${com > 1 ? 's are' : ' is'} still in the file.`, 0, 0, null, 'review');
    const toc = DE.findToc(doc); if (toc) { const inside = []; doc.nodesBetween(toc.from, toc.to, (n) => { if (n.type.name === 'paragraph') { inside.push(n.textContent.replace(/\s+/g, ' ').trim()); return false; } return true; }); const missing = heads.filter((h) => h.level <= 3 && h.pos > toc.to && !inside.some((s) => s.includes(h.text))); if (missing.length) add('Table of contents', `It does not list "${missing[0].text.slice(0, 50)}"${missing.length > 1 ? ` and ${missing.length - 1} more` : ''}.`, toc.from, toc.to, null, 'toc'); }
    return out;
  };

  DE.SYMBOLS = [['Common', '– — … • · ′ ″ ° ± × ÷ ≈ ≠ ≤ ≥ ∞ √ ∑ ∏ ∫ ∂ ∆ ∇ ← → ↑ ↓ ↔ ⇌ ⇒ § ¶ † ‡ © ® ™ € £ ¥ ₹ ¢ ½ ¼ ¾ ⅓ ‰ ✓ ✗ ★ ☐ ☑'], ['Greek', 'α β γ δ ε ζ η θ ι κ λ μ ν ξ π ρ σ τ υ φ χ ψ ω Γ Δ Θ Λ Ξ Π Σ Φ Ψ Ω'], ['Science', 'µ Å ℃ Ω ⁰ ¹ ² ³ ⁴ ⁵ ⁶ ⁻ ⁺ ₀ ₁ ₂ ₃ ₄ ♀ ♂ ⚥ ∈ ∉ ⊂ ∪ ∩ ∅ ∀ ∃ ∝ ⊥ ∥ ∠'], ['Letters', 'á à â ä ã å æ ç é è ê ë í î ï ñ ó ô ö õ ø œ ß ú ù û ü ý ÿ Á Ä Å Æ Ç É Ñ Ö Ø Ü š ž č ł ğ ş']];
})();
