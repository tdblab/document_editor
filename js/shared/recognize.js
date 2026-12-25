// Works out what a dropped file is by looking inside it. The name is only a hint, because names are often wrong or missing.
(function () {
  const DE = window.DE;
  const stop = (head, message) => { throw Object.assign(new Error(message), { head }); };
  const MAIN = { word: ['.docx', '.docm', '.dotx'], sheet: ['.xlsx', '.xlsm', '.xltx'], slide: ['.pptx', '.pptm', '.ppsx', '.potx'] };
  const ext = (name) => (/\.[^.\s]{1,8}$/.exec(name) || [''])[0].toLowerCase();
  const swap = (name, e) => name.slice(0, name.length - ext(name).length) + e;
  const starts = (b, ...n) => n.every((v, i) => b[i] === v);

  // Old Office files and password-protected files share one container. The names of the streams inside tell them apart.
  function oldType(b, name) {
    const wide = (t) => [...t].flatMap((c) => [c.charCodeAt(0), 0]), find = (t) => { const w = wide(t); outer: for (let i = b.indexOf(w[0]); i >= 0 && i < b.length - w.length; i = b.indexOf(w[0], i + 1)) { for (let j = 1; j < w.length; j++) if (b[i + j] !== w[j]) continue outer; return true; } return false; };
    if (find('EncryptedPackage')) stop('This file is locked with a password.', 'Open it in the program that made it, remove the password, save it and drop it here again.');
    const [what, now] = find('WordDocument') ? ['Word', '.docx'] : find('PowerPoint Document') ? ['PowerPoint', '.pptx'] : find('Workbook') || find('Book') ? ['Excel', '.xlsx'] : ({ '.doc': ['Word', '.docx'], '.ppt': ['PowerPoint', '.pptx'], '.xls': ['Excel', '.xlsx'] }[ext(name)] || []);
    if (!what) stop('This type of file cannot be opened here.', 'The page opens Word, Excel, PowerPoint and CSV files.');
    stop(`This is an old ${what} file, from before 2007.`, `The page opens the newer kind. Save the file as ${now} and drop it here again.`);
  }

  async function office(buffer, name) {
    const z = await DE.openZip(buffer.slice(0)), names = [...z.entries.keys()];
    let kind = z.has('word/document.xml') ? 'word' : z.has('xl/workbook.xml') ? 'sheet' : z.has('ppt/presentation.xml') ? 'slide' : null;
    if (!kind && z.has('[Content_Types].xml')) { const t = await z.text('[Content_Types].xml'); kind = /wordprocessingml\.(document|template)\.main|word\.(document|template)\.macroEnabled\.main/i.test(t) ? 'word' : /spreadsheetml\.(sheet|template)\.main|excel\.(sheet|template)\.macroEnabled\.main/i.test(t) ? 'sheet' : /presentationml\.(presentation|slideshow|template)\.main|powerpoint\.(presentation|slideshow|template)\.macroEnabled\.main/i.test(t) ? 'slide' : null; }
    if (kind) return { kind, buffer, name: MAIN[kind].includes(ext(name)) ? name : swap(name, MAIN[kind][0]) };
    if (z.has('xl/workbook.bin')) stop('This is a binary Excel file (.xlsb).', 'Save it as .xlsx and drop it here again.');
    const m = z.has('mimetype') ? await z.text('mimetype') : '';
    if (/opendocument/.test(m)) stop('This is an OpenDocument file.', `Save it as ${/spreadsheet/.test(m) ? '.xlsx' : /presentation/.test(m) ? '.pptx' : '.docx'} and drop it here again.`);
    if (/epub/.test(m)) stop('This is an e-book.', 'The page opens Word, Excel, PowerPoint and CSV files.');
    if (names.some((n) => /\.iwa$|^Index\.zip$/i.test(n))) stop('This is a Pages, Numbers or Keynote file.', 'Export it as Word, Excel or PowerPoint first, then drop the exported file here.');
    if (names.length) stop('This is a ZIP folder.', 'Unpack it first, then drop one of the files inside.');
    stop('This file is empty or damaged.', 'If you have another copy, try that one.');
  }

  // Plain text that is laid out in columns becomes a sheet. All other text becomes a document.
  const columns = (t) => { const l = t.split(/\r\n|\r|\n/).filter((x) => x.trim()).slice(0, 40); return l.length > 1 && ['\t', ',', ';'].some((d) => { const n = l.map((x) => x.replace(/"[^"]*"/g, '').split(d).length - 1), top = n[0]; return top > 0 && n.filter((x) => x === top).length >= l.length * 0.9 && (d !== ',' || !l.some((x) => /[.!?]\s*$/.test(x))); }); };
  async function asDocument(text, name) {
    const z = DE.Zip.read(await (await DE.blank()).arrayBuffer()), safe = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = text.replace(/\s+$/, '').split(/\r\n|\r|\n/).map((l) => `<w:p>${l ? `<w:r>${safe(l).split('\t').map((s) => (s ? `<w:t xml:space="preserve">${s}</w:t>` : '')).join('<w:tab/>')}</w:r>` : ''}</w:p>`).join('');
    const x = await z.text('word/document.xml'), a = x.indexOf('<w:body>') + 8, at = x.lastIndexOf('<w:sectPr'), end = x.indexOf('</w:body>');
    z.set('word/document.xml', x.slice(0, a) + body + x.slice(at > a ? at : end));
    return { kind: 'word', buffer: await (await z.write()).arrayBuffer(), name: swap(name, '.docx') };
  }
  function decode(b) {
    if (starts(b, 0xff, 0xfe)) return new TextDecoder('utf-16le').decode(b); if (starts(b, 0xfe, 0xff)) return new TextDecoder('utf-16be').decode(b);
    if (b.subarray(0, 4096).includes(0)) return null;
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { const t = new TextDecoder('windows-1252').decode(b); return (t.slice(0, 4096).match(/[\u0001-\u0008\u000e-\u001f]/g) || []).length > 4 ? null : t; }
  }

  DE.recognize = async (file) => {
    let buffer; const { name } = file, e = ext(name);
    try { buffer = await file.arrayBuffer(); } catch (x) { stop('This file could not be read.', 'If it is a folder, drop one of the files inside it. If it is kept in the cloud, download it first. If another program has it open, close it there and try again.'); }
    const b = new Uint8Array(buffer);
    if (!b.length) stop('This file is empty.', 'There is nothing in it to open. If it is still downloading, wait a moment and try again.');
    if (starts(b, 0x50, 0x4b) && (b[2] === 3 || b[2] === 5)) return office(buffer, name);
    if (starts(b, 0xd0, 0xcf, 0x11, 0xe0)) oldType(b, name);
    if (starts(b, 0x25, 0x50, 0x44, 0x46)) stop('This is a PDF.', 'The page can save your work as a PDF, but it cannot edit one. If you have the Word, Excel or PowerPoint file it came from, drop that here.');
    if (file.type.startsWith('image/') || starts(b, 0x89, 0x50, 0x4e, 0x47) || starts(b, 0xff, 0xd8, 0xff) || starts(b, 0x47, 0x49, 0x46, 0x38)) stop('This is a picture.', 'Start or open a document first, then drop the picture into it.');
    if (e === '.csv' || e === '.tsv') return { kind: 'sheet', buffer, name };
    const t = decode(b);
    if (t !== null) {
      const top = t.slice(0, 400).replace(/^\uFEFF/, '').trimStart();
      if (top.startsWith('{\\rtf')) stop('This is a rich text file (.rtf).', 'Save it as .docx and drop it here again.');
      if (/^<(\?xml|!doctype|html|svg|table|meta)/i.test(top)) stop('This is a web page or a data file.', e === '.xls' ? 'It is named like an Excel file but holds a web table. Open it in a spreadsheet program, save it as .xlsx and drop it here again.' : 'The page opens Word, Excel, PowerPoint and CSV files.');
      if (columns(t)) return { kind: 'sheet', buffer, name: e === '.txt' ? name : swap(name, '.tsv') };
      if (!t.trim()) stop('This file is empty.', 'There is nothing in it to open.');
      return asDocument(t.replace(/^\uFEFF/, ''), name);
    }
    if (MAIN.word.concat(MAIN.sheet, MAIN.slide).includes(e)) stop('This file is damaged.', 'It is named like an Office file, but the inside is something else. If it came from an e-mail or a website, download it again.');
    stop('This type of file cannot be opened here.', 'The page opens Word, Excel, PowerPoint, CSV and text files.');
  };
})();
