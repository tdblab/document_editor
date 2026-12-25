// Changes to the parts of a Word file that sit beside the main text: headers, footers, footnotes, comments and text boxes.
(function () {
  const DE = window.DE, { NS, kid, kids, at, num, mk, Store } = DE, { W, R } = NS;
  const W14 = (DE.W14 = 'http://schemas.microsoft.com/office/word/2010/wordml'), W15 = 'http://schemas.microsoft.com/office/word/2012/wordml', MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006', XMLNS = 'http://www.w3.org/2000/xmlns/';
  const S = () => DE.schema, D = DE.DocFile.prototype;
  const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  DE.nowStamp = now;
  // The name shown on comments and tracked changes. It is kept by the browser on this computer only.
  DE.who = { get() { try { return localStorage.getItem('editor-name') || ''; } catch (e) { return DE.who.v || ''; } }, set(v) { DE.who.v = v; try { localStorage.setItem('editor-name', v); } catch (e) { /* not kept */ } } };

  // ---- reading a part for editing and writing it back ----
  // "box" is the element whose blocks are edited, "path" the file it lives in.
  DE.readPart = (d, path, box) => { const r = new DE.Reader(d, path); let nodes = r.blocks(box); if (!nodes.length) nodes = [S().nodes.paragraph.create()]; return { path, box, orig: r.orig, doc: S().nodes.doc.create(null, nodes) }; };
  DE.writePart = (d, p, doc) => {
    if (doc.eq(p.doc)) return false;
    const list = new DE.Writer(d, doc, { xml: p.box.ownerDocument, orig: p.orig, base: p.box }).fill();
    p.box.replaceChildren(...list);
    const n = p.box.localName;
    if ((n === 'footnote' || n === 'endnote') && !p.box.getElementsByTagNameNS(W, n + 'Ref').length) {
      let first = kid(p.box, 'p'); if (!first) p.box.prepend((first = mk(p.box.ownerDocument, 'p')));
      const r = mk(first.ownerDocument, 'r', null, mk(first.ownerDocument, 'rPr', null, mk(first.ownerDocument, 'vertAlign', { val: 'superscript' })), mk(first.ownerDocument, n + 'Ref')), pr = kid(first, 'pPr');
      if (pr) pr.after(r); else first.prepend(r);
    }
    d.touched.add(p.path); d.bump();
    return true;
  };
  D.bump = function () { this.partRev = (this.partRev || 0) + 1; };
  D.remember = function (kind, id) { this.made = this.made || { comment: new Set(), footnote: new Set(), endnote: new Set() }; this.made[kind].add(id); };

  // ---- headers and footers ----
  const SECT = 'headerReference footerReference footnotePr endnotePr type pgSz pgMar paperSrc pgBorders lnNumType pgNumType cols formProt vAlign noEndnote titlePg textDirection bidi rtlGutter docGrid printerSettings sectPrChange'.split(' ');
  const putSect = (s, el) => { const rank = (e) => { const i = SECT.indexOf(e.localName); return i < 0 ? 99 : i; }, old = !/Reference$/.test(el.localName) && kid(s, el.localName); if (old) { old.replaceWith(el); return el; } s.insertBefore(el, [...s.children].find((c) => rank(c) > rank(el)) || null); return el; };
  // Changes the page setup of one section, or of all of them. The change can be undone like any other.
  DE.editSections = (state, which, fn) => {
    const tr = state.tr, list = [];
    const walk = (n, off) => n.forEach((c, o) => { if (c.type.name === 'paragraph') { if (c.attrs.ppr && kid(Store.get(c.attrs.ppr), 'sectPr')) list.push({ node: c, pos: off + o }); } else if (c.type.name === 'wrapper') walk(c, off + o + 1); });
    walk(state.doc, 0); list.push(null);
    list.forEach((e, i) => {
      if (which !== 'all' && which !== i) return;
      if (e) { const p = Store.get(e.node.attrs.ppr).cloneNode(true); fn(kid(p, 'sectPr'), i); tr.setNodeMarkup(e.pos, null, { ...e.node.attrs, ppr: Store.put(p, true) }); } else {
        const old = state.doc.attrs.sect ? Store.get(state.doc.attrs.sect) : DE.cur.sectPr, s = old ? old.cloneNode(true) : mk(DE.cur.xml, 'sectPr'); fn(s, i); tr.setDocAttribute('sect', Store.put(s, true));
      }
    });
    return tr;
  };
  DE.pageSetup = (s, o) => {
    const doc = s.ownerDocument, get = (n) => kid(s, n) || putSect(s, mk(doc, n)), set = (e, k, v) => e.setAttributeNS(W, 'w:' + k, Math.round(v));
    if (o.w) { const g = get('pgSz'); set(g, 'w', o.w); set(g, 'h', o.h); if (o.w > o.h) g.setAttributeNS(W, 'w:orient', 'landscape'); else g.removeAttributeNS(W, 'orient'); g.removeAttributeNS(W, 'code'); }
    if (o.top != null) { const m = get('pgMar'); for (const k of ['top', 'right', 'bottom', 'left']) set(m, k, o[k]); for (const [k, v] of [['header', 708], ['footer', 708], ['gutter', 0]]) if (at(m, k) == null) set(m, k, v); }
    if (o.titlePg != null) { const t = kid(s, 'titlePg'); if (t) t.remove(); if (o.titlePg) putSect(s, mk(doc, 'titlePg')); }
  };
  // Makes an empty header or footer and returns the transaction that puts it in use.
  DE.addHeader = (state, name, sect) => {
    const d = DE.cur, [kind, type] = name.split('-'); let n = 1; while (d.zip.has(`${d.dir}${kind}${n}.xml`) || d.parts.has(`${d.dir}${kind}${n}.xml`)) n++;
    const path = `${d.dir}${kind}${n}.xml`, tag = kind === 'header' ? 'hdr' : 'ftr', xml = DE.parseXml(`<w:${tag} xmlns:w="${W}" xmlns:r="${R}"><w:p/></w:${tag}>`);
    d.parts.set(path, xml); d.touched.add(path); d.zip.set(path, DE.toXml(xml));
    const id = d.addRel(kind, path, false, d.main); d.addType('Override', '/' + path, `application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml`);
    d.relMaps.set(path, new Map()); d.hf.set(id, { path, xml, rels: d.relMaps.get(path) }); d.bump();
    return { id, tr: DE.editSections(state, sect, (s) => { kids(s, kind + 'Reference').filter((o) => at(o, 'type') === type).forEach((o) => o.remove()); const e = mk(s.ownerDocument, kind + 'Reference', { type }); e.setAttributeNS(R, 'r:id', id); putSect(s, e); }) };
  };

  // ---- footnotes and endnotes ----
  D.addNote = function (kind) {
    if (!this[kind + 's']) {
      const sep = (id, type, tag) => `<w:${kind} w:type="${type}" w:id="${id}"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:${tag}/></w:r></w:p></w:${kind}>`;
      const path = this.addPart(kind + 's', kind + 's.xml', `<w:${kind}s xmlns:w="${W}" xmlns:r="${R}">${sep(-1, 'separator', 'separator')}${sep(0, 'continuationSeparator', 'continuationSeparator')}</w:${kind}s>`);
      this.relMaps.set(path, new Map());
    }
    const x = this[kind + 's'], id = String(Math.max(0, ...kids(x.documentElement, kind).map((e) => num(at(e, 'id')) || 0)) + 1);
    const rp = () => mk(x, 'rPr', null, mk(x, 'vertAlign', { val: 'superscript' })), st = this.styleByName(kind + ' text');
    const size = st ? null : mk(x, 'rPr', null, mk(x, 'sz', { val: 20 })), sp = mk(x, 't'); sp.textContent = ' '; sp.setAttribute('xml:space', 'preserve');
    x.documentElement.append(mk(x, kind, { id }, mk(x, 'p', null, st ? mk(x, 'pPr', null, mk(x, 'pStyle', { val: st.id })) : mk(x, 'pPr', null, mk(x, 'spacing', { after: 40, line: 240, lineRule: 'auto' })), mk(x, 'r', null, rp(), mk(x, kind + 'Ref')), mk(x, 'r', null, ...(size ? [size] : []), sp))));
    this.touched.add(this[kind + 'sPath']); this.remember(kind, id); this.bump();
    return id;
  };
  DE.insertNote = (kind) => (state, dispatch) => {
    const { $to } = state.selection; if ($to.parent.type.name !== 'paragraph') return false;
    const id = DE.cur.addNote(kind), x = DE.cur.xml, node = S().nodes.atom.create({ kind: 'note', lvl: 'r', text: '', xml: Store.put(mk(x, kind + 'Reference', { id })) }, null, [S().marks.vert.create({ v: 'superscript' })]);
    const tr = state.tr.insert($to.pos, node);
    dispatch(tr.setSelection(PM.state.TextSelection.create(tr.doc, $to.pos + 1)).scrollIntoView());
    return kind[0] + id;
  };
  D.noteEl = function (key) { const kind = key[0] === 'f' ? 'footnote' : 'endnote', x = this[kind + 's']; return x ? { kind, path: this[kind + 'sPath'], el: kids(x.documentElement, kind).find((e) => at(e, 'id') === key.slice(1)) } : null; };

  // ---- comments ----
  const paraId = () => (Math.floor(Math.random() * 0x7ffffff0) + 1).toString(16).toUpperCase().padStart(8, '0');
  const allow = (root, prefix, ns) => { root.setAttributeNS(XMLNS, 'xmlns:' + prefix, ns); root.setAttributeNS(XMLNS, 'xmlns:mc', MC); const l = (root.getAttributeNS(MC, 'Ignorable') || '').split(/\s+/).filter(Boolean); if (!l.includes(prefix)) l.push(prefix); root.setAttributeNS(MC, 'mc:Ignorable', l.join(' ')); };
  const textOf = (el) => kids(el, 'p').map((p) => [...p.getElementsByTagNameNS(W, '*')].map((t) => (t.localName === 't' ? t.textContent : t.localName === 'tab' ? '\t' : t.localName === 'br' ? '\n' : '')).join('')).join('\n').trim();
  D.commentEl = function (id) { return this.comments && kids(this.comments.documentElement, 'comment').find((e) => at(e, 'id') === id); };
  const keyOf = (c) => { const p = kids(c, 'p').pop(); return p ? p.getAttributeNS(W14, 'paraId') || '' : ''; };
  const exOf = (d, k) => (k && d.commentsExtended ? [...d.commentsExtended.documentElement.children].find((e) => e.getAttributeNS(W15, 'paraId') === k) : null);
  // All comments, with replies placed under the comment they answer.
  D.commentList = function () {
    if (!this.comments) return [];
    const list = kids(this.comments.documentElement, 'comment').map((c) => { const k = keyOf(c), ex = exOf(this, k); return { id: at(c, 'id'), who: at(c, 'author') || 'Unknown', when: at(c, 'date') || '', text: textOf(c), key: k, parent: ex ? ex.getAttributeNS(W15, 'paraIdParent') || '' : '', done: !!ex && /^(1|true)$/.test(ex.getAttributeNS(W15, 'done') || '') }; });
    const by = new Map(list.map((c) => [c.key, c])), top = [];
    for (const c of list) { c.replies = c.replies || []; const p = c.parent && by.get(c.parent); if (p && p !== c) { (p.replies = p.replies || []).push(c); c.under = p.id; } else top.push(c); }
    return top;
  };
  const exFor = (d, c) => {
    let k = keyOf(c); const x = c.ownerDocument;
    if (!k) { let p = kids(c, 'p').pop(); if (!p) c.append((p = mk(x, 'p'))); allow(x.documentElement, 'w14', W14); p.setAttributeNS(W14, 'w14:paraId', (k = paraId())); p.setAttributeNS(W14, 'w14:textId', '77777777'); d.touched.add(d.commentsPath); }
    if (!d.commentsExtended) { d.addPart('commentsExtended', 'commentsExtended.xml', `<w15:commentsEx xmlns:w15="${W15}"/>`, { fullType: 'http://schemas.microsoft.com/office/2011/relationships/commentsExtended' }); }
    let e = exOf(d, k); if (!e) { e = d.commentsExtended.createElementNS(W15, 'w15:commentEx'); e.setAttributeNS(W15, 'w15:paraId', k); e.setAttributeNS(W15, 'w15:done', '0'); d.commentsExtended.documentElement.append(e); }
    d.touched.add(d.commentsExtendedPath); return e;
  };
  const fillText = (c, text) => { const x = c.ownerDocument, k = keyOf(c); c.replaceChildren(...text.split('\n').map((l, i) => { const t = mk(x, 't'); t.textContent = l; t.setAttribute('xml:space', 'preserve'); return mk(x, 'p', null, ...(i ? [] : [mk(x, 'r', null, mk(x, 'annotationRef'))]), mk(x, 'r', null, t)); })); const p = kids(c, 'p').pop(); p.setAttributeNS(W14, 'w14:paraId', k || paraId()); p.setAttributeNS(W14, 'w14:textId', '77777777'); };
  D.addComment = function (text, under) {
    if (!this.comments) this.addPart('comments', 'comments.xml', `<w:comments xmlns:w="${W}"/>`);
    const x = this.comments, who = DE.who.get() || 'Me', id = String(Math.max(-1, ...kids(x.documentElement, 'comment').map((e) => num(at(e, 'id')) ?? -1)) + 1);
    allow(x.documentElement, 'w14', W14);
    const c = mk(x, 'comment', { id, author: who, date: now(), initials: who.split(/\s+/).map((s) => s[0]).join('').slice(0, 3).toUpperCase() || 'M' });
    fillText(c, text); x.documentElement.append(c);
    if (under != null) { const p = this.commentEl(under); if (p) { exFor(this, p); exFor(this, c).setAttributeNS(W15, 'w15:paraIdParent', keyOf(p)); } } else if (this.commentsExtended) exFor(this, c);
    this.touched.add(this.commentsPath); this.remember('comment', id); this.bump();
    return id;
  };
  D.editComment = function (id, text) { const c = this.commentEl(id); if (!c) return; fillText(c, text); this.touched.add(this.commentsPath); this.bump(); };
  D.resolveComment = function (id, on) { const c = this.commentEl(id); if (!c) return; exFor(this, c).setAttributeNS(W15, 'w15:done', on ? '1' : '0'); this.bump(); };
  // The comment's mark covers the chosen words; the comment itself hangs on a small flag after them.
  DE.markComment = (state, id, from, to) => {
    const tr = state.tr, ref = S().nodes.atom.create({ kind: 'comment', lvl: 'r', text: id, xml: Store.put(mk(DE.cur.xml, 'commentReference', { id })) });
    if (to > from) tr.addMark(from, to, S().marks.cmt.create({ id }));
    return tr.insert(to, ref).setMeta('notrack', true);
  };
  DE.commentRange = (doc, id) => { let from = null, to = null, flag = null; doc.descendants((n, pos) => { if (!n.isInline) return true; if (n.marks.some((m) => m.type.name === 'cmt' && m.attrs.id === id)) { if (from == null) from = pos; to = pos + n.nodeSize; } if (n.type.name === 'atom' && n.attrs.kind === 'comment' && n.attrs.text === id) flag = pos; return true; }); return from == null && flag == null ? null : { from: from ?? flag, to: to ?? flag, flag }; };
  DE.unmarkComment = (state, ids) => { const tr = state.tr, cut = []; state.doc.descendants((n, pos) => { if (n.isInline) { n.marks.forEach((m) => { if (m.type.name === 'cmt' && ids.includes(m.attrs.id)) tr.removeMark(pos, pos + n.nodeSize, m); }); if (n.type.name === 'atom' && n.attrs.kind === 'comment' && ids.includes(n.attrs.text)) cut.push(pos); } return true; }); cut.reverse().forEach((p) => tr.delete(p, p + 1)); return tr.setMeta('notrack', true); };

  // ---- text boxes ----
  // The words of a text box live inside the drawing, so the drawing is copied, changed and put back.
  DE.readBox = (d, node, i) => { const el = Store.get(node.attrs.xml).cloneNode(true), box = DE.Drawing.textBoxes(el)[i]; return box ? { ...DE.readPart(d, node.attrs.part || d.main, box), el } : null; };
  DE.writeBox = (d, p, doc) => {
    if (doc.eq(p.doc)) return null;
    const i = DE.Drawing.textBoxes(p.el).indexOf(p.box), list = new DE.Writer(d, doc, { xml: p.box.ownerDocument, orig: p.orig, base: p.box }).fill();
    p.box.replaceChildren(...list);
    // Older programs read a second copy of the same box.
    const fb = p.el.localName === 'AlternateContent' && [...p.el.children].find((c) => c.localName === 'Fallback'), twin = fb && fb.getElementsByTagNameNS(W, 'txbxContent')[i];
    if (twin) twin.replaceChildren(...[...p.box.childNodes].map((n) => n.cloneNode(true)));
    return Store.put(p.el);
  };
  // Settings that a program should remember about the file, such as "keep track of changes".
  D.setTracking = function (on) {
    this.track = on;
    if (!this.settings) { if (!on) return; this.addPart('settings', 'settings.xml', `<w:settings xmlns:w="${W}"/>`); }
    const root = this.settings.documentElement, old = kid(root, 'trackRevisions'); if (!!old === on) return;
    if (old) old.remove(); else { const before = 'writeProtection view zoom removePersonalInformation removeDateAndTime doNotDisplayPageBoundaries displayBackgroundShape printPostScriptOverText printFractionalCharacterWidth printFormsData embedTrueTypeFonts embedSystemFonts saveSubsetFonts saveFormsData mirrorMargins alignBordersAndEdges bordersDoNotSurroundHeader bordersDoNotSurroundFooter gutterAtTop hideSpellingErrors hideGrammaticalErrors activeWritingStyle proofState formsDesign attachedTemplate linkStyles stylePaneFormatFilter stylePaneSortMethod documentType mailMerge revisionView'.split(' '); root.insertBefore(mk(this.settings, 'trackRevisions'), [...root.children].find((c) => !before.includes(c.localName)) || null); }
    this.touched.add(this.settingsPath); this.bump();
  };
})();
