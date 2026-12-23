// Shows Word equations by turning them into MathML, the browser's own math format.
// Equations are display-only: the original is always kept in the file.
(function () {
  const DE = window.DE;
  const M = (DE.NS.M = 'http://schemas.openxmlformats.org/officeDocument/2006/math');
  const MML = 'http://www.w3.org/1998/Math/MathML';
  const el = (n, ...c) => { const e = document.createElementNS(MML, n); e.append(...c); return e; };
  const kids = (e) => (e ? [...e.children].filter((c) => c.namespaceURI === M) : []);
  const kid = (e, n) => kids(e).find((c) => c.localName === n);
  const val = (e) => (e ? e.getAttributeNS(M, 'val') : null);
  const row = (e) => el('mrow', ...(e ? conv(e) : []));

  function text(run) {
    const s = [...run.children].filter((c) => c.localName === 't').map((c) => c.textContent).join('');
    const pr = kid(run, 'rPr');
    const plain = kid(pr, 'nor') || val(kid(pr, 'sty')) === 'p';
    const out = [];
    for (const t of s.match(/\d+(?:[.,]\d+)*|[\p{L}\p{M}]+|\s+|[^\s]/gu) || []) {
      if (/^\d/.test(t)) out.push(el('mn', t));
      else if (/^\s+$/.test(t)) { const sp = el('mspace'); sp.setAttribute('width', '0.3em'); out.push(sp); }
      else if (/^\p{L}/u.test(t)) {
        if (plain) { const i = el('mi', t); i.setAttribute('mathvariant', 'normal'); out.push(i); }
        else for (const ch of t) out.push(el('mi', ch));
      } else out.push(el('mo', t));
    }
    return out;
  }
  function conv(parent) {
    const out = [];
    for (const e of kids(parent)) {
      const g = (n) => row(kid(e, n)), pr = kid(e, e.localName + 'Pr');
      switch (e.localName) {
        case 'r': out.push(...text(e)); break;
        case 'f': {
          const t = val(kid(pr, 'type'));
          if (t === 'lin') out.push(g('num'), el('mo', '/'), g('den'));
          else { const f = el('mfrac', g('num'), g('den')); if (t === 'noBar') f.setAttribute('linethickness', '0'); out.push(f); }
          break;
        }
        case 'sSup': out.push(el('msup', g('e'), g('sup'))); break;
        case 'sSub': out.push(el('msub', g('e'), g('sub'))); break;
        case 'sSubSup': out.push(el('msubsup', g('e'), g('sub'), g('sup'))); break;
        case 'sPre': out.push(el('mmultiscripts', g('e'), el('mprescripts'), g('sub'), g('sup'))); break;
        case 'rad': { const d = kid(e, 'deg'); out.push(d && kids(d).length && val(kid(pr, 'degHide')) == null ? el('mroot', g('e'), row(d)) : el('msqrt', g('e'))); break; }
        case 'nary': {
          const op = el('mo', val(kid(pr, 'chr')) || '\u222b');
          const under = val(kid(pr, 'limLoc')) === 'undOvr';
          const sub = kids(kid(e, 'sub')).length, sup = kids(kid(e, 'sup')).length;
          let b = op;
          if (sub && sup) b = el(under ? 'munderover' : 'msubsup', op, g('sub'), g('sup'));
          else if (sub) b = el(under ? 'munder' : 'msub', op, g('sub'));
          else if (sup) b = el(under ? 'mover' : 'msup', op, g('sup'));
          out.push(b, g('e')); break;
        }
        case 'd': {
          const c = (n, d) => { const k = kid(pr, n); return k ? val(k) || '' : d; };
          const r = el('mrow'); const beg = c('begChr', '('), end = c('endChr', ')'), sep = c('sepChr', '|');
          if (beg) r.append(el('mo', beg));
          kids(e).filter((x) => x.localName === 'e').forEach((x, i) => { if (i) r.append(el('mo', sep)); r.append(row(x)); });
          if (end) r.append(el('mo', end));
          out.push(r); break;
        }
        case 'func': out.push(g('fName'), el('mo', '\u2061'), g('e')); break;
        case 'limLow': out.push(el('munder', g('e'), g('lim'))); break;
        case 'limUpp': out.push(el('mover', g('e'), g('lim'))); break;
        case 'acc': { const m = el('mover', g('e'), el('mo', val(kid(pr, 'chr')) || '\u0302')); m.setAttribute('accent', 'true'); out.push(m); break; }
        case 'bar': { const top = val(kid(pr, 'pos')) === 'top'; out.push(el(top ? 'mover' : 'munder', g('e'), el('mo', '\u00af'))); break; }
        case 'groupChr': out.push(el(val(kid(pr, 'pos')) === 'top' ? 'mover' : 'munder', g('e'), el('mo', val(kid(pr, 'chr')) || '\u23df'))); break;
        case 'm': out.push(el('mtable', ...kids(e).filter((x) => x.localName === 'mr').map((r) => el('mtr', ...kids(r).map((c) => el('mtd', ...conv(c))))))); break;
        case 'eqArr': out.push(el('mtable', ...kids(e).filter((x) => x.localName === 'e').map((r) => el('mtr', el('mtd', ...conv(r)))))); break;
        case 'oMath': case 'e': case 'box': case 'borderBox': case 'phant': out.push(row(e.localName === 'oMath' ? e : kid(e, 'e') || e)); break;
        default: break;
      }
    }
    return out;
  }
  DE.math = (node) => {
    const block = node.localName === 'oMathPara';
    const m = el('math');
    if (block) m.setAttribute('display', 'block');
    const list = block ? kids(node).filter((c) => c.localName === 'oMath') : [node];
    list.forEach((o) => m.append(el('mrow', ...conv(o))));
    return m;
  };
})();
