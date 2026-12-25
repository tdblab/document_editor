// The writing helper: spelling, grammar and wordiness in English, checked on this computer.
// The engine is Harper (lib/harper.js). It runs in a worker, a separate thread, so typing never waits for it.
// The rules under "own rules" were written for this app and cover mistakes that are common in reports and papers.
(function () {
  const DE = window.DE, { $, el, toast } = DE.ui, { Plugin, PluginKey } = PM.state, { Decoration, DecorationSet } = PM.view;
  const wKey = new PluginKey('writing');
  const KINDS = { spell: 'Spelling', grammar: 'Grammar', clear: 'Clearer writing' };
  const ENGLISH = ['American', 'British', 'Australian', 'Canadian', 'Indian'];

  // ---- settings, kept only in this browser ----
  const set = { on: false, english: 0, words: [] };
  try { Object.assign(set, JSON.parse(localStorage.getItem('editor-writing') || '{}')); } catch (e) { /* storage can be switched off */ }
  const keep = () => { try { localStorage.setItem('editor-writing', JSON.stringify(set)); } catch (e) { /* the settings then last until the page closes */ } };

  // ---- the engine ----
  // This function is sent to the worker as text, so it may only use what is inside it.
  function engine(self) {
    let ready = null, linter = null, english = -1;
    const start = async (data) => {
      const raw = atob(data), b = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
      self.HARPER.init(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    };
    self.onmessage = async ({ data: m }) => {
      try {
        if (m.start) { ready = start(m.start); await ready; self.postMessage({ ready: true }); return; }
        await ready; const H = self.HARPER; if (!linter || english !== m.english) { if (linter) linter.free(); linter = H.Linter.new(m.english); english = m.english; }
        if (m.ask) { self.postMessage({ id: m.id, english: linter.is_likely_english(m.ask) }); return; }
        const list = linter.lint(m.text, H.Language.Plain, false, undefined, true, false).map((l) => { const s = l.span(), o = { from: s.start, to: s.end, bad: l.get_problem_text(), kind: l.lint_kind(), say: l.message(), fix: l.suggestions().map((q) => ({ k: q.kind(), t: q.get_replacement_text() })) }; l.free(); return o; });
        self.postMessage({ id: m.id, list });
      } catch (e) { self.postMessage({ id: m.id, failed: String((e && e.message) || e) }); }
    };
  }
  let port = null, loading = null, jobs = new Map(), nextId = 0, state = 'off'; // off, loading, ready, failed
  const script = (src) => new Promise((ok, bad) => { const s = el('script', { src, onload: () => { s.remove(); ok(); }, onerror: () => bad(new Error('The writing helper could not be loaded. Check that the lib folder is complete.')) }); document.head.append(s); });
  const wake = () => loading || (loading = (async () => {
    state = 'loading'; status();
    if (!DE.harperGlue) await script('lib/harper.js'); if (!DE.harperData) await script('lib/harper-data.js');
    const url = URL.createObjectURL(new Blob([`(${DE.harperGlue})();(${engine})(self);`], { type: 'text/javascript' }));
    await new Promise((ok, bad) => {
      port = new Worker(url); port.onerror = (e) => bad(new Error(e.message || 'The writing helper could not start in this browser.'));
      port.onmessage = ({ data: m }) => { if (m.ready) return ok(); if (m.failed && m.id == null) return bad(new Error(m.failed)); const j = jobs.get(m.id); jobs.delete(m.id); if (j) j(m); };
      port.postMessage({ start: DE.harperData }); DE.harperData = null;
    });
    URL.revokeObjectURL(url); state = 'ready'; status();
  })().catch((e) => { state = 'failed'; loading = null; if (port) port.terminate(); port = null; status(); toast(e.message, true); throw e; }));
  const ask = (m) => new Promise((ok) => { const id = ++nextId; jobs.set(id, ok); port.postMessage({ ...m, id, english: set.english }); });

  // ---- own rules ----
  const NOT_PLURAL = /(ss|us|is|ics|news|series|species|lens|gas|bias|atlas|canvas|chaos|cosmos|corps|always|perhaps|across|this|has|was|does|as|its|yes|less|plus|whereas|besides|sometimes|christmas|texas|means|mechanics|diabetes|rabies|herpes|measles|biomass|glass|pancreas|alas|overseas|headquarters|crossroads|gallows|kudos)$/i;
  const plural = (w) => /[a-z]{2}s$/.test(w) && !NOT_PLURAL.test(w), single = (w) => (/[^aeiou]ies$/.test(w) && w.length > 4 ? w.slice(0, -3) + 'y' : /(ch|sh|x|ss)es$/.test(w) ? w.slice(0, -2) : w.slice(0, -1));
  const NUM = 'two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|many|few|\\d{2,}|[2-9]';
  const UNIT = 'time|day|week|month|year|hour|minute|second|cell|sample|replicate|experiment|embryo|gene|animal|slide|step|page|file';
  const RULES = [
    // [pattern, kind, message, what to put instead (null: nothing wrong after all)]. Group 1 is the part that changes.
    [/(?:^|[.!?]\s+|,\s+)(?:The|the|These|these|Those|those|Our|our|All|all|Both|both|Most|most|Some|some|Many|many)\s+([a-z]+s\s+(was|is|has|does))\b(?!\s*,)/g, 'grammar', 'The subject is plural, so the verb should be plural too.', (m) => { const [n, v] = m[1].split(/\s+/); return plural(n) ? [m[1].replace(/\S+$/, { was: 'were', is: 'are', has: 'have', does: 'do' }[v])] : null; }],
    [/(?:^|[.!?]\s+)([A-Z][a-z]+s\s+(was|is|has))\s+(?:shown|given|listed|found|done|seen|used|made|presented|described|performed|collected|measured|observed|obtained|analy[sz]ed|fixed|washed|stained|imaged|not|also|been|very|more|too)\b/g, 'grammar', 'The subject is plural, so the verb should be plural too.', (m) => { const [n, v] = m[1].split(/\s+/); return plural(n) ? [m[1].replace(/\S+$/, { was: 'were', is: 'are', has: 'have' }[v])] : null; }],
    [/\b((This|this|That|that)\s+(are|were|have))\b(?=\s+(?:an?|the|not|been|very|some|all|also)\b)/g, 'grammar', '"This" and "that" point to one thing. Use "these" or "those" for more than one.', (m) => { const one = { are: 'is', were: 'was', have: 'has' }[m[3]], two = { This: 'These', this: 'these', That: 'Those', that: 'those' }[m[2]], q = m.input.slice(0, m.index).trim(); return m[2][0] === 't' && q && !/[.!?,;:(]$/.test(q) ? null : [`${m[2]} ${one}`, `${two} ${m[3]}`]; }],
    [/\b((These|these|Those|those)\s+(is|was|has))\b/g, 'grammar', '"These" and "those" point to more than one thing.', (m) => { const q = m.input.slice(0, m.index).trim(); return q && !/[.!?,;:(]$/.test(q) && m[2][0] !== m[2][0].toUpperCase() ? null : [`${m[2]} ${{ is: 'are', was: 'were', has: 'have' }[m[3]]}`]; }],
    [/\b[Tt]here\s+(is|was)\s+(?:also\s+)?(?:(?:several|many(?! an?\b)|few|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?!percent|times|more\b)|(?:[2-9]|\d{2,})\s+(?!percent|times)[a-z]{3,}s\b)/g, 'grammar', 'More than one thing follows, so the verb should be plural.', (m) => [m[1] === 'is' ? 'are' : 'were']],
    [new RegExp(`\\b(?:${NUM})\\s+(${UNIT})(?=\\s+(?:at|in|on|with|for|and|of|from|after|before|to|were|are|was|is|per|each)\\b|\\s*[.,;:)]|\\s*$)`, 'gi'), 'grammar', 'More than one, so the word should be plural.', (m) => (/\bone\b|\bper\s+\S+\s*$/i.test(m[0]) || /(?:figure|fig\.?|table|step|day|week|page|section|chapter|part|version|stage|phase|no\.?|number|(?:19|20)\d\d|every|within|a|an|[-–.,\d])\s*$/i.test(m.input.slice(0, m.index)) || /^(19|20)\d\d\s/.test(m[0]) ? null : [m[1] === m[1].toUpperCase() ? m[1] + 'S' : m[1].replace(/y$/, /ay$/.test(m[1]) ? 'y' : 'ie') + 's'])],
    [/\b[Ee]very\s+([a-z]+s)\b/g, 'grammar', '"Every" is followed by a single thing.', (m) => (plural(m[1]) ? [single(m[1])] : null)],
    [/\b(?:one|One|each|Each)\s+of\s+(?:the|these|those|our|my|their)\s+[a-z]+s\s+(are|were|have)\b/g, 'grammar', 'The verb belongs to "one" or "each", so it should be singular.', (m) => [{ are: 'is', were: 'was', have: 'has' }[m[1]]]],
    [/\b(?:did|Did|does|Does|do|Do)(?:n't|n’t| not)\s+(went|was|were|had|saw|came|took|gave|showed|found|knew|made|got|began|changed|worked|increased|decreased|affected)\b/g, 'grammar', 'After "did not" or "does not", use the plain form of the verb.', (m) => [{ went: 'go', was: 'be', were: 'be', had: 'have', saw: 'see', came: 'come', took: 'take', gave: 'give', showed: 'show', found: 'find', knew: 'know', made: 'make', got: 'get', began: 'begin', changed: 'change', worked: 'work', increased: 'increase', decreased: 'decrease', affected: 'affect' }[m[1]]]],
    [/\b(et\.\s?al\.?|et al)(?=[\s,;)(]|$)/g, 'grammar', '"Et al." is written with one period, after "al".', () => ['et al.']],
    [/[a-z0-9)](\s+)[.,;](?=\s|$)/g, 'grammar', 'There is an extra space before this mark.', (m) => (m[1].includes('\t') ? null : [''])],
    [/\b((?:The|the|A|a) majority of)\b/g, 'clear', '"Most" says the same in fewer words.', (m) => [(m[1][0] < 'a' ? 'Most' : 'most') + (/^\s+(the|these|those|our|their|them|us)\b/.test(m.input.slice(m.index + m[1].length)) ? ' of' : '')]],
    ...[['utili[sz]e', 'use'], ['utili[sz]es', 'uses'], ['utili[sz]ed', 'used'], ['utili[sz]ing', 'using'], ['in order to', 'to'], ['due to the fact that', 'because'], ['in spite of the fact that', 'although'], ['despite the fact that', 'although'], ['at this point in time', 'now'], ['a large number of', 'many'], ['in the event that', 'if'], ['prior to', 'before'], ['subsequent to', 'after'], ['has the ability to', 'can'], ['have the ability to', 'can'], ['is able to', 'can'], ['are able to', 'can'], ['with regard to', 'about'], ['with regards to', 'about'], ['for the purpose of', 'for'], ['in close proximity to', 'near'], ['it is important to note that', ''], ['it should be noted that', ''], ['the reason why is that', 'because']]
      .map(([bad, good]) => [new RegExp(`\\b(${bad})\\b`, 'gi'), 'clear', good ? `"${good[0].toUpperCase() + good.slice(1)}" says the same in fewer or simpler words.` : 'The sentence says the same without these words.', (m) => [good ? (/^[A-Z]/.test(m[1]) ? good[0].toUpperCase() + good.slice(1) : good) : '']]),
  ];
  // Words that are fine in the lab but missing from the word list. Put together for this app.
  const LAB = new Set(`confocal differentially crispant crispants forewing forewings hindwing hindwings eyespot eyespots pupation pupal pupae prepupal instar instars imaginal ommatidia proboscis cuticle cuticular larval lepidopteran lepidopterans drosophilid nymphalid conspecific conspecifics heterospecific phenotypic phenotypically genotypic genotyping genotyped homozygote homozygotes heterozygote heterozygotes hemizygous
    transcriptome transcriptomes transcriptomic transcriptomics proteome proteomics proteomic metabolome metabolomics epigenome epigenomic epigenomics multiomic multiomics omics pseudotime pseudobulk scaffolds contigs contig indel indels amplicon amplicons oligo oligos oligonucleotide oligonucleotides exonic intronic intergenic intron introns exon exons isoform isoforms ortholog orthologs orthologous paralog paralogs paralogous homolog homologs homeobox homeodomain morphogen morphogens enhancer enhancers cis trans knockout knockouts knockdown knockdowns knockin
    cytoplasmic perinuclear intracellular extracellular transmembrane heterochromatin euchromatin chromatin nucleosome nucleosomes cytoskeleton cytoskeletal filopodia lamellipodia apicobasal mesenchymal epithelia epithelial endothelial neuroepithelial neuropil glia glial astrocyte astrocytes microglia oligodendrocyte oligodendrocytes interneuron interneurons telencephalon diencephalon tectum hindbrain midbrain forebrain habituation
    fluorophore fluorophores autofluorescence immunofluorescence immunohistochemistry immunostaining immunostained multiplexed multiplexing demultiplexed demultiplexing hybridization hybridisation permeabilization permeabilized permeabilised colocalization colocalized colocalised photobleaching photobleached bleached deconvolution voxel voxels binarized segmentation thresholded thresholding denoising centroid centroids microscopy microscopies
    centrifuged centrifugation supernatant resuspended resuspend aliquot aliquots aliquoted lysate lysates eluted elution pipetted pipette pipetting micropipette microinjection microinjected microinjections microfluidic microfluidics fluidics formaldehyde paraformaldehyde glycerol agarose acrylamide ethanol methanol isopropanol formamide dextran thermocycler cryosection cryosections vibratome
    normalized normalization covariate covariates multicollinearity heteroscedasticity nonparametric bootstrapped bootstrapping downsampled downsampling downstream upstream underpowered dataset datasets metadata dropdown clade clades monophyletic paraphyletic phylogenetic phylogeny phylogenies synapomorphy speciation allopatric sympatric seasonal polyphenism polyphenisms bioinformatics bioinformatic preprint preprints workflow workflows reproducibility rearing gravid ovipositor oviposition oviposit oviposited eclosion eclosed ecdysone ecdysteroid`.trim().split(/\s+/));
  const PLURALS = { datas: 'data', larvaes: 'larvae', pupaes: 'pupae', bacterias: 'bacteria', phenomenons: 'phenomena', criterias: 'criteria', analysises: 'analyses', hypothesises: 'hypotheses', antennaes: 'antennae', genuses: 'genera', mices: 'mice', stimuluses: 'stimuli', nucleuses: 'nuclei' };
  const PART = { wash: 'washed', fix: 'fixed', measure: 'measured', collect: 'collected', show: 'shown', observe: 'observed', detect: 'detected', analyze: 'analyzed', analyse: 'analysed', perform: 'performed', express: 'expressed', treat: 'treated', incubate: 'incubated', dissect: 'dissected', compare: 'compared', obtain: 'obtained', inject: 'injected', select: 'selected', repeat: 'repeated', normalize: 'normalized', identify: 'identified', isolate: 'isolated', quantify: 'quantified', determine: 'determined', examine: 'examined', remove: 'removed', mount: 'mounted', dilute: 'diluted', centrifuge: 'centrifuged', amplify: 'amplified', stain: 'stained', perturb: 'perturbed', describe: 'described', calculate: 'calculated', generate: 'generated', carry: 'carried' };
  RULES.push(
    [new RegExp(`\\b(${Object.keys(PLURALS).join('|')})\\b`, 'gi'), 'spell', '', (m) => { const w = PLURALS[m[1].toLowerCase()]; return [/^[A-Z]/.test(m[1]) ? w[0].toUpperCase() + w.slice(1) : w]; }],
    [new RegExp(`\\b(?:was|were|are|been|being)\\s+(?:(?:then|also|first|finally|further|highly|not|only|all)\\s+)?(${Object.keys(PART).join('|')})\\b(?!-)`, 'g'), 'grammar', 'After "was", "were" or "are", this verb needs its past form.', (m) => [PART[m[1]]]],
    [/\b[Tt]he number of\s+(?:(?!that\b|which\b|who\b|and\b)[a-z-]+\s+){1,3}(are|were|have)\b/g, 'grammar', 'The verb belongs to "the number", so it should be singular.', (m) => [{ are: 'is', were: 'was', have: 'has' }[m[1]]]],
    [/\b([Tt]heses)\s+[a-z]+s\b/g, 'spell', '', (m) => [m[1][0] + 'hese']],
  );
  function ownRules(text) {
    const out = [];
    for (const [re, kind, say, fix] of RULES) for (const m of text.matchAll(re)) {
      const f = fix(m); if (!f) continue;
      let from = m.index + m[0].lastIndexOf(m[1]), to = from + m[1].length, t = f;
      if (kind === 'clear' && f[0] === '') { // taking words out: the space after them goes too, and the next word takes over a capital
        const rest = /^,?\s+(\S)/.exec(text.slice(to)); if (!rest) continue; const cap = /^[A-Z]/.test(m[1]); to += rest[0].length; t = [cap ? rest[1].toUpperCase() : rest[1]];
      }
      out.push({ from, to, kind, say, fix: t, own: true });
    }
    return out;
  }
  DE.ownWritingRules = ownRules; // for the tests

  // ---- one paragraph ----
  // The words of a paragraph and, for each letter, where it sits in the document. Deleted words are left out; equations and pictures count as a blank.
  const HOLE = '\ufffc';
  function read(p) {
    let text = ''; const at = [], slant = [];
    p.forEach((n, o) => {
      if (n.marks.some((m) => m.type.name === 'track' && !/ins|To/.test(m.attrs.kind))) return;
      if (n.isText) { const it = n.marks.some((m) => m.type.name === 'italic' && m.attrs.v); for (let i = 0; i < n.text.length; i++) { at.push(o + i); slant.push(it); } text += n.text; return; }
      const k = n.type.name; if (k === 'atom' && !['math', 'field'].includes(n.attrs.kind)) return;
      text += k === 'tab' ? '\t' : k === 'hard_break' ? '\n' : HOLE; at.push(o); slant.push(false);
    });
    return { text, at, slant };
  }
  const GRAMMAR = new Set(['Agreement', 'Grammar', 'Miscellaneous', 'WordChoice', 'Usage', 'Punctuation', 'Repetition', 'Capitalization', 'Eggcorn', 'Malapropism', 'Nonstandard']), SPELL = new Set(['Spelling', 'Typo', 'BoundaryError']);
  // One letter added, left out, changed or swapped.
  const near = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i); return x.slice(1) === y || y.slice(1) === x || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2)); };
  // Turns the engine's findings into a tidy list: one per place, in our own three groups.
  function tidy(text, found, slant) {
    // The engine counts characters; JavaScript counts some of them, such as emoji, as two.
    const wideBefore = []; let c = 0; for (const ch of text) { wideBefore.push(c); c += ch.length; } wideBefore.push(c);
    const list = [];
    for (const f of found) {
      // Matters of taste: which dash or dots to use, a comma before "and", "all of the".
      if (f.kind === 'Formatting' || /Oxford comma|simplifying to `all the`/.test(f.say)) continue;
      const from = wideBefore[f.from]; let to = wideBefore[f.to]; const bad = text.slice(from, to); if (from == null || to == null || bad !== f.bad || bad.includes(HOLE)) continue;
      const kind = SPELL.has(f.kind) ? 'spell' : GRAMMAR.has(f.kind) ? 'grammar' : 'clear';
      if (kind === 'spell' && LAB.has(bad.toLowerCase())) continue; if (bad === 'min' && /\d\s*$/.test(text.slice(0, from))) continue; // 30 min
      // Names of species and genes: words in italics, in capitals, or with digits or capitals inside are not spelling mistakes.
      if (kind === 'spell' && (slant.slice(from, to).every(Boolean) || /\d|[a-z].*[A-Z]|^[A-Z]{2,}s?$|^[A-Z][A-Z0-9-]+$/.test(bad))) continue;
      // Names of people and places: a word with a capital inside a sentence, or in front of initials, counts only when it is one letter away from a known name.
      if (kind === 'spell' && /^\p{Lu}/u.test(bad)) { const q = text.slice(0, from).trimEnd(), inside = q && !/[.!?:]["”’)]*$/.test(q), initials = /^,?\s+(?:\p{Lu}{1,3}\b|\p{Lu}\.)/u.test(text.slice(to)), t = f.fix[0] && f.fix[0].t; if ((inside || initials) && !(t && /^\p{Lu}/u.test(t) && bad.length > 5 && near(bad, t))) continue; }
      if (f.kind === 'Capitalization' && from === 0) continue; // items of a list often start small
      if (f.kind === 'Readability') { const n = /(\d+) words/.exec(f.say); if (!n) continue; to = from + /^\S+(\s+\S+)?/.exec(bad)[0].length; list.push({ from, to, kind, say: `This sentence is ${n[1]} words long. Two shorter ones may read better.`, fix: [], rank: 6 }); continue; }
      const fix = [...new Set(f.fix.map((q) => (q.k === 1 ? '' : q.k === 2 ? bad + q.t : bad === 'A' && q.t === 'AN' && !/^\s+[A-Z]{2}/.test(text.slice(to)) ? 'An' : q.t)))].filter((t) => t !== bad).slice(0, 4);
      list.push({ from, to, kind, say: f.say.replace(/`([^`]*)`/g, '"$1"'), fix, rank: { BoundaryError: 0, Grammar: 1, Agreement: 1, Spelling: 3, Typo: 4 }[f.kind] ?? 2 });
    }
    for (const f of ownRules(text)) list.push({ ...f, rank: f.kind === 'clear' ? 5 : f.kind === 'spell' ? -1 : 1.5 });
    list.sort((a, b) => a.rank - b.rank || a.from - b.from); const out = [];
    for (const f of list) if (!out.some((o) => f.from < o.to && o.from < f.to)) out.push(f);
    out.forEach((f) => { f.bad = text.slice(f.from, f.to); if (f.kind === 'spell') f.say = f.fix.length ? 'This word is not in the dictionary.' : 'This word is not in the dictionary, and no close match was found.'; });
    return out.sort((a, b) => a.from - b.from);
  }

  // ---- following the document ----
  let view = null, cache = new Map(), waiting = new Set(), ignored = new Set(), items = [], timer = 0, typing = 0, foreign = false, hooks = {}, round = 0, looking = 0;
  const mine = (w) => set.words.includes(w) || set.words.includes(w[0].toLowerCase() + w.slice(1));
  const forget = () => { cache = new Map(); waiting = new Set(); round++; };
  const idOf = (text, f) => [text.slice(Math.max(0, f.from - 20), f.from), f.bad, text.slice(f.to, f.to + 20), f.kind].join('\u0001');
  const paras = (doc, fn) => doc.descendants((n, pos) => { if (n.type.name !== 'paragraph') return true; if (n.content.size) fn(n, pos); return false; });
  // Collects what is known, underlines it, and sends new paragraphs to the engine, the ones on the screen first.
  async function look() { looking++; try { await scan(); } finally { looking--; if (!looking) status(); } }
  async function scan() {
    if (!view || !set.on) return;
    try { await wake(); } catch (e) { set.on = false; keep(); draw([]); return; }
    if (!view || !set.on) return;
    const me = round, doc = view.state.doc, all = doc.textBetween(0, Math.min(doc.content.size, 6000), ' ', ' ').slice(0, 3000);
    if (all.split(/\s+/).length > 12) { const a = await ask({ ask: all }); if (me !== round || !view) return; if (foreign !== !a.english) { foreign = !a.english; status(); } } else foreign = false;
    if (foreign) return draw([]);
    const todo = new Set(); paras(view.state.doc, (n) => { const r = read(n), k = r.text; if (/\p{L}{2}/u.test(k) && !cache.has(key(r)) && !waiting.has(key(r))) todo.add(JSON.stringify([k, r.slant.map((x) => (x ? 1 : 0)).join('')])); });
    show(); if (!todo.size) return status();
    let n = 0;
    for (const j of todo) {
      const [text, s] = JSON.parse(j), slant = [...s].map((x) => x === '1'), k = key({ text, slant }); waiting.add(k);
      ask({ text }).then((m) => { if (me !== round) return; waiting.delete(k); cache.set(k, m.list ? tidy(text, m.list, slant) : []); if (++n % 12 === 0 || !waiting.size) show(); });
    }
    status();
  }
  const key = (r) => r.text + '\u0002' + r.slant.reduce((a, x, i) => (x !== (r.slant[i - 1] || false) ? a + i + ',' : a), '');
  function show() {
    if (!view || !set.on) return; const list = [], { head, empty } = view.state.selection, fresh = Date.now() - typing < 1500;
    if (!foreign) paras(view.state.doc, (n, pos) => {
      const r = read(n), found = cache.get(key(r)); if (!found) return;
      for (const f of found) {
        const id = idOf(r.text, f); if (ignored.has(id) || (f.kind === 'spell' && mine(f.bad))) continue;
        const from = pos + 1 + r.at[f.from], to = pos + 1 + r.at[f.to - 1] + 1;
        if (fresh && empty && head > from && head <= to) continue; // the word being typed is left alone
        list.push({ ...f, from, to, id, before: r.text.slice(Math.max(0, f.from - 34), f.from).replace(/^\S*\s/, (x) => (f.from > 34 ? '' : x)), after: r.text.slice(f.to, f.to + 34).replace(/\s\S*$/, (x) => (r.text.length > f.to + 34 ? ' …' : x)) });
      }
    });
    draw(list);
  }
  function draw(list) { items = list; if (view) view.dispatch(view.state.tr.setMeta(wKey, list).setMeta('addToHistory', false)); status(); }
  function status() {
    const b = $('b-write'); if (!b) return; b.hidden = !view || !set.on; const n = items.length;
    b.textContent = state === 'loading' ? 'Starting the writing check' : foreign ? 'Writing: not English' : (waiting.size || looking) && !n ? 'Checking the writing' : n ? `${n} writing ${n === 1 ? 'tip' : 'tips'}` : 'No writing tips'; if (hooks.redraw) hooks.redraw();
  }
  DE.writingPlugin = () => new Plugin({ key: wKey,
    state: { init: () => DecorationSet.empty, apply(tr, v) { const m = tr.getMeta(wKey); if (m) return DecorationSet.create(tr.doc, m.map((f, i) => Decoration.inline(f.from, f.to, { class: 'wr wr-' + f.kind, 'data-wr': i }))); return tr.docChanged ? v.map(tr.mapping, tr.doc) : v; } },
    props: { decorations: (s) => wKey.getState(s) } });

  // ---- making a change ----
  // Only the letters that differ are replaced, so the look of the rest stays, and recorded changes show just the difference.
  function change(tr, f, to) {
    let from = f.from, end = f.to, a = 0; const old = f.bad, plain = tr.doc.textBetween(from, end, null, HOLE) === old;
    if (!plain) return false; const max = Math.min(old.length, to.length); while (a < max && old[a] === to[a]) a++; let b = 0; while (b < max - a && old[old.length - 1 - b] === to[to.length - 1 - b]) b++;
    // Taking a whole word out also takes the space before it.
    if (to === '' && /\s/.test(tr.doc.textBetween(Math.max(0, from - 1), from, null, HOLE)) && tr.doc.resolve(from).parentOffset > 0 && !/^\s+$/.test(old)) from -= 1; else { from += a; end -= b; }
    const text = to === '' ? '' : to.slice(a, to.length - b), marks = tr.doc.resolve(Math.min(from + 1, end)).marks(); if (text) { if (end > from) tr.replaceWith(from, end, DE.schema.text(text, marks)); else tr.insert(from, DE.schema.text(text, tr.doc.resolve(from).marks())); } else tr.delete(from, end); return true;
  }
  const now = (f) => items.find((x) => x.id === f.id && x.from === f.from) || items.find((x) => x.id === f.id);
  const twins = (f, t) => items.filter((x) => x.kind === f.kind && x.bad === f.bad && x.fix.includes(t));
  function apply(f, to, every) {
    const list = every ? twins(f, to) : [now(f)].filter(Boolean); if (!list.length) return; const tr = view.state.tr; let n = 0;
    [...list].sort((a, b) => b.from - a.from).forEach((x) => { if (change(tr, x, to)) n++; }); shut();
    if (!n) return toast('This one has a note or a picture inside, so please change it by hand.', true);
    view.dispatch(tr); typing = 0; items = items.filter((x) => !list.includes(x)); if (every) toast(`Changed in ${n} places`); clearTimeout(timer); timer = setTimeout(look, 30);
  }
  function ignore(f) { ignored.add(f.id); shut(); typing = 0; show(); }
  function learn(word) { if (!set.words.includes(word)) { set.words.push(word); set.words.sort((a, b) => a.localeCompare(b)); keep(); } shut(); show(); toast(`"${word}" is now one of your words`); }
  const label = (f, t) => (t === '' ? (/^\s+$/.test(f.bad) ? 'Remove the space' : 'Remove') : t.length > 60 ? t.slice(0, 60) + '…' : t);
  function buttons(f, max) {
    const B = (t, fn, o = {}) => el('button', { type: 'button', textContent: t, onmousedown: (e) => e.preventDefault(), onclick: fn, ...o }), out = f.fix.slice(0, max).map((t) => B(label(f, t), () => { apply(f, t); view.focus(); }, { className: 'fix' }));
    const n = f.fix.length ? twins(f, f.fix[0]).length : 0; if (n > 1) out.push(B(`"${label(f, f.fix[0])}" in all ${n} places`, () => apply(f, f.fix[0], true)));
    if (f.kind === 'spell') out.push(B('Add to my words', () => learn(f.bad))); out.push(B('Ignore', () => ignore(f))); return out;
  }

  // ---- the little card at an underlined word ----
  let card = null; const shut = () => { if (card) { card.remove(); card = null; } };
  function open(f, box) {
    shut(); card = el('div', { id: 'wr-card', role: 'dialog', ariaLabel: KINDS[f.kind] }, el('b', { textContent: KINDS[f.kind] }), el('p', { textContent: f.say }), el('div', { className: 'wr-acts' }, ...buttons(f, 4))); document.body.append(card);
    const w = card.offsetWidth, h = card.offsetHeight; card.style.left = Math.max(8, Math.min(innerWidth - w - 8, box.left)) + 'px'; card.style.top = (box.bottom + h + 14 > innerHeight ? Math.max(8, box.top - h - 6) : box.bottom + 6) + 'px';
  }
  document.addEventListener('mousedown', (e) => { if (card && !card.contains(e.target)) shut(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && card) { e.stopPropagation(); shut(); if (view) view.focus(); } }, true);
  document.addEventListener('scroll', (e) => { if (card && !card.contains(e.target)) shut(); }, true);

  // ---- what the Word screen uses ----
  DE.writing = {
    get on() { return set.on; }, get items() { return items; }, get busy() { return state === 'loading' || looking > 0 || waiting.size > 0; },
    start(v, h) { view = v; hooks = h; items = []; ignored = new Set(); foreign = false; forget(); v.dom.spellcheck = !set.on; v.dom.addEventListener('click', (e) => { const w = e.target.closest && e.target.closest('.wr'); if (!w || !v.state.selection.empty) return; const p = v.posAtDOM(w, 0), f = items.find((x) => p >= x.from && p < x.to); if (f) open(f, w.getBoundingClientRect()); }); status(); if (set.on) look(); },
    stop() { shut(); view = null; items = []; hooks = {}; forget(); clearTimeout(timer); status(); },
    changed() { if (!set.on) return; shut(); typing = Date.now(); clearTimeout(timer); timer = setTimeout(() => { look(); timer = setTimeout(show, 1200); }, 450); },
    turn(on) { set.on = on; keep(); shut(); if (view) view.dom.spellcheck = !on; if (on) look(); else { draw([]); } status(); },
    panel(go) {
      const tick = el('input', { type: 'checkbox', checked: set.on, onchange: () => DE.writing.turn(tick.checked) }), pick = el('select', { onchange: () => { set.english = +pick.value; keep(); forget(); show(); look(); } }, ...ENGLISH.map((t, i) => el('option', { value: i, textContent: t, selected: i === set.english }))), g = (t, ...c) => el('div', { className: 'grp' }, ...(t ? [el('h3', { textContent: t })] : []), ...c.filter(Boolean)), P = (t, c = '') => el('p', { textContent: t, className: c });
      const out = [g('', el('label', { className: 'chk' }, tick, 'Check my writing as I type'), el('label', {}, 'English', pick), P('Runs on this computer. Your text is not sent anywhere.', 'quiet'))]; if (!set.on) return out;
      if (state !== 'ready') return [...out, g('', P('Starting. This takes a few seconds the first time.'))]; if (foreign) return [...out, g('', P('This text does not look like English, and English is the only language the check can read.'))];
      if (!items.length) out.push(g('', P(DE.writing.busy ? 'Checking' : 'Nothing to report.', 'say'), DE.writing.busy ? null : P('No tool finds everything, so give important text one more read.')));
      for (const k of Object.keys(KINDS)) { const l = items.filter((f) => f.kind === k); if (l.length) out.push(g(`${KINDS[k]} (${l.length})`, ...l.slice(0, 60).map((f) => el('div', { className: 'card wrc-' + k }, el('button', { className: 'item', onclick: () => go(f) }, el('span', {}, f.before, el('mark', { textContent: f.bad }), f.after), el('i', { textContent: f.say })), el('div', { className: 'card-acts' }, ...buttons(f, 3)))), l.length > 60 ? P(`And ${l.length - 60} more. They appear here as you go through these.`) : null)); }
      if (set.words.length) out.push(g('My words', P('These are never marked as misspelled.', 'quiet'), el('div', { className: 'mine' }, ...set.words.map((w) => el('button', { type: 'button', textContent: w + ' ×', title: 'Take this word off the list', onclick: () => { set.words = set.words.filter((x) => x !== w); keep(); show(); } })))));
      out.push(g('', P('Words in italics, in capitals or with numbers are not checked for spelling, because they are often names of species, genes and products.', 'quiet'))); return out;
    },
  };
})();
