// Tracked changes: recording them while typing, accepting and rejecting them, and comparing two versions of a document.
(function () {
  const DE = window.DE, { kid, kids, at, mk, Store } = DE, { Mapping, ReplaceStep, ReplaceAroundStep } = PM.transform, { TextSelection, Selection } = PM.state;
  const S = () => DE.schema;
  const isIns = (k) => /ins|To/.test(k);
  const trackOf = (n) => n.marks.find((m) => m.type.name === 'track');
  const newMark = (kind, who, when, outer) => S().marks.track.create({ kind, who, when, outer: outer || '', xml: Store.put(mk(DE.cur.xml, kind, { id: 'new', author: who, date: when })) });

  // ---- recording ----
  // Turns an edit into one that keeps the old words, crossed out, and marks the new ones.
  DE.trackEdit = (state, tr) => {
    if (!tr.docChanged || tr.getMeta('notrack') || tr.getMeta('history$') || tr.getMeta('addToHistory') === false) return tr;
    const who = DE.who.get() || 'Me', when = DE.nowStamp(), out = state.tr;
    let F = (p) => p; // place before this step in the original edit -> place in the new one
    const add = newMark('ins', who, when);
    for (let i = 0; i < tr.steps.length; i++) {
      const step = tr.steps[i], from0 = F, k0 = out.steps.length;
      const mappable = { map: (p, a) => from0(p, a), mapResult: (p, a) => ({ pos: from0(p, a), deleted: false, deletedBefore: false, deletedAfter: false, deletedAcross: false }) };
      if (step instanceof ReplaceAroundStep) {
        // A deletion that reaches into another block, such as a table cell. The words are crossed out and the blocks stay.
        const d0 = tr.docs[i], cuts = [[step.gapTo, step.to], [step.from, step.gapFrom]].filter(([a, b]) => b > a && d0.textBetween(a, b, '', '\ufffc'));
        if (cuts.length) {
          const said = step.slice.content.textBetween(0, step.slice.content.size, ' ', ''), at_ = F(step.from, 1);
          for (const [a, b] of cuts) strike(out, F(a, 1), Math.max(F(a, 1), F(b, -1)), who, when);
          if (said && out.doc.resolve(at_).parent.inlineContent) out.insert(at_, S().text(said, [add]));
          const back = step.getMap().invert(), fw = new Mapping(out.steps.slice(k0).map((s) => s.getMap()));
          F = (p, s = 1) => Math.min(out.doc.content.size, fw.map(from0(back.map(p, s), s), s));
          continue;
        }
      }
      if (!(step instanceof ReplaceStep)) {
        const st = step.map(mappable); if (!st || out.maybeStep(st).failed) return tr;
        const back = step.getMap().invert(), fw = new Mapping(out.steps.slice(k0).map((s) => s.getMap()));
        F = (p, a = 1) => fw.map(from0(back.map(p, a), a), a);
        continue;
      }
      const a = F(step.from, 1), b = Math.max(a, F(step.to, -1)), size = step.slice.size;
      if (size) {
        const $b = out.doc.resolve(b), was = $b.parent.type.name === 'paragraph' ? $b.parent.attrs.pm : undefined;
        if (out.maybeStep(new ReplaceStep(b, b, step.slice)).failed) {
          // The new piece only fits once the old one is gone. Cross out the old words and keep just the new words.
          strike(out, a, b, who, when); const said = step.slice.content.textBetween(0, step.slice.content.size, ' ', ''), at_ = F(step.to, -1), back = step.getMap().invert();
          if (said && out.doc.resolve(at_).parent.inlineContent) out.insert(at_, S().text(said, [add]));
          const fw = new Mapping(out.steps.slice(k0).map((s) => s.getMap())); F = (p, s = 1) => Math.min(out.doc.content.size, fw.map(from0(back.map(p, s), s), s));
          continue;
        }
        let mark = add; // typing on just after your own words stays one change
        const near = out.doc.resolve(b).nodeBefore, m = near && near.isInline && trackOf(near); if (m && m.attrs.kind === 'ins' && m.attrs.who === who && !m.attrs.outer && Date.parse(when) - Date.parse(m.attrs.when) < 6e5) mark = m;
        out.removeMark(b, b + size, S().marks.track).addMark(b, b + size, mark);
        const ends = []; out.doc.nodesBetween(b, b + size, (n, pos) => { if (n.type.name === 'paragraph') { const e = pos + n.nodeSize - 1; if (e >= b && e < b + size) ends.push(pos); return false; } return true; });
        // The last piece of a paragraph that was split keeps the old paragraph's own mark.
        const $z = out.doc.resolve(b + size); if (was !== undefined && ends.length && $z.parent.type.name === 'paragraph') out.setNodeMarkup($z.before(), null, { ...$z.parent.attrs, pm: was });
        for (const p of ends) out.setNodeMarkup(p, null, { ...out.doc.nodeAt(p).attrs, pm: { k: 'ins', who, when } });
      }
      const k1 = out.steps.length;
      if (b > a) strike(out, a, b, who, when);
      const fw = new Mapping(out.steps.slice(k0).map((s) => s.getMap())), fw2 = new Mapping(out.steps.slice(k1).map((s) => s.getMap())), f = step.from, len = step.to - step.from;
      F = (p, s = 1) => (p <= f && !(p === f && size && s > 0) ? fw.map(from0(p, -1), -1) : p < f + size || (p === f + size && size) ? fw2.map(b + (p - f), s) : fw.map(from0(p - size + len, s), s));
    }
    const sel = tr.selection; let head = F(sel.head, 1), anchor = F(sel.anchor, 1);
    const last = tr.steps[tr.steps.length - 1];
    if (state.selection.empty && last instanceof ReplaceStep && !last.slice.size && state.selection.from === last.from) head = anchor = Math.min(out.doc.content.size, out.mapping.map(last.to));
    const fit = (p) => Math.max(0, Math.min(out.doc.content.size, p)), H = out.doc.resolve(fit(head)), A = out.doc.resolve(fit(anchor));
    if (sel.jsonID === undefined || sel instanceof TextSelection || !sel.node) out.setSelection(TextSelection.between(A, H)); else out.setSelection(Selection.near(H));
    if (tr.storedMarks) out.setStoredMarks(tr.storedMarks);
    for (const k of ['paste', 'uiEvent', 'composition']) if (tr.getMeta(k) != null) out.setMeta(k, tr.getMeta(k));
    return out.setMeta('tracked', true).scrollIntoView();
  };
  // Crosses out a stretch of text. Words you added yourself simply go away.
  function strike(out, a, b, who, when) {
    const ops = [];
    out.doc.nodesBetween(a, b, (n, pos) => {
      if (n.type.name === 'paragraph') { const e = pos + n.nodeSize - 1; if (e >= a && e < b) ops.push({ at: e, para: pos }); return true; }
      if (!n.isInline) { if (n.type.name === 'kept' && pos >= a && pos + n.nodeSize <= b) { ops.push({ at: pos, cut: [pos, pos + n.nodeSize] }); return false; } return true; }
      const from = Math.max(a, pos), to = Math.min(b, pos + n.nodeSize), m = trackOf(n);
      if (m && isIns(m.attrs.kind) && m.attrs.who === who) ops.push({ at: from, cut: [from, to] }); else if (!m) ops.push({ at: from, mark: [from, to, newMark('del', who, when)] }); else if (isIns(m.attrs.kind)) ops.push({ at: from, mark: [from, to, newMark('del', who, when, m.attrs.xml)] });
      return false;
    });
    ops.sort((x, y) => y.at - x.at);
    for (const o of ops) {
      if (o.cut) out.delete(...o.cut); else if (o.mark) out.addMark(...o.mark); else {
        const n = out.doc.nodeAt(o.para), pm = n.attrs.pm;
        if (pm && pm.k === 'ins' && pm.who === who) joinDown(out, o.para, true); else if (!pm) out.setNodeMarkup(o.para, null, { ...n.attrs, pm: { k: 'del', who, when } });
      }
    }
  }
  // Removes the end of a paragraph, so that it runs on into the next one.
  function joinDown(tr, pos, keepFirst) {
    const n = tr.doc.nodeAt(pos), end = pos + n.nodeSize, $e = tr.doc.resolve(end), next = $e.nodeAfter;
    if (next && next.type.name === 'paragraph') {
      if (!n.content.size) { tr.delete(pos, end); return; }
      if (!keepFirst) tr.setNodeMarkup(pos, null, { ...next.attrs, pre: n.attrs.pre || next.attrs.pre }); else tr.setNodeMarkup(pos, null, { ...n.attrs, pm: next.attrs.pm, post: next.attrs.post || n.attrs.post });
      tr.join(end);
    } else if (!n.content.size && $e.parent.childCount > 1) tr.delete(pos, end); else tr.setNodeMarkup(pos, null, { ...n.attrs, pm: null });
  }

  // ---- accepting and rejecting ----
  const change = (e) => (e ? kids(e).find((c) => /^(r|p)PrChange$/.test(c.localName)) : null);
  DE.settleChanges = (state, ok, from = 0, to = state.doc.content.size, all = true) => {
    const tr = state.tr, text = [], paras = [], rows = [];
    state.doc.nodesBetween(from, to, (n, pos) => {
      if (n.type.name === 'table_row') { const pr = Store.get(n.attrs.trpr), e = pr && (kid(pr, 'ins') || kid(pr, 'del')); if (e) rows.push({ pos, drop: (e.localName === 'ins') !== ok }); }
      if (n.type.name === 'paragraph') {
        const e = pos + n.nodeSize - 1; if (n.attrs.pm && e >= from && e <= to) paras.push(pos);
        const pr = Store.get(n.attrs.ppr), c = change(pr); if (c && all) paras.push([pos, c]);
        return true;
      }
      if (!n.isInline) return true;
      const m = trackOf(n), a = Math.max(from, pos), b = Math.min(to, pos + n.nodeSize); if (b <= a) return false;
      if (m) { const ins = isIns(m.attrs.kind), drop = ins !== ok || (!ins && !ok && all && !!m.attrs.outer); text.push({ a, b, drop, m }); }
      const r = n.marks.find((x) => x.type.name === 'rpr'), rc = r && change(Store.get(r.attrs.xml)); if (rc && all) text.push({ a, b, fmt: r, rc, n });
      return false;
    });
    text.reverse().forEach((o) => {
      if (o.fmt) {
        if (o.m) return; const e = Store.get(o.fmt.attrs.xml).cloneNode(true), c = change(e); c.remove(); tr.removeMark(o.a, o.b, o.fmt);
        if (ok) { if (e.firstElementChild) tr.addMark(o.a, o.b, S().marks.rpr.create({ xml: Store.put(e) })); } else { for (const k of ['font', 'size', 'color', 'hl', 'bold', 'italic', 'ul', 'strike', 'vert']) tr.removeMark(o.a, o.b, S().marks[k]); new DE.Reader(DE.cur).runMarks(kid(o.rc, 'rPr')).forEach((m) => tr.addMark(o.a, o.b, m)); }
      } else if (o.drop) tr.delete(o.a, o.b); else { tr.removeMark(o.a, o.b, S().marks.track); if (!ok && o.m.attrs.outer) { const e = Store.get(o.m.attrs.outer); tr.addMark(o.a, o.b, S().marks.track.create({ kind: 'ins', xml: o.m.attrs.outer, who: at(e, 'author') || '', when: at(e, 'date') || '' })); } }
    });
    paras.reverse().forEach((p) => {
      if (Array.isArray(p)) {
        const pos = tr.mapping.map(p[0]), n = tr.doc.nodeAt(pos), e = Store.get(n.attrs.ppr).cloneNode(true), c = change(e); if (c) c.remove();
        if (ok) tr.setNodeMarkup(pos, null, { ...n.attrs, ppr: Store.put(e, !!kid(e, 'sectPr')) }); else {
          const old = kid(p[1], 'pPr') ? kid(p[1], 'pPr').cloneNode(true) : mk(DE.cur.xml, 'pPr'), v = DE.cur.paraProps(old), a = { style: at(kid(old, 'pStyle'), 'val') || '' }; for (const k of DE.paraDirect) a[k] = v[k] ?? null;
          for (const k of ['rPr', 'sectPr']) if (kid(e, k)) old.append(kid(e, k).cloneNode(true)); tr.setNodeMarkup(pos, null, { ...n.attrs, ...a, ppr: Store.put(old, !!kid(old, 'sectPr')) });
        }
        return;
      }
      const pos = tr.mapping.map(p), n = tr.doc.nodeAt(pos); if (!n || n.type.name !== 'paragraph' || !n.attrs.pm) return;
      if ((n.attrs.pm.k === 'ins') === ok) tr.setNodeMarkup(pos, null, { ...n.attrs, pm: null }); else joinDown(tr, pos);
    });
    rows.reverse().forEach((r) => {
      const pos = tr.mapping.map(r.pos), n = tr.doc.nodeAt(pos); if (!n || n.type.name !== 'table_row') return;
      if (r.drop) { const $p = tr.doc.resolve(pos); if ($p.parent.childCount > 1) tr.delete(pos, pos + n.nodeSize); else tr.delete($p.before(), $p.after()); } else { const e = Store.get(n.attrs.trpr).cloneNode(true); ['ins', 'del'].forEach((k) => { const c = kid(e, k); if (c) c.remove(); }); tr.setNodeMarkup(pos, null, { ...n.attrs, trpr: Store.put(e) }); }
    });
    return tr.setMeta('notrack', true);
  };
  // The changes in reading order, with neighbors by the same person joined into one.
  DE.changeList = (doc) => {
    const out = []; let last = null;
    const push = (o) => { if (last && last.kind === o.kind && last.who === o.who && o.from - last.to <= 0 && (!last.end || o.kind !== 'fmt')) { last.to = o.to; last.text += o.text; if (o.end) last.end = true; } else out.push((last = o)); };
    doc.descendants((n, pos) => {
      if (n.type.name === 'paragraph') {
        const c = change(Store.get(n.attrs.ppr)); if (c) out.push((last = { kind: 'fmt', who: at(c, 'author') || '', when: at(c, 'date') || '', from: pos, to: pos + n.nodeSize, text: n.textContent.slice(0, 80), para: true }));
        n.forEach((x, o) => {
          const p = pos + 1 + o, m = trackOf(x);
          if (m) push({ kind: isIns(m.attrs.kind) ? 'ins' : 'del', who: m.attrs.who, when: m.attrs.when, from: p, to: p + x.nodeSize, text: x.isText ? x.text : x.type.name === 'image' ? '[picture]' : x.type.name === 'tab' ? ' ' : x.attrs.text || '' });
          const r = x.marks.find((k) => k.type.name === 'rpr'), rc = r && change(Store.get(r.attrs.xml)); if (rc) push({ kind: 'fmt', who: at(rc, 'author') || '', when: at(rc, 'date') || '', from: p, to: p + x.nodeSize, text: x.isText ? x.text : '' });
        });
        if (n.attrs.pm) { const e = pos + n.nodeSize - 1; push({ kind: n.attrs.pm.k, who: n.attrs.pm.who, when: n.attrs.pm.when, from: e, to: e + 2, text: '\n', end: true }); }
        return false;
      }
      return true;
    });
    return out;
  };

  // ---- comparing two versions ----
  // Myers' way of finding the shortest list of differences.
  function diff(a, b, same) {
    let s = 0, ea = a.length, eb = b.length; while (s < ea && s < eb && same(a[s], b[s])) s++; while (ea > s && eb > s && same(a[ea - 1], b[eb - 1])) { ea--; eb--; }
    const N = ea - s, M = eb - s, pairs = []; for (let i = 0; i < s; i++) pairs.push([i, i]);
    if (N && M) {
      const max = Math.min(N + M, 1500), V = new Map([[1, 0]]), trace = []; let done = false;
      for (let D = 0; D <= max && !done; D++) {
        trace.push(new Map(V));
        for (let k = -D; k <= D; k += 2) {
          let x = k === -D || (k !== D && (V.get(k - 1) ?? -1) < (V.get(k + 1) ?? -1)) ? V.get(k + 1) : V.get(k - 1) + 1, y = x - k;
          while (x < N && y < M && same(a[s + x], b[s + y])) { x++; y++; } V.set(k, x); if (x >= N && y >= M) { done = true; break; }
        }
      }
      if (done) {
        const mid = []; let x = N, y = M;
        for (let D = trace.length - 1; D >= 0; D--) { const v = trace[D], k = x - y, pk = k === -D || (k !== D && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1)) ? k + 1 : k - 1, px = v.get(pk) ?? 0, py = px - pk; while (x > px && y > py && x > 0 && y > 0) { x--; y--; mid.push([s + x, s + y]); } if (D > 0) { x = px; y = py; } }
        pairs.push(...mid.reverse());
      }
    }
    for (let i = ea, j = eb; i < a.length; i++, j++) pairs.push([i, j]);
    return pairs;
  }
  const pieces = (p) => { const out = []; p.forEach((n, o) => { if (n.isText) { let i = 0; for (const w of n.text.match(/[\p{L}\p{N}\p{M}]+|\s+|[^\p{L}\p{N}\p{M}\s]/gu) || []) { out.push({ t: w, from: o + i, to: o + i + w.length }); i += w.length; } } else out.push({ t: n.type.name === 'tab' ? '\t' : n.type.name === 'hard_break' ? '\n' : n.type.name === 'atom' ? '\u0001' + n.attrs.kind + n.attrs.text : '\u0002' + n.type.name, from: o, to: o + n.nodeSize, solid: true }); }); return out; };
  const paragraphs = (doc) => { const out = []; doc.descendants((n, pos) => { if (n.type.name === 'paragraph') { out.push({ n, pos, w: pieces(n), deep: doc.resolve(pos).depth }); return false; } return true; }); out.forEach((p) => { p.key = p.w.map((x) => x.t).join(''); }); return out; };
  DE.compareWith = async (state, buffer, name) => {
    const keep = DE.cur, old = await DE.DocFile.open(buffer, name); let before;
    DE.cur = old; try { before = DE.Reader.read(old); } finally { DE.cur = keep; }
    old.close();
    // Compare clean versions: changes that are still open in the older file count as accepted.
    const A = paragraphs(before), B = paragraphs(state.doc), when = DE.nowStamp(), who = 'Compared with ' + name.replace(/\.\w+$/, ''), tr = state.tr;
    const pairs = diff(A, B, (x, y) => x.key === y.key);
    const alike = (x, y) => { if (!x.w.length || !y.w.length) return 0; const c = new Map(); let n = 0, tot = 0; x.w.forEach((q) => { if (q.t.trim()) { c.set(q.t, (c.get(q.t) || 0) + 1); tot++; } }); y.w.forEach((q) => { if (q.t.trim()) { tot++; const v = c.get(q.t); if (v) { n++; c.set(q.t, v - 1); } } }); return tot ? (2 * n) / tot : 0; };
    // Within each gap, pair paragraphs that share most of their words.
    const edits = []; let ia = 0, ib = 0;
    const gap = (a0, a1, b0, b1) => { let i = a0; for (let j = b0; j < b1; j++) { let best = -1, bs = 0.45; for (let k = i; k < a1; k++) { const s = alike(A[k], B[j]); if (s > bs) { bs = s; best = k; } } if (best >= 0) { for (let k = i; k < best; k++) edits.push({ gone: k, before: j }); edits.push({ a: best, b: j }); i = best + 1; } else edits.push({ fresh: j }); } for (let k = i; k < a1; k++) edits.push({ gone: k, before: b1 }); };
    for (const [i, j] of [...pairs, [A.length, B.length]]) { gap(ia, i, ib, j); ia = i + 1; ib = j + 1; }
    const ins = newMark('ins', who, when), del = newMark('del', who, when), textNodes = (list, marks) => list.map((q) => (q.t === '\t' ? S().nodes.tab.create(null, null, marks) : q.t === '\n' ? S().nodes.hard_break.create(null, null, marks) : q.t.startsWith('\u0002') || /^\u0001(note|comment|mark)/.test(q.t) ? null : S().text(q.t.replace(/^\u0001[a-z]+/, '') || ' ', marks))).filter(Boolean);
    const plainMarks = (marks) => marks.filter((m) => !['track', 'link', 'cmt', 'bm', 'control'].includes(m.type.name));
    for (const e of edits.reverse()) {
      if (e.fresh != null) { const p = B[e.fresh], at_ = tr.mapping.map(p.pos); tr.addMark(at_ + 1, at_ + 1 + p.n.content.size, ins); tr.setNodeMarkup(at_, null, { ...p.n.attrs, pm: { k: 'ins', who, when } }); } else if (e.gone != null) {
        const src = A[e.gone]; if (!src.w.length) continue; const next = B[e.before], prev = B[e.before - 1]; let pos;
        if (next && (next.deep === 0 || (prev && state.doc.resolve(next.pos).parent === state.doc.resolve(prev.pos).parent))) pos = next.pos; else if (prev && prev.deep === 0) pos = prev.pos + prev.n.nodeSize; else if (next && prev) { const $n = state.doc.resolve(next.pos); pos = $n.before(1); } else if (prev) pos = state.doc.content.size; else pos = 0;
        const like = (next && next.deep === 0 ? next : prev && prev.deep === 0 ? prev : null), heading = like && DE.paraEff(like.n.attrs).p.outline != null;
        tr.insert(tr.mapping.map(pos, -1), S().nodes.paragraph.create({ style: like && !heading ? like.n.attrs.style : '', pm: { k: 'del', who, when } }, textNodes(src.w, [del])));
      } else {
        const x = A[e.a].w, y = B[e.b].w, base = tr.mapping.map(B[e.b].pos) + 1, same = diff(x, y, (p, q) => p.t === q.t); let i = x.length, j = y.length;
        for (const [m, n] of [...same, [-1, -1]].sort((p, q) => q[1] - p[1])) {
          if (j - n > 1) tr.addMark(base + y[n + 1].from, base + y[j - 1].to, ins);
          if (i - m > 1) { const spot = n >= 0 ? base + y[n].to : base, o = n >= 0 ? y[n].to : 0, near = B[e.b].n.childCount ? state.doc.resolve(B[e.b].pos + 1 + o).marks() : []; tr.insert(spot, textNodes(x.slice(m + 1, i), [...plainMarks(near), del])); }
          i = m; j = n;
        }
      }
    }
    return { tr: tr.setMeta('notrack', true), count: edits.length };
  };
  DE.wordDiff = diff;
})();
