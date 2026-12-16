// Little-endian NBT, as Bedrock stores it (level.dat, block palettes, .mcstructure).
// read(bytes, offset) returns { value, name, end } where end is the offset after the tag.
// Compounds become plain objects, lists become arrays, longs become BigInt.

const dec = new TextDecoder();

export function readNbt(bytes, offset = 0) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = offset;
  const u8 = () => bytes[p++];
  const i16 = () => { const v = dv.getInt16(p, true); p += 2; return v; };
  const u16 = () => { const v = dv.getUint16(p, true); p += 2; return v; };
  const i32 = () => { const v = dv.getInt32(p, true); p += 4; return v; };
  const str = () => { const n = u16(); const s = dec.decode(bytes.subarray(p, p + n)); p += n; return s; };
  function payload(type) {
    switch (type) {
      case 1: { const v = dv.getInt8(p); p += 1; return v; }
      case 2: return i16();
      case 3: return i32();
      case 4: { const v = dv.getBigInt64(p, true); p += 8; return v; }
      case 5: { const v = dv.getFloat32(p, true); p += 4; return v; }
      case 6: { const v = dv.getFloat64(p, true); p += 8; return v; }
      case 7: { const n = i32(); const v = bytes.slice(p, p + n); p += n; return v; }
      case 8: return str();
      case 9: {
        const t = u8();
        const n = i32();
        const a = new Array(Math.max(0, n));
        for (let i = 0; i < n; i++) a[i] = payload(t);
        return a;
      }
      case 10: {
        const o = {};
        for (;;) {
          const t = u8();
          if (t === 0) break;
          const name = str();
          o[name] = payload(t);
        }
        return o;
      }
      case 11: { const n = i32(); const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = i32(); return a; }
      case 12: { const n = i32(); const a = new Array(n); for (let i = 0; i < n; i++) { a[i] = dv.getBigInt64(p, true); p += 8; } return a; }
      default:
        throw new Error(`NBT: unknown tag type ${type} at ${p - 1}`);
    }
  }
  const type = u8();
  if (type === 0) return { value: null, name: "", end: p };
  const name = str();
  const value = payload(type);
  return { value, name, end: p };
}

// Read NBT compounds back to back until the bytes run out (block entities, palettes).
export function readAllNbt(bytes) {
  const out = [];
  let p = 0;
  while (p < bytes.length) {
    const r = readNbt(bytes, p);
    if (r.end <= p) break;
    out.push(r.value);
    p = r.end;
  }
  return out;
}

// level.dat has an 8-byte header (version, length) before the NBT
export function readLevelDat(bytes) {
  return readNbt(bytes, 8).value;
}

// --- writer, used by the tests to make files without the game -----------------------

const enc = new TextEncoder();

export function writeNbt(value, name = "") {
  const parts = [];
  const push = (arr) => parts.push(arr instanceof Uint8Array ? arr : new Uint8Array(arr));
  const num = (fn, size, v) => { const b = new Uint8Array(size); fn.call(new DataView(b.buffer), 0, v, true); push(b); };
  const s = (v) => { const b = enc.encode(v); num(DataView.prototype.setUint16, 2, b.length); push(b); };
  function typeOf(v) {
    if (v && v.__t) return v.__t;
    if (typeof v === "string") return 8;
    if (typeof v === "bigint") return 4;
    if (typeof v === "number") return Number.isInteger(v) ? 3 : 6;
    if (v instanceof Uint8Array) return 7;
    if (v instanceof Int32Array) return 11;
    if (Array.isArray(v)) return 9;
    return 10;
  }
  function pay(t, v) {
    if (v && v.__t) v = v.v;
    switch (t) {
      case 1: push([v & 255]); break;
      case 2: num(DataView.prototype.setInt16, 2, v); break;
      case 3: num(DataView.prototype.setInt32, 4, v); break;
      case 4: num(DataView.prototype.setBigInt64, 8, BigInt(v)); break;
      case 5: num(DataView.prototype.setFloat32, 4, v); break;
      case 6: num(DataView.prototype.setFloat64, 8, v); break;
      case 7: num(DataView.prototype.setInt32, 4, v.length); push(v); break;
      case 8: s(v); break;
      case 9: {
        const et = v.length ? typeOf(v[0]) : 1;
        push([et]);
        num(DataView.prototype.setInt32, 4, v.length);
        for (const e of v) pay(et, e);
        break;
      }
      case 10:
        for (const [k, e] of Object.entries(v)) {
          const et = typeOf(e);
          push([et]);
          s(k);
          pay(et, e);
        }
        push([0]);
        break;
      case 11: num(DataView.prototype.setInt32, 4, v.length); for (const e of v) num(DataView.prototype.setInt32, 4, e); break;
    }
  }
  const t = typeOf(value);
  push([t]);
  s(name);
  pay(t, value);
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// typed helpers for the writer
export const nbtByte = (v) => ({ __t: 1, v });
export const nbtShort = (v) => ({ __t: 2, v });
export const nbtInt = (v) => ({ __t: 3, v });
