// Typing inside a shape or a table cell, and changing the look of text.
(function () {
  const DE = window.DE, { NS, pKid: kid, pKids: kids, pEl: el } = DE, { A, R } = NS, { model, state, view: V, commands: C, keymap, history: H } = PM;
  const ser = (e) => (e ? new XMLSerializer().serializeToString(e) : ''), memo = new Map(), parse = (s) => { if (!s) return null; let e = memo.get(s); if (!e) { e = DE.parseXml(s).documentElement; memo.set(s, e); if (memo.size > 3000) memo.clear(); } return e; };
  const at = (e, n) => (e ? e.getAttribute(n) : null);

  // ---- changing looks in the file's own terms ----
  const RORD = ['ln', 'noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill', 'effectLst', 'effectDag', 'highlight', 'uLnTx', 'uLn', 'uFillTx', 'uFill', 'latin', 'ea', 'cs', 'sym', 'hlinkClick', 'hlinkMouseOver', 'rtl', 'extLst'], PORD = ['lnSpc', 'spcBef', 'spcAft', 'buClrTx', 'buClr', 'buSzTx', 'buSzPct', 'buSzPts', 'buFontTx', 'buFont', 'buNone', 'buAutoNum', 'buChar', 'buBlip', 'tabLst', 'defRPr', 'extLst'];
  const put = (host, child, order) => { const i = order.indexOf(child.localName), next = kids(host).find((c) => order.indexOf(c.localName) > i); host.insertBefore(child, next || null); }, drop = (host, ...n) => kids(host).forEach((c) => { if (n.includes(c.localName)) c.remove(); });
  // "k" can be: bold, italic, ul, strike, size, color, font, base, hl, link
  DE.tweakRun = (r, k, rel) => {
    const d = r.ownerDocument, s = (n, v) => { if (v == null) r.removeAttribute(n); else r.setAttribute(n, v); };
    if ('bold' in k) s('b', k.bold ? 1 : 0); if ('italic' in k) s('i', k.italic ? 1 : 0); if ('ul' in k) s('u', k.ul ? 'sng' : 'none'); if ('strike' in k) s('strike', k.strike ? 'sngStrike' : 'noStrike'); if ('size' in k) s('sz', Math.round(k.size * 100)); if ('grow' in k) s('sz', Math.max(100, Math.round((+at(r, 'sz') || k.from || 1800) * k.grow / 100) * 100)); if ('base' in k) s('baseline', k.base || null);
    if ('color' in k) { drop(r, 'noFill', 'solidFill', 'gradFill', 'pattFill', 'blipFill'); if (k.color) put(r, el(d, 'a:solidFill', null, clr(d, k.color)), RORD); } if ('hl' in k) { drop(r, 'highlight'); if (k.hl) put(r, el(d, 'a:highlight', null, clr(d, k.hl)), RORD); } if ('font' in k) { drop(r, 'latin', 'cs', 'sym'); if (k.font) { put(r, el(d, 'a:latin', { typeface: k.font }), RORD); put(r, el(d, 'a:cs', { typeface: k.font }), RORD); } } if ('link' in k) { drop(r, 'hlinkClick'); if (k.link) put(r, el(d, 'a:hlinkClick', { 'r:id': rel }), RORD); }
    if (k.clear) { for (const a of [...r.attributes]) if (!/^(lang|xmlns)/.test(a.name)) r.removeAttribute(a.name); drop(r, ...RORD.filter((n) => n !== 'hlinkClick')); } r.removeAttribute('dirty'); r.removeAttribute('err');
  };
  // A color is either six letters and digits, or the name of a theme color such as accent2.
  const clr = (d, c) => (/^[0-9A-F]{6}$/i.test(c) ? el(d, 'a:srgbClr', { val: c.toUpperCase() }) : el(d, 'a:schemeClr', { val: c })); DE.pClr = clr;
  DE.tweakPara = (p, k, now) => {
    const d = p.ownerDocument, s = (n, v) => { if (v == null) p.removeAttribute(n); else p.setAttribute(n, v); }; if ('algn' in k) s('algn', k.algn); if ('lvl' in k) { const l = Math.max(0, Math.min(8, (+at(p, 'lvl') || 0) + k.lvl)); s('lvl', l || null); s('marL', null); s('indent', null); }
    if ('line' in k) { drop(p, 'lnSpc'); put(p, el(d, 'a:lnSpc', null, el(d, 'a:spcPct', { val: Math.round(k.line * 1e5) })), PORD); } if ('before' in k) { drop(p, 'spcBef'); put(p, el(d, 'a:spcBef', null, el(d, 'a:spcPts', { val: Math.round(k.before * 100) })), PORD); }
    if ('bullet' in k) { drop(p, 'buNone', 'buAutoNum', 'buChar', 'buBlip', 'buFont', 'buFontTx'); if (!k.bullet) { put(p, el(d, 'a:buNone'), PORD); s('marL', 0); s('indent', 0); } else { const need = !now || now.mar < 6 || now.ind > -6; if (need) { const lv = +at(p, 'lvl') || 0; s('marL', 285750 + lv * 457200); s('indent', -285750); } if (k.bullet === 'num') put(p, el(d, 'a:buAutoNum', { type: 'arabicPeriod' }), PORD); else { put(p, el(d, 'a:buFont', { typeface: 'Arial' }), PORD); put(p, el(d, 'a:buChar', { char: '•' }), PORD); } } }
  };
  const fix = (s, name, fn) => { const e = s ? parse(s).cloneNode(true) : DE.parseXml(`<a:${name} xmlns:a="${A}" xmlns:r="${R}"/>`).documentElement; const d = e; fn(d); return ser(d); };

  // ---- the text as an editable document ----
  const schema = new model.Schema({
    nodes: {
      doc: { content: 'para+' }, text: { group: 'inline' },
      para: { content: 'inline*', attrs: { x: { default: '' }, end: { default: '' } }, parseDOM: [{ tag: 'p', getAttrs: (e) => ({ x: e.dataset.x || '', end: e.dataset.e || '' }) }, ...['li', 'h1', 'h2', 'h3', 'h4', 'div', 'td'].map((tag) => ({ tag }))], toDOM: (n) => ['p', { 'data-x': n.attrs.x, 'data-e': n.attrs.end }, 0] },
      br: { inline: true, group: 'inline', attrs: { x: { default: '' } }, selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
      atom: { inline: true, group: 'inline', atom: true, attrs: { x: {}, t: { default: '' } }, parseDOM: [{ tag: 'span[data-atom]', getAttrs: (e) => ({ x: e.dataset.atom, t: e.textContent }) }], toDOM: (n) => ['span', { 'data-atom': n.attrs.x }, n.attrs.t] },
    },
    marks: { r: { attrs: { x: { default: '' } }, parseDOM: [{ tag: 'span[data-r]', getAttrs: (e) => ({ x: e.dataset.r }) }, ...[['b', 'b="1"'], ['strong', 'b="1"'], ['i', 'i="1"'], ['em', 'i="1"'], ['u', 'u="sng"'], ['sup', 'baseline="30000"'], ['sub', 'baseline="-25000"']].map(([tag, t]) => ({ tag, attrs: { x: `<a:rPr xmlns:a="${A}" ${t}/>` } }))], toDOM: (m) => ['span', { 'data-r': m.attrs.x }, 0] } },
  }), N = schema.nodes, M = schema.marks.r;
  const read = (tb, cx) => { const ps = kids(tb, 'p').map((p) => { const out = []; for (const c of kids(p)) { if (c.localName === 'r') { const t = (kid(c, 't') || { textContent: '' }).textContent.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); if (t) out.push(schema.text(t, [M.create({ x: ser(kid(c, 'rPr')) })])); } else if (c.localName === 'br') out.push(N.br.create({ x: ser(kid(c, 'rPr')) })); else if (!/^(pPr|endParaRPr)$/.test(c.localName)) out.push(N.atom.create({ x: ser(c), t: c.localName === 'fld' ? DE.fieldText(c, cx) || '#' : 'formula' })); } return N.para.create({ x: ser(kid(p, 'pPr')), end: ser(kid(p, 'endParaRPr')) }, out); }); return N.doc.create(null, ps.length ? ps : [N.para.create()]); };
  // Writes the paragraphs back.
  const write = (doc, tb) => { const d = tb.ownerDocument, imp = (s) => (s ? d.importNode(parse(s), true) : null); kids(tb, 'p').forEach((p) => p.remove()); doc.forEach((p) => { const e = el(d, 'a:p'), a = imp(p.attrs.x); if (a) e.append(a); p.forEach((n) => { if (n.isText) { const m = n.marks.find((q) => q.type === M), r = el(d, 'a:r'), t = el(d, 'a:t'), rp = imp(m && m.attrs.x); if (rp) r.append(rp); t.textContent = n.text; r.append(t); e.append(r); } else if (n.type === N.br) { const b = el(d, 'a:br'), rp = imp(n.attrs.x); if (rp) b.append(rp); e.append(b); } else e.append(imp(n.attrs.x)); }); const z = imp(p.attrs.end); if (z) e.append(z); tb.append(e); }); };

  // Looks are worked out afresh for the whole box, which is always small.
  function decorate(doc, src, cx, B) {
    const L = [], info = []; doc.forEach((p, pos) => { const pr = parse(p.attrs.x), look = DE.paraLook(pr, src, cx); look.empty = !p.textContent && !p.childCount; const runs = []; p.forEach((n, o) => { const m = n.isText ? n.marks.find((q) => q.type === M) : null, x = n.isText ? parse(m && m.attrs.x) : n.type === N.br ? parse(n.attrs.x) : kid(parse(n.attrs.x), 'rPr'); runs.push([n, o, DE.runLook(x, pr, src, cx)]); }); info.push({ p, pos, pr, look, runs }); }); const lab = DE.paraLabels(info.map((i) => i.look));
    info.forEach(({ p, pos, pr, look, runs }, i) => { const t = runs.filter(([n]) => n.type !== N.br).map((q) => q[2]), end = DE.runLook(parse(p.attrs.end), pr, src, cx), some = t[0] || (runs[0] && runs[0][2]) || end, big = t.length ? Math.max(...t.map((u) => u.size)) : some.size; const a = { style: DE.slideParaCss(look, big, some.font, B.k, B.cut, i === 0) + (lab[i] != null ? DE.labelCss(look, some) : '') }; if (lab[i] != null) { a.class = 'bu'; a['data-b'] = lab[i]; } L.push(V.Decoration.node(pos, pos + p.nodeSize, a)); for (const [n, o, u] of runs) if (n.type !== N.br) L.push(V.Decoration.inline(pos + 1 + o, pos + 1 + o + n.nodeSize, { style: DE.slideRunCss(u, B.k) })); }); return V.DecorationSet.create(doc, L);
  }

  DE.TextEditor = class {
    constructor(host, tb, src, cx, B, on) {
      this.tb = tb; this.src = src; this.cx = cx; this.B = { ...B }; this.on = on; host.textContent = '';
      const enter = (s, go) => { const { $from, $to } = s.selection; if (go) { const tr = s.tr.deleteSelection(), p = tr.selection.$from, m = s.storedMarks || $from.marks(); tr.split(p.pos, 1, [{ type: N.para, attrs: p.parent.attrs }]); if (m.length) tr.setStoredMarks(m); go(tr.scrollIntoView()); } void $to; return true; }, soft = (s, go) => { if (go) { const m = (s.storedMarks || s.selection.$from.marks()).find((q) => q.type === M); go(s.tr.replaceSelectionWith(N.br.create({ x: m ? m.attrs.x : '' })).setStoredMarks(m ? [m] : null).scrollIntoView()); } return true; };
      const tab = (d) => (s, go) => { const { $from } = s.selection, look = DE.paraLook(parse($from.parent.attrs.x), src, cx); if (on.tab && on.tab(d)) return true; if ($from.parentOffset === 0 || look.bu || !s.selection.empty || d < 0) { this.para({ lvl: d }); return true; } if (go) go(s.tr.insertText('\t')); return true; };
      const back = (s, go) => { const { $from, empty } = s.selection; if (!empty || $from.parentOffset) return false; const look = DE.paraLook(parse($from.parent.attrs.x), src, cx); if (look.bu) { if (go) this.para({ bullet: null }); return true; } return false; };
      this.first = read(tb, cx);
      this.view = new V.EditorView({ mount: host }, {
        state: state.EditorState.create({ doc: this.first, plugins: [
          keymap.keymap({ Enter: enter, 'Shift-Enter': soft, Tab: tab(1), 'Shift-Tab': tab(-1), Backspace: back, 'Mod-z': H.undo, 'Mod-y': H.redo, 'Shift-Mod-z': H.redo, 'Mod-b': () => this.toggle('bold'), 'Mod-i': () => this.toggle('italic'), 'Mod-u': () => this.toggle('ul'), Escape: () => { on.leave(); return true; } }), keymap.keymap(C.baseKeymap), H.history(),
          // New text takes the look of the text before it, or the look saved for an empty line.
          new state.Plugin({ appendTransaction: (trs, old, s) => { if (!trs.some((t) => t.docChanged)) return null; const tr = s.tr; s.doc.descendants((n, pos, par) => { if (n.isText && !n.marks.some((m) => m.type === M)) { const x = par.attrs.end ? par.attrs.end.replace(/^<a:endParaRPr/, '<a:rPr').replace(/<\/a:endParaRPr>$/, '</a:rPr>') : `<a:rPr xmlns:a="${A}" lang="en-US"/>`; tr.addMark(pos, pos + n.nodeSize, M.create({ x })); } }); return tr.docChanged ? tr : null; } }),
        ] }),
        decorations: (s) => decorate(s.doc, src, cx, this.B), dispatchTransaction: (tr) => { this.view.updateState(this.view.state.apply(tr)); if (tr.docChanged) { this.fit(); on.change(); } on.look(); },
        attributes: { spellcheck: 'false' }, scrollMargin: 0, scrollThreshold: 0, handleScrollToSelection: () => true,
      });
    }
    get changed() { return !this.view.state.doc.eq(this.first) || this.touched; }
    // Shrinks the text when it no longer fits, if the box asks for that.
    fit() { const f = this.on.fit && this.on.fit(this.view.dom, this.B, () => this.view.updateState(this.view.state)); if (f) this.touched = true; }
    write() { write(this.view.state.doc, this.tb); }
    run(k, rel) { const { state: s } = this.view, { from, to, empty } = s.selection, tr = s.tr; if (empty) { const m = (s.storedMarks || s.selection.$from.marks()).find((q) => q.type === M), p = s.selection.$from.parent, base = m ? m.attrs.x : p.attrs.end.replace(/^<a:endParaRPr/, '<a:rPr').replace(/<\/a:endParaRPr>$/, '</a:rPr>'); if (!p.childCount) tr.setNodeMarkup(s.selection.$from.before(), null, { ...p.attrs, end: fix(p.attrs.end, 'endParaRPr', (e) => DE.tweakRun(e, k, rel)) }); tr.setStoredMarks([M.create({ x: fix(base, 'rPr', (e) => DE.tweakRun(e, k, rel)) })]); } else { s.doc.nodesBetween(from, to, (n, pos) => { if (n.isText) { const m = n.marks.find((q) => q.type === M), a = Math.max(from, pos), b = Math.min(to, pos + n.nodeSize); tr.addMark(a, b, M.create({ x: fix(m ? m.attrs.x : '', 'rPr', (e) => DE.tweakRun(e, k, rel)) })); } else if (n.type === N.para && !n.childCount) tr.setNodeMarkup(pos, null, { ...n.attrs, end: fix(n.attrs.end, 'endParaRPr', (e) => DE.tweakRun(e, k, rel)) }); return true; }); } this.view.dispatch(tr); this.view.focus(); }
    para(k) { const { state: s } = this.view, { from, to } = s.selection, tr = s.tr; s.doc.nodesBetween(from, to, (n, pos) => { if (n.type === N.para) tr.setNodeMarkup(pos, null, { ...n.attrs, x: fix(n.attrs.x, 'pPr', (e) => DE.tweakPara(e, k, DE.paraLook(parse(n.attrs.x), this.src, this.cx))) }); return false; }); this.view.dispatch(tr); this.view.focus(); }
    toggle(k) { const l = this.look(); this.run({ [k]: !l.r[k] }); return true; }
    look() { const s = this.view.state, { $from, empty } = s.selection, p = $from.parent, pr = parse(p.attrs.x), m = (empty ? s.storedMarks || $from.marks() : ($from.nodeAfter ? $from.nodeAfter.marks : $from.marks())).find((q) => q.type === M); return { r: DE.runLook(parse(m ? m.attrs.x : p.attrs.end), pr, this.src, this.cx), p: DE.paraLook(pr, this.src, this.cx) }; }
    undo() { return H.undo(this.view.state, this.view.dispatch); } redo() { return H.redo(this.view.state, this.view.dispatch); }
    get selected() { const s = this.view.state; return s.doc.textBetween(s.selection.from, s.selection.to, ' '); }
    all() { this.view.dispatch(this.view.state.tr.setSelection(new state.AllSelection(this.view.state.doc))); } end() { this.view.dispatch(this.view.state.tr.setSelection(state.Selection.atEnd(this.view.state.doc))); }
    close() { this.view.destroy(); }
  };
  // Applies a look to all text of a shape or cell that is not being edited.
  DE.eachRun = (tb, fn) => { for (const p of kids(tb, 'p')) { const d = tb.ownerDocument; for (const r of kids(p)) if (/^(r|br|fld)$/.test(r.localName)) { let x = kid(r, 'rPr'); if (!x) { x = el(d, 'a:rPr'); r.prepend(x); } fn(x, p); } let z = kid(p, 'endParaRPr'); if (!z) { z = el(d, 'a:endParaRPr'); p.append(z); } fn(z, p); } };
  DE.eachPara = (tb, fn) => { for (const p of kids(tb, 'p')) { let x = kid(p, 'pPr'); if (!x) { x = el(tb.ownerDocument, 'a:pPr'); p.prepend(x); } fn(x, p); } };
})();
