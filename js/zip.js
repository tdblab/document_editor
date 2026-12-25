// A small ZIP reader and writer. A .docx file is a ZIP archive.
// Entries that are not changed are written back byte for byte.
(function () {
  const DE = (window.DE = window.DE || {});
  const MAX = 1 << 30; // refuse anything that unpacks to more than 1 GB

  const TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    TABLE[n] = c >>> 0;
  }
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  async function pump(bytes, stream, limit) {
    const writer = stream.writable.getWriter();
    writer.write(bytes).catch(() => {});
    writer.close().catch(() => {});
    const reader = stream.readable.getReader();
    const parts = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (limit && total > limit) {
        reader.cancel();
        throw new Error('The file is too large to open.');
      }
      parts.push(value);
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  class Zip {
    constructor() { this.entries = new Map(); }

    static read(buffer) {
      const bytes = new Uint8Array(buffer);
      const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let end = -1;
      for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 65558; i--)
        if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
      if (end < 0) throw new Error('not-zip');
      const zip = new Zip();
      const count = v.getUint16(end + 10, true);
      let at = v.getUint32(end + 16, true);
      for (let i = 0; i < count; i++) {
        if (v.getUint32(at, true) !== 0x02014b50) throw new Error('not-zip');
        const flags = v.getUint16(at + 8, true);
        const nameLen = v.getUint16(at + 28, true);
        const local = v.getUint32(at + 42, true);
        const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen)).replace(/\\/g, '/');
        const csize = v.getUint32(at + 20, true);
        const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
        if (!name.endsWith('/')) {
          if (flags & 1) throw new Error('encrypted');
          zip.entries.set(name, {
            method: v.getUint16(at + 10, true),
            time: v.getUint32(at + 12, true),
            crc: v.getUint32(at + 16, true),
            usize: v.getUint32(at + 24, true),
            raw: bytes.subarray(start, start + csize),
          });
        }
        at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
      }
      return zip;
    }

    // Part names are case-insensitive in the Office file standard.
    find(name) {
      if (this.entries.has(name)) return name;
      const low = name.toLowerCase();
      for (const k of this.entries.keys()) if (k.toLowerCase() === low) return k;
      return null;
    }
    has(name) { return !!this.find(name); }

    async bytes(name) {
      const e = this.entries.get(this.find(name));
      if (!e) return null;
      if (e.data) return e.data;
      if (e.method === 0) return e.raw;
      if (e.method !== 8) throw new Error('This file uses a compression type that is not supported.');
      return pump(e.raw, new DecompressionStream('deflate-raw'), MAX);
    }
    async text(name) {
      const b = await this.bytes(name);
      if (!b) return null;
      if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
      if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
      return new TextDecoder().decode(b);
    }
    // The rare "Strict" variant of the file format uses other names for the same things. Those are translated to the usual ones.
    async relax() {
      const root = await this.text('_rels/.rels');
      if (!root || !/purl\.oclc\.org\/ooxml/.test(root)) return;
      const names = { extendedProperties: 'extended-properties', customProperties: 'custom-properties' };
      for (const name of [...this.entries.keys()]) if (/\.(xml|rels)$/i.test(name)) {
        const t = await this.text(name);
        this.set(name, t.replace(/^\uFEFF/, '').replace(/<\?xml[^>]*\?>/, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
          .replace(/http:\/\/purl\.oclc\.org\/ooxml\/(\w+)\/(\w+)/g, (_, x, y) => `http://schemas.openxmlformats.org/${x}/2006/${names[y] || y}`).replace(/ (\w+:)?conformance="strict"/, ''));
      }
      this.strict = true;
    }
    set(name, data) {
      const key = this.find(name) || name;
      if (typeof data === 'string') data = new TextEncoder().encode(data);
      this.entries.set(key, { data });
    }
    remove(name) { this.entries.delete(this.find(name)); }
    copy() { const z = new Zip(); z.entries = new Map(this.entries); return z; }

    async write() {
      const chunks = [], central = [];
      let offset = 0;
      const now = new Date();
      const stamp = (((now.getFullYear() - 1980) << 25) | ((now.getMonth() + 1) << 21) | (now.getDate() << 16) |
        (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) >>> 0;
      for (const [name, e] of this.entries) {
        let { method, crc, usize, raw, time } = e;
        if (e.data) {
          usize = e.data.length; crc = crc32(e.data); time = stamp;
          raw = await pump(e.data, new CompressionStream('deflate-raw'));
          method = 8;
          if (raw.length >= usize) { raw = e.data; method = 0; }
        }
        const n = new TextEncoder().encode(name);
        const head = new DataView(new ArrayBuffer(30));
        head.setUint32(0, 0x04034b50, true);
        head.setUint16(4, 20, true);
        head.setUint16(6, 0x800, true);
        head.setUint16(8, method, true);
        head.setUint32(10, time, true);
        head.setUint32(14, crc, true);
        head.setUint32(18, raw.length, true);
        head.setUint32(22, usize, true);
        head.setUint16(26, n.length, true);
        const cd = new DataView(new ArrayBuffer(46));
        cd.setUint32(0, 0x02014b50, true);
        cd.setUint16(4, 20, true);
        for (let i = 4; i < 30; i++) cd.setUint8(i + 2, head.getUint8(i));
        cd.setUint32(42, offset, true);
        chunks.push(new Uint8Array(head.buffer), n, raw);
        central.push(new Uint8Array(cd.buffer), n);
        offset += 30 + n.length + raw.length;
      }
      const size = central.reduce((s, c) => s + c.length, 0);
      const end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true);
      end.setUint16(8, this.entries.size, true);
      end.setUint16(10, this.entries.size, true);
      end.setUint32(12, size, true);
      end.setUint32(16, offset, true);
      return new Blob([...chunks, ...central, new Uint8Array(end.buffer)],
        { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    }
  }
  DE.Zip = Zip;
})();
