// Equations: typed as short text (the LaTeX way of writing math) and stored as real Word equations. Works in both directions.
(function () {
  const DE = window.DE, M = DE.NS.M, W = DE.NS.W;
  const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω' };
  const SIGNS = { cdot: '⋅', times: '×', div: '÷', pm: '±', mp: '∓', ast: '∗', star: '⋆', circ: '∘', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝', ll: '≪', gg: '≫', infty: '∞', partial: '∂', nabla: '∇', to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', uparrow: '↑', downarrow: '↓', mapsto: '↦', rightleftharpoons: '⇌', in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', cup: '∪', cap: '∩', emptyset: '∅', forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨', oplus: '⊕', otimes: '⊗', perp: '⊥', parallel: '∥', angle: '∠', ldots: '…', dots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱', degree: '°', prime: '′', hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', mid: '∣', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉' };
  const BIG = { sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂' }, ACC = { hat: '\u0302', widehat: '\u0302', tilde: '\u0303', widetilde: '\u0303', dot: '\u0307', ddot: '\u0308', vec: '\u20d7', check: '\u030c', breve: '\u0306' };
  const FUNC = 'sin cos tan cot sec csc sinh cosh tanh arcsin arccos arctan log ln lg exp det dim ker arg gcd Pr'.split(' '), LIMF = 'lim max min sup inf limsup liminf argmax argmin'.split(' '), SPACE = { ',': '\u2009', ';': '\u2005', ':': '\u2005', ' ': ' ', '!': '', quad: '\u2003', qquad: '\u2003\u2003' };
  const PAIR = { matrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], cases: ['{', ''], aligned: ['', ''] };

  // ---- text to equation ----
  DE.texToMath = (src, block) => {
    const doc = DE.cur.xml, el = (n, ...c) => { const e = doc.createElementNS(M, 'm:' + n); e.append(...c.flat().filter(Boolean)); return e; }, val = (n, v) => { const e = el(n); e.setAttributeNS(M, 'm:val', v); return e; };
    const run = (t, sty) => { const r = el('r', sty && el('rPr', sty === 'nor' ? el('nor') : val('sty', sty))), p = doc.createElementNS(W, 'w:rPr'), f = doc.createElementNS(W, 'w:rFonts'); for (const k of ['ascii', 'hAnsi']) f.setAttributeNS(W, 'w:' + k, 'Cambria Math'); p.append(f); const x = el('t'); x.textContent = t; if (/^\s|\s$/.test(t)) x.setAttribute('xml:space', 'preserve'); r.append(p, x); return r; };
    const T = src.replace(/%.*$/gm, '').match(/\\[a-zA-Z]+\*?|\\.|[{}^_&]|\s+|[^\s]/gu) || []; let i = 0;
    const problems = [], skip = () => { while (i < T.length && /^\s+$/.test(T[i])) i++; }, peek = () => { skip(); return T[i]; };
    const group = () => { skip(); if (T[i] === '{') { i++; const l = list(['}']); if (T[i] === '}') i++; else problems.push('A closing } is missing.'); return l; } const a = atom(); return a ? [a].flat() : []; };
    const raw = () => { skip(); if (T[i] !== '{') return T[i++] || ''; let d = 0, s = ''; for (; i < T.length; i++) { if (T[i] === '{' && d++ === 0) continue; if (T[i] === '}' && --d === 0) { i++; break; } s += T[i]; } return s; };
    const delim = () => { skip(); const t = T[i++] || ''; return t === '.' ? '' : t === '\\{' ? '{' : t === '\\}' ? '}' : t === '\\|' ? '‖' : t[0] === '\\' ? SIGNS[t.slice(1)] || t.slice(1) : t; };
    const fence = (a, b, ...c) => el('d', el('dPr', val('begChr', a), val('endChr', b)), ...c);
    function list(stop) { const out = []; while (i < T.length) { const t = peek(); if (t === undefined || stop.includes(t)) break; if (t === '}') { problems.push('There is a } too many.'); i++; continue; } const a = scripted(); if (a) out.push(...[a].flat()); } return merge(out); }
    // Letters next to each other become one run, as Word stores them.
    function merge(l) { const out = []; for (const e of l) { const p = out[out.length - 1]; if (p && e.localName === 'r' && p.localName === 'r' && !e.querySelector('rPr > sty, rPr > nor') && !p.querySelector('rPr > sty, rPr > nor')) p.lastChild.textContent += e.lastChild.textContent; else out.push(e); } return out; }
    function scripts() { let sub = null, sup = null, pr = ''; for (;;) { const t = peek(); if (t === '_' && !sub) { i++; sub = group(); } else if (t === '^' && !sup) { i++; sup = group(); } else if (t === "'") { i++; pr += '′'; } else break; } if (pr) sup = [run(pr), ...(sup || [])]; return [sub, sup]; }
    function scripted() {
      const t = peek(), big = t[0] === '\\' && BIG[t.slice(1)];
      if (big) {
        i++; if (/^\\(no)?limits$/.test(peek() || '')) i++; const [sub, sup] = scripts(), body = []; while (i < T.length) { const q = peek(); if (q === undefined || /^([}&=<>+]|\\\\|\\right|\\end|\\(leq?|geq?|neq?|approx|equiv|to|rightarrow|Rightarrow))$/.test(q)) break; const a = scripted(); if (a) body.push(...[a].flat()); }
        return el('nary', el('naryPr', val('chr', big), val('limLoc', /int$/.test(t) ? 'subSup' : 'undOvr'), !sub && val('subHide', '1'), !sup && val('supHide', '1')), el('sub', sub || []), el('sup', sup || []), el('e', merge(body)));
      }
      const base = atom(); if (!base) return null; const lim = base.lim, l = [base].flat(), [sub, sup] = scripts();
      if (lim) { const f = sub ? el('limLow', el('e', l), el('lim', sub)) : l[0], arg = []; const q = peek(); if (q !== undefined && !/^([}&=<>+\-]|\\\\|\\right|\\end)$/.test(q)) { const a = scripted(); if (a) arg.push(...[a].flat()); } return el('func', el('fName', f), el('e', arg)); }
      if (base.fn) { const n = sub && sup ? el('sSubSup', el('e', l), el('sub', sub), el('sup', sup)) : sub ? el('sSub', el('e', l), el('sub', sub)) : sup ? el('sSup', el('e', l), el('sup', sup)) : l[0], arg = [], q = peek(); if (q !== undefined && !/^([}&=<>+\-]|\\\\|\\right|\\end)$/.test(q)) { const a = scripted(); if (a) arg.push(...[a].flat()); } return el('func', el('fName', n), el('e', arg)); }
      return sub && sup ? el('sSubSup', el('e', l), el('sub', sub), el('sup', sup)) : sub ? el('sSub', el('e', l), el('sub', sub)) : sup ? el('sSup', el('e', l), el('sup', sup)) : l;
    }
    function table(name) {
      if (/^(array)$/.test(name)) raw(); const rows = [[]]; for (;;) { rows[rows.length - 1].push(list(['&', '\\\\', '\\end'])); const t = T[i++]; if (t === '&') continue; if (t === '\\\\') { rows.push([]); if (peek() === '\\end') { rows.pop(); i++; break; } continue; } break; } raw();
      const n = Math.max(...rows.map((r) => r.length)), p = PAIR[name] || ['', ''], m = name === 'cases' || name === 'aligned' ? el('eqArr', ...rows.map((r) => el('e', r.flat()))) : el('m', el('mPr', el('mcs', el('mc', el('mcPr', val('count', n), val('mcJc', 'center'))))), ...rows.map((r) => el('mr', ...Array.from({ length: n }, (_, k) => el('e', r[k] || [])))));
      return p[0] || p[1] ? fence(p[0], p[1], el('e', m)) : m;
    }
    function atom() {
      skip(); const t = T[i++]; if (t === undefined) return null;
      if (t === '{') { i--; return group(); }
      if (t === '^' || t === '_') { i--; return [run('\u200b')]; }
      if (t === '&' || t === '\\\\') return null;
      if (t[0] !== '\\') return t === '-' ? run('−') : t === '*' ? run('∗') : run(t);
      const c = t.slice(1);
      if (GREEK[c]) return run(GREEK[c]); if (SIGNS[c]) return run(SIGNS[c]); if (c in SPACE) return SPACE[c] ? run(SPACE[c]) : null;
      if (FUNC.includes(c)) { const r = [run(c, 'p')]; r.fn = true; return r; } if (LIMF.includes(c)) { const r = [run(c.replace(/^(lim|arg)(sup|inf|max|min)$/, '$1 $2'), 'p')]; r.lim = true; return r; }
      if (ACC[c]) return el('acc', el('accPr', val('chr', ACC[c])), el('e', group()));
      switch (c) {
        case 'frac': case 'dfrac': case 'tfrac': case 'cfrac': return el('f', el('num', group()), el('den', group()));
        case 'binom': return fence('(', ')', el('e', el('f', el('fPr', val('type', 'noBar')), el('num', group()), el('den', group()))));
        case 'sqrt': { let deg = null; if (peek() === '[') { i++; deg = list([']']); i++; } return el('rad', !deg && el('radPr', val('degHide', '1')), el('deg', deg || []), el('e', group())); }
        case 'left': { const a = delim(), l = list(['\\right']); let b = ''; if (T[i] === '\\right') { i++; b = delim(); } else problems.push('\\left needs a \\right.'); return fence(a, b, el('e', l)); }
        case 'overline': case 'bar': return el('bar', el('barPr', val('pos', 'top')), el('e', group())); case 'underline': return el('bar', el('barPr', val('pos', 'bot')), el('e', group()));
        case 'overbrace': return el('groupChr', el('groupChrPr', val('chr', '⏞'), val('pos', 'top'), val('vertJc', 'bot')), el('e', group())); case 'underbrace': return el('groupChr', el('e', group()));
        case 'text': case 'textrm': case 'mbox': return run(raw(), 'nor'); case 'mathrm': case 'operatorname': return run(raw(), 'p'); case 'mathbf': case 'boldsymbol': case 'bm': return run(raw().replace(/\\([a-zA-Z]+)/g, (m, k) => GREEK[k] || m), c === 'mathbf' ? 'b' : 'bi'); case 'mathit': return run(raw());
        case 'mathbb': return run(raw().replace(/[A-Z]/g, (x) => ({ C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' }[x] || String.fromCodePoint(0x1d538 + x.charCodeAt(0) - 65)))); case 'mathcal': return run(raw().replace(/[A-Z]/g, (x) => ({ B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ' }[x] || String.fromCodePoint(0x1d49c + x.charCodeAt(0) - 65))));
        case 'begin': return table(raw()); case 'end': raw(); return null; case 'right': return null; case 'displaystyle': case 'textstyle': case 'limits': case 'nolimits': return null; case '{': case '}': case '%': case '$': case '#': case '_': case '&': case '^': return run(c); case '|': return run('‖');
        default: problems.push(`"\\${c}" is not known here.`); return run(c, 'p');
      }
    }
    const lines = [[]]; while (i < T.length) { lines[lines.length - 1].push(...list(['&', '\\\\'])); if (T[i] === '&') i++; else if (T[i] === '\\\\') { i++; lines.push([]); } }
    const body = lines.length > 1 ? [el('eqArr', ...lines.map((l) => el('e', l)))] : lines[0], math = el('oMath', body);
    return { el: block ? el('oMathPara', math) : math, problems: [...new Set(problems)], empty: !math.textContent.trim() };
  };

  // ---- equation to text ----
  const NAME = new Map([...Object.entries(GREEK), ...Object.entries(SIGNS)].reverse().map(([k, v]) => [v, k])), BACK = Object.fromEntries(Object.entries(BIG).map(([k, v]) => [v, k])), ACCB = Object.fromEntries(Object.entries(ACC).reverse().map(([k, v]) => [v, k])); NAME.set('→', 'to'); NAME.set('≤', 'leq'); NAME.set('≥', 'geq'); NAME.set('≠', 'neq'); NAME.delete('°'); NAME.set('°', 'degree');
  const kids = (e, n) => (e ? [...e.children].filter((c) => c.namespaceURI === M && (!n || c.localName === n)) : []), kid = (e, n) => kids(e, n)[0], mval = (e, n) => { const k = kid(e, n); return k ? k.getAttributeNS(M, 'val') : null; };
  const esc = (t) => [...t].map((c) => (c === '−' ? '-' : c === '∗' ? '*' : NAME.has(c) ? `\\${NAME.get(c)} ` : /[{}%$#_&^]/.test(c) ? '\\' + c : c === '\u2003' ? '\\quad ' : c === '\u2009' ? '\\,' : c === '\u2005' ? '\\;' : c === '\u200b' ? '' : c)).join('');
  // Returns null for the rare equation that this short form cannot express.
  DE.mathToTex = (node) => {
    let ok = true; const no = () => { ok = false; return ''; };
    const D = (c) => (c === '' || c == null ? '.' : c === '{' || c === '}' ? '\\' + c : c === '‖' ? '\\|' : NAME.has(c) ? '\\' + NAME.get(c) : c), g = (e) => `{${all(e).trim()}}`, s = (e) => { const t = all(e).trim(); return /^[A-Za-z0-9]$/.test(t) ? t : `{${t}}`; }, b = (e) => { const t = all(e).trim(); return /^(\\?[A-Za-z]+|[A-Za-z0-9)\]])$/.test(t) && !/^[A-Za-z]{2,}$/.test(t) ? t : `{${t}}`; };
    const all = (p) => kids(p).map(one).join('');
    function one(e) {
      const pr = kid(e, e.localName + 'Pr'), E = kid(e, 'e');
      switch (e.localName) {
        case 'r': { const t = kids(e, 't').map((x) => x.textContent).join(''), rp = kid(e, 'rPr'), st = mval(rp, 'sty'); if (kid(rp, 'nor')) return `\\text{${t}}`; if (st === 'p' && /^[a-zA-Z ]{2,}$/.test(t)) { const f = t.replace(/ /g, ''); return FUNC.includes(f) || LIMF.includes(f) ? `\\${f} ` : `\\mathrm{${t}}`; } if (st === 'b') return `\\mathbf{${t}}`; if (st === 'bi') return `\\bm{${esc(t).trim()}}`; return esc(t); }
        case 'f': { const t = mval(pr, 'type'); if (t === 'noBar') return `\\binom${g(kid(e, 'num'))}${g(kid(e, 'den'))}`; if (t === 'lin' || t === 'skw') return `${b(kid(e, 'num'))}/${b(kid(e, 'den'))}`; return `\\frac${g(kid(e, 'num'))}${g(kid(e, 'den'))}`; }
        case 'sSup': return /^′+$/.test(kid(e, 'sup').textContent) ? b(E) + "'".repeat(kid(e, 'sup').textContent.length) : `${b(E)}^${s(kid(e, 'sup'))}`; case 'sSub': return `${b(E)}_${s(kid(e, 'sub'))}`; case 'sSubSup': return `${b(E)}_${s(kid(e, 'sub'))}^${s(kid(e, 'sup'))}`;
        case 'rad': { const d = kid(e, 'deg'); return `\\sqrt${d && d.textContent && !/^(1|on|true)$/.test(mval(pr, 'degHide') || '') ? `[${all(d)}]` : ''}${g(E)}`; }
        case 'nary': { const c = mval(pr, 'chr') || '∫'; if (!BACK[c]) return no(); return `\\${BACK[c]}${kid(e, 'sub') && kid(e, 'sub').textContent ? `_${s(kid(e, 'sub'))}` : ''}${kid(e, 'sup') && kid(e, 'sup').textContent ? `^${s(kid(e, 'sup'))}` : ''} ${all(E)} `; }
        case 'd': { const c = (n, d) => { const k = kid(pr, n); return k ? k.getAttributeNS(M, 'val') || '' : d; }, a = c('begChr', '('), z = c('endChr', ')'), es = kids(e, 'e'), inner = es.length === 1 && kids(es[0]).filter((x) => x.localName !== 'ctrlPr'); if (inner && inner.length === 1 && inner[0].localName === 'f' && mval(kid(inner[0], 'fPr'), 'type') === 'noBar' && a === '(') return one(inner[0]); if (inner && inner.length === 1 && inner[0].localName === 'm') { const n = Object.keys(PAIR).find((k) => k !== 'aligned' && PAIR[k][0] === a && PAIR[k][1] === z && k !== 'cases'); if (n) return grid(inner[0], n); } if (inner && inner.length === 1 && inner[0].localName === 'eqArr' && a === '{' && !z) return rows(inner[0], 'cases'); return `\\left${D(a)}${es.map(all).join(D(c('sepChr', '|')))}\\right${D(z)}`; }
        case 'func': return `${all(kid(e, 'fName')).trim()} ${all(E)}`; case 'limLow': return `${all(E).trim()}_${s(kid(e, 'lim'))}`; case 'limUpp': return no();
        case 'acc': { const c = mval(pr, 'chr') || '\u0302'; return ACCB[c] ? `\\${ACCB[c]}${g(E)}` : no(); } case 'bar': return `\\${mval(pr, 'pos') === 'top' ? 'overline' : 'underline'}${g(E)}`;
        case 'groupChr': { const c = mval(pr, 'chr') || '⏟'; return c === '⏞' ? `\\overbrace${g(E)}` : c === '⏟' ? `\\underbrace${g(E)}` : no(); }
        case 'm': return grid(e, 'matrix'); case 'eqArr': return rows(e, 'aligned'); case 'oMath': case 'box': return all(e.localName === 'box' ? E : e); case 'ctrlPr': case 'argPr': return ''; default: return /Pr$/.test(e.localName) ? '' : no();
      }
    }
    const grid = (m, n) => `\\begin{${n}} ${kids(m, 'mr').map((r) => kids(r, 'e').map(all).join(' & ')).join(' \\\\ ')} \\end{${n}}`, rows = (m, n) => (n === 'aligned' ? kids(m, 'e').map(all).join(' \\\\ ') : `\\begin{${n}} ${kids(m, 'e').map(all).join(' \\\\ ')} \\end{${n}}`);
    const list = node.localName === 'oMathPara' ? kids(node, 'oMath') : [node]; if ([...node.getElementsByTagNameNS(W, '*')].some((e) => ['ins', 'del', 'fldChar', 'drawing'].includes(e.localName))) return null;
    const out = list.map(all).join(' \\\\ ').replace(/ +/g, ' ').trim(); return ok ? out : null;
  };
  DE.mathNode = (math) => DE.schema.nodes.atom.create({ kind: 'math', lvl: 'p', text: math.textContent, xml: DE.Store.put([math]) });
  DE.MATH_KEYS = [['a/b', '\\frac{a}{b}'], ['x²', 'x^{2}'], ['x₁', 'x_{1}'], ['√', '\\sqrt{x}'], ['∑', '\\sum_{i=1}^{n} '], ['∫', '\\int_{a}^{b} '], ['∂', '\\frac{\\partial u}{\\partial t}'], ['( )', '\\left( x \\right)'], ['x̄', '\\bar{x}'], ['x̂', '\\hat{x}'], ['lim', '\\lim_{x \\to 0} '], ['[ ]', '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}'], ['{', '\\begin{cases} a \\\\ b \\end{cases}'], ['±', '\\pm '], ['⋅', '\\cdot '], ['×', '\\times '], ['≤', '\\leq '], ['≥', '\\geq '], ['≠', '\\neq '], ['≈', '\\approx '], ['→', '\\to '], ['∞', '\\infty '], ['∇', '\\nabla '], ['α', '\\alpha '], ['β', '\\beta '], ['γ', '\\gamma '], ['δ', '\\delta '], ['ε', '\\varepsilon '], ['θ', '\\theta '], ['λ', '\\lambda '], ['μ', '\\mu '], ['π', '\\pi '], ['σ', '\\sigma '], ['τ', '\\tau '], ['φ', '\\varphi '], ['ω', '\\omega '], ['Δ', '\\Delta '], ['Σ', '\\Sigma '], ['Ω', '\\Omega '], ['ab', '\\text{words}']];
})();
