// Read-only LevelDB, enough for a Bedrock world's db/ folder: every table (.ldb/.sst)
// and log (.log) is read, and for each key the record with the highest sequence number
// wins (deletions remove the key). Bedrock compresses table blocks with zlib (type 2)
// or raw deflate (type 4).
import { inflateSync, unzlibSync } from "fflate";

function varint(b, p) {
  let v = 0, shift = 0, x;
  do {
    x = b[p++];
    v += (x & 127) * 2 ** shift;
    shift += 7;
  } while (x & 128);
  return [v, p];
}

function u32(b, p) {
  return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0;
}

function seqOf(b, p) {
  // 8 bytes little-endian: (sequence << 8) | type
  const lo = u32(b, p), hi = u32(b, p + 4);
  return { type: lo & 255, seq: hi * 2 ** 24 + (lo >>> 8) };
}

function readBlock(file, offset, size) {
  const type = file[offset + size];
  const raw = file.subarray(offset, offset + size);
  if (type === 0) return raw;
  if (type === 2) return unzlibSync(raw);
  if (type === 4) return inflateSync(raw);
  if (type === 1) return snappy(raw);
  throw new Error("LevelDB: unknown block compression " + type);
}

function* blockEntries(block) {
  const nRestarts = u32(block, block.length - 4);
  const end = block.length - 4 - nRestarts * 4;
  let p = 0;
  let key = new Uint8Array(0);
  while (p < end) {
    let shared, nonShared, vlen;
    [shared, p] = varint(block, p);
    [nonShared, p] = varint(block, p);
    [vlen, p] = varint(block, p);
    const k = new Uint8Array(shared + nonShared);
    k.set(key.subarray(0, shared));
    k.set(block.subarray(p, p + nonShared), shared);
    p += nonShared;
    key = k;
    yield [key, block.subarray(p, p + vlen)];
    p += vlen;
  }
}

function* tableRecords(file) {
  const f = file.length - 48;
  let p = f;
  let mo, ms, io, is;
  [mo, p] = varint(file, p);
  [ms, p] = varint(file, p);
  [io, p] = varint(file, p);
  [is, p] = varint(file, p);
  void mo; void ms;
  const index = readBlock(file, io, is);
  for (const [, handle] of blockEntries(index)) {
    let off, size, q = 0;
    [off, q] = varint(handle, q);
    [size, q] = varint(handle, q);
    const block = readBlock(file, off, size);
    for (const [ikey, value] of blockEntries(block)) {
      if (ikey.length < 8) continue;
      const { type, seq } = seqOf(ikey, ikey.length - 8);
      yield { key: ikey.subarray(0, ikey.length - 8), value, seq, del: type === 0 };
    }
  }
}

function* logRecords(file) {
  // physical records in 32 KiB blocks, glued back into write batches
  const B = 32768;
  let p = 0;
  let parts = [];
  while (p + 7 <= file.length) {
    const left = B - (p % B);
    if (left < 7) { p += left; continue; }
    const len = file[p + 4] | (file[p + 5] << 8);
    const type = file[p + 6];
    if (type === 0 && len === 0) { p += left; continue; } // zero padding
    const data = file.subarray(p + 7, p + 7 + len);
    p += 7 + len;
    if (type === 1) parts = [data];
    else if (type === 2) parts = [data];
    else if (type === 3) { parts.push(data); continue; }
    else if (type === 4) parts.push(data);
    else continue;
    if (type === 2) continue;
    let n = 0;
    for (const d of parts) n += d.length;
    const batch = new Uint8Array(n);
    let o = 0;
    for (const d of parts) { batch.set(d, o); o += d.length; }
    parts = [];
    if (batch.length < 12) continue;
    const seq0 = u32(batch, 0) + u32(batch, 4) * 2 ** 32;
    const count = u32(batch, 8);
    let q = 12;
    for (let i = 0; i < count && q < batch.length; i++) {
      const t = batch[q++];
      let kl, vl;
      [kl, q] = varint(batch, q);
      const key = batch.subarray(q, q + kl);
      q += kl;
      let value = null;
      if (t === 1) {
        [vl, q] = varint(batch, q);
        value = batch.subarray(q, q + vl);
        q += vl;
      }
      yield { key, value, seq: seq0 + i, del: t === 0 };
    }
  }
}

const hex = (k) => {
  let s = "";
  for (let i = 0; i < k.length; i++) s += (k[i] < 16 ? "0" : "") + k[i].toString(16);
  return s;
};

/**
 * files: [{ name, data: Uint8Array }] from the db/ folder.
 * filter(key) can skip keys early (saves memory on big worlds).
 * Returns Map(hexKey -> { key, value }).
 */
export function readLevelDb(files, filter = () => true, onError = () => {}) {
  const best = new Map();
  const take = (r) => {
    if (!filter(r.key)) return;
    const h = hex(r.key);
    const prev = best.get(h);
    if (prev && prev.seq > r.seq) return;
    best.set(h, { key: r.key, value: r.value, seq: r.seq, del: r.del });
  };
  for (const f of files) {
    const lower = f.name.toLowerCase();
    try {
      if (lower.endsWith(".ldb") || lower.endsWith(".sst")) for (const r of tableRecords(f.data)) take(r);
      else if (lower.endsWith(".log")) for (const r of logRecords(f.data)) take(r);
    } catch (e) {
      onError(f.name, e);
    }
  }
  const out = new Map();
  for (const [h, r] of best) if (!r.del) out.set(h, { key: r.key, value: r.value });
  return out;
}

// Snappy (LevelDB type 1). Bedrock does not use it, but other tools that touch the
// world might.
function snappy(src) {
  let p = 0;
  let len;
  [len, p] = varint(src, p);
  const out = new Uint8Array(len);
  let o = 0;
  while (p < src.length) {
    const tag = src[p++];
    const kind = tag & 3;
    if (kind === 0) {
      let n = tag >> 2;
      if (n >= 60) {
        const bytes = n - 59;
        n = 0;
        for (let i = 0; i < bytes; i++) n |= src[p++] << (8 * i);
      }
      n += 1;
      out.set(src.subarray(p, p + n), o);
      p += n; o += n;
    } else {
      let n, off;
      if (kind === 1) { n = ((tag >> 2) & 7) + 4; off = ((tag >> 5) << 8) | src[p++]; }
      else if (kind === 2) { n = (tag >> 2) + 1; off = src[p] | (src[p + 1] << 8); p += 2; }
      else { n = (tag >> 2) + 1; off = u32(src, p); p += 4; }
      for (let i = 0; i < n; i++) { out[o] = out[o - off]; o++; }
    }
  }
  return out;
}

// --- writers, used by the tests ---------------------------------------------------------

function pushVarint(arr, v) {
  while (v >= 128) { arr.push((v % 128) | 128); v = Math.floor(v / 128); }
  arr.push(v);
}

// One log file holding one write batch (no checksums: the reader ignores them).
export function writeLog(entries, seq0 = 1) {
  const batch = [];
  const head = new Uint8Array(12);
  const dv = new DataView(head.buffer);
  dv.setUint32(0, seq0, true);
  dv.setUint32(8, entries.length, true);
  batch.push(...head);
  for (const { key, value } of entries) {
    batch.push(value ? 1 : 0);
    pushVarint(batch, key.length);
    batch.push(...key);
    if (value) { pushVarint(batch, value.length); for (let i = 0; i < value.length; i++) batch.push(value[i]); }
  }
  const out = [];
  let p = 0;
  let first = true;
  while (p < batch.length || first) {
    const left = 32768 - (out.length % 32768);
    if (left < 7) { for (let i = 0; i < left; i++) out.push(0); continue; }
    const n = Math.min(left - 7, batch.length - p);
    const last = p + n >= batch.length;
    const type = first && last ? 1 : first ? 2 : last ? 4 : 3;
    out.push(0, 0, 0, 0, n & 255, n >> 8, type);
    for (let i = 0; i < n; i++) out.push(batch[p + i]);
    p += n;
    first = false;
  }
  return new Uint8Array(out);
}

// A table with sorted keys, blocks of ~4 KiB, raw-deflate compressed (Bedrock style).
export function writeTable(entries, seq = 1, deflate) {
  const sorted = entries.slice().sort((a, b) => cmp(a.key, b.key));
  const file = [];
  const index = [];
  let cur = [];
  let size = 0;
  const flush = () => {
    if (!cur.length) return;
    const raw = buildBlock(cur);
    const data = deflate ? deflate(raw) : raw;
    const off = file.length;
    for (let i = 0; i < data.length; i++) file.push(data[i]);
    file.push(deflate ? 4 : 0, 0, 0, 0, 0);
    const h = [];
    pushVarint(h, off);
    pushVarint(h, data.length);
    index.push({ key: cur[cur.length - 1].ikey, value: new Uint8Array(h) });
    cur = [];
    size = 0;
  };
  for (const e of sorted) {
    const ikey = new Uint8Array(e.key.length + 8);
    ikey.set(e.key);
    const dv = new DataView(ikey.buffer);
    dv.setUint32(e.key.length, ((seq & 0xffffff) << 8 | 1) >>> 0, true);
    dv.setUint32(e.key.length + 4, Math.floor(seq / 2 ** 24), true);
    cur.push({ ikey, value: e.value });
    size += ikey.length + e.value.length;
    if (size > 4096) flush();
  }
  flush();
  const idx = buildBlock(index.map((e) => ({ ikey: e.key, value: e.value })));
  const idxOff = file.length;
  for (const b of idx) file.push(b);
  file.push(0, 0, 0, 0, 0);
  const metaOff = file.length;
  const meta = buildBlock([]);
  for (const b of meta) file.push(b);
  file.push(0, 0, 0, 0, 0);
  const footer = [];
  pushVarint(footer, metaOff);
  pushVarint(footer, meta.length);
  pushVarint(footer, idxOff);
  pushVarint(footer, idx.length);
  while (footer.length < 40) footer.push(0);
  footer.push(0x57, 0xfb, 0x80, 0x8b, 0x24, 0x75, 0x47, 0xdb);
  for (const b of footer) file.push(b);
  return new Uint8Array(file);
}

function buildBlock(list) {
  const out = [];
  const restarts = [];
  let prev = new Uint8Array(0);
  list.forEach((e, i) => {
    let shared = 0;
    if (i % 16 === 0) restarts.push(out.length);
    else while (shared < prev.length && shared < e.ikey.length && prev[shared] === e.ikey[shared]) shared++;
    pushVarint(out, shared);
    pushVarint(out, e.ikey.length - shared);
    pushVarint(out, e.value.length);
    for (let k = shared; k < e.ikey.length; k++) out.push(e.ikey[k]);
    for (let k = 0; k < e.value.length; k++) out.push(e.value[k]);
    prev = e.ikey;
  });
  if (!restarts.length) restarts.push(0);
  for (const r of restarts) out.push(r & 255, (r >> 8) & 255, (r >> 16) & 255, r >>> 24);
  const n = restarts.length;
  out.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24);
  return new Uint8Array(out);
}

function cmp(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}
