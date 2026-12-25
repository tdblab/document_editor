// Opens the file as a set of parts (used by sheets and slides) and writes back only the parts that changed.
(function () {
  const DE = window.DE, { NS } = DE;

  // Shows a friendly reason when a file cannot be opened.
  DE.openZip = async (buffer) => {
    const head = new Uint8Array(buffer.slice(0, 8));
    if (head[0] === 0xd0 && head[1] === 0xcf)
      throw new Error('This is either an old file type (.doc, .xls or .ppt) or a password-protected file. Neither can be opened yet. Save it in the newer type (.docx, .xlsx or .pptx) without a password and try again.');
    let zip;
    try { zip = DE.Zip.read(buffer); } catch (e) { throw new Error(e.message === 'encrypted' ? 'This file is password-protected and cannot be opened.' : 'This file is damaged or is not a type this app can open.'); }
    await zip.relax();
    return zip;
  };

  class Pkg {
    static async open(buffer) {
      const p = new Pkg();
      p.zip = await DE.openZip(buffer);
      p.docs = new Map(); p.texts = new Map(); p.relMaps = new Map(); p.touched = new Set(); p.gone = new Set(); p.trash = new Map(); p.urls = new Map(); p.heads = new Map();
      for (const name of p.zip.entries.keys()) if (/\.(xml|rels|vml)$/i.test(name)) p.texts.set(name, await p.zip.text(name));
      const root = p.rels('');
      const main = [...root.values()].find((r) => r.type === 'officeDocument');
      if (!main || !p.has(main.target)) throw new Error('This file is damaged or is not a type this app can open.');
      p.main = p.zip.find(main.target);
      return p;
    }
    has(path) { return !!path && !this.gone.has(path) && (this.docs.has(path) || this.zip.has(path)); }
    // The parsed XML of a part. Parsed once, when first needed.
    xml(path) {
      const key = this.docs.has(path) ? path : this.zip.find(path) || path;
      if (this.docs.has(key)) return this.docs.get(key);
      const t = this.texts.get(key);
      if (t == null) return null;
      const d = DE.parseXml(t);
      this.docs.set(key, d); this.texts.delete(key);
      return d;
    }
    text(path) { const key = this.zip.find(path) || path; return this.texts.has(key) ? this.texts.get(key) : null; }
    touch(path) { this.touched.add(path); }
    set(path, xml) { this.docs.set(path, typeof xml === 'string' ? DE.parseXml(xml) : xml); this.texts.delete(path); this.gone.delete(path); this.touched.add(path); return this.docs.get(path); }
    putBytes(path, bytes) { this.zip.set(path, bytes); this.gone.delete(path); }
    async bytes(path) { return this.has(path) ? this.zip.bytes(path) : null; }

    relFile(path) { const i = path.lastIndexOf('/'); return path.slice(0, i + 1) + '_rels/' + path.slice(i + 1) + '.rels'; }
    rels(path) {
      if (this.relMaps.has(path)) return this.relMaps.get(path);
      const map = new Map(), x = this.xml(this.relFile(path)), dir = path.slice(0, path.lastIndexOf('/') + 1);
      if (x) for (const r of x.getElementsByTagNameNS(NS.PR, 'Relationship')) {
        const external = r.getAttribute('TargetMode') === 'External';
        let target = r.getAttribute('Target') || '';
        if (!external) { try { target = decodeURIComponent(new URL(target, 'http://x/' + dir).pathname.slice(1)); } catch (e) { /* kept as is */ } target = this.zip.find(target) || target; }
        map.set(r.getAttribute('Id'), { type: (r.getAttribute('Type') || '').split('/').pop(), full: r.getAttribute('Type'), target, external });
      }
      this.relMaps.set(path, map);
      return map;
    }
    relOf(path, type) { for (const r of this.rels(path).values()) if (r.type === type && !r.external && this.has(r.target)) return r.target; return null; }
    addRel(path, type, target, external) {
      const map = this.rels(path);
      let n = 1;
      while (map.has('rId' + n)) n++;
      const id = 'rId' + n, file = this.relFile(path);
      const x = this.xml(file) || this.set(file, `<Relationships xmlns="${NS.PR}"/>`);
      const e = x.createElementNS(NS.PR, 'Relationship'), full = /^http/.test(type) ? type : `${NS.R}/${type}`;
      e.setAttribute('Id', id); e.setAttribute('Type', full); e.setAttribute('Target', external ? target : '/' + target);
      if (external) e.setAttribute('TargetMode', 'External');
      x.documentElement.append(e);
      map.set(id, { type: full.split('/').pop(), full, target, external: !!external });
      this.touch(file);
      return id;
    }
    dropRel(path, id) {
      const file = this.relFile(path), x = this.xml(file);
      if (x) for (const r of [...x.getElementsByTagNameNS(NS.PR, 'Relationship')]) if (r.getAttribute('Id') === id) r.remove();
      this.rels(path).delete(id); this.touch(file);
    }
    typeOf(path) {
      const x = this.xml('[Content_Types].xml');
      for (const e of x.getElementsByTagNameNS(NS.CT, 'Override')) if (e.getAttribute('PartName').toLowerCase() === '/' + path.toLowerCase()) return e.getAttribute('ContentType');
      return null;
    }
    addType(path, type) {
      const x = this.xml('[Content_Types].xml'), ext = !path.includes('/');
      const tag = ext ? 'Default' : 'Override', attr = ext ? 'Extension' : 'PartName', key = ext ? path : '/' + path;
      for (const e of x.getElementsByTagNameNS(NS.CT, tag)) if (e.getAttribute(attr).toLowerCase() === key.toLowerCase()) { if (!ext && e.getAttribute('ContentType') !== type) { e.setAttribute('ContentType', type); this.touch('[Content_Types].xml'); } return; }
      const e = x.createElementNS(NS.CT, tag);
      e.setAttribute(attr, key); e.setAttribute('ContentType', type);
      if (ext) x.documentElement.prepend(e); else x.documentElement.append(e);
      this.touch('[Content_Types].xml');
    }
    // Removed parts are kept aside so that an undo can bring them back.
    revive() { for (const [p, x] of this.trash) if (!this.gone.has(p)) { if (!this.docs.has(p) && !this.texts.has(p)) { if (typeof x === 'string') this.texts.set(p, x); else this.docs.set(p, x); } } }
    remove(path) {
      for (const p of [path, this.relFile(path)]) { const x = this.docs.get(p) || this.texts.get(p); if (x) this.trash.set(p, x); }
      this.gone.add(path); this.docs.delete(path); this.texts.delete(path); this.gone.add(this.relFile(path));
      const x = this.xml('[Content_Types].xml');
      for (const e of [...x.getElementsByTagNameNS(NS.CT, 'Override')]) if (e.getAttribute('PartName').toLowerCase() === '/' + path.toLowerCase()) { e.remove(); this.touch('[Content_Types].xml'); }
    }
    free(stem, ext) { let n = 1; while (this.zip.has(stem + n + ext) || this.docs.has(stem + n + ext)) n++; return stem + n + ext; }

    // ---- pictures ----
    async loadMedia() {
      for (const name of this.zip.entries.keys()) {
        const mime = DE.mimeOf(name);
        if (!mime || !/(^|\/)media\//i.test(name)) continue;
        try { const b = await this.zip.bytes(name); this.heads.set(name, b.slice(0, 65536)); this.urls.set(name, URL.createObjectURL(new Blob([b], { type: mime }))); } catch (e) { /* shown as a placeholder */ }
      }
    }
    // Width and height of a picture, read from its first bytes.
    size(path) {
      const b = this.heads.get(path); if (!b) return [96, 96]; const v = new DataView(b.buffer, b.byteOffset, b.length);
      if (b[0] === 0x89 && b.length > 24) return [v.getUint32(16) || 1, v.getUint32(20) || 1]; if (b[0] === 0x47) return [v.getUint16(6, true) || 1, v.getUint16(8, true) || 1];
      if (b[0] === 0xff) for (let i = 2; i + 9 < b.length;) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [v.getUint16(i + 7) || 1, v.getUint16(i + 5) || 1]; i += m === 0xff || (m >= 0xd0 && m <= 0xd9) ? 2 : 2 + v.getUint16(i + 2); }
      return [96, 96];
    }
    url(path) { return this.urls.get(path) || null; }
    addMedia(dir, bytes, ext, mime) {
      const path = this.free(dir + '/media/image', '.' + ext);
      this.putBytes(path, bytes); this.addType(ext, mime); this.heads.set(path, bytes.slice(0, 65536));
      this.urls.set(path, URL.createObjectURL(new Blob([bytes], { type: mime })));
      return path;
    }
    close() { this.urls.forEach((u) => URL.revokeObjectURL(u)); }

    async save(extra) {
      const zip = this.zip.copy();
      for (const p of this.touched) if (this.docs.has(p) && !this.gone.has(p)) zip.set(p, DE.toXml(this.docs.get(p)));
      if (extra) for (const [k, v] of extra) zip.set(k, v);
      for (const g of this.gone) if (zip.has(g)) zip.remove(g);
      return zip.write();
    }
  }
  DE.Pkg = Pkg;
  DE.mimeOf = (name) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' }[name.split('.').pop().toLowerCase()] || null);

  // Turns any picture the browser can read into a type Office files accept.
  DE.readPicture = async (file) => {
    let bytes = new Uint8Array(await file.arrayBuffer()), type = file.type;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('This picture could not be read.')); img.src = url; });
      const w = img.naturalWidth || 400, h = img.naturalHeight || 300;
      if (!['image/png', 'image/jpeg', 'image/gif'].includes(type)) {
        const k = type === 'image/svg+xml' ? Math.max(1, 2000 / w) : 1, c = document.createElement('canvas');
        c.width = w * k; c.height = h * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        bytes = new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/png'))).arrayBuffer()); type = 'image/png';
      }
      return { bytes, type, w, h, ext: { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif' }[type] };
    } finally { URL.revokeObjectURL(url); }
  };
})();
