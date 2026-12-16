// TGA decoder for the texture formats Bedrock packs use: true colour (24/32 bit) and
// grayscale, uncompressed or run-length encoded.
export function decodeTga(b) {
  const idLen = b[0];
  const cmapType = b[1];
  const type = b[2];
  const cmapLen = b[5] | (b[6] << 8);
  const cmapDepth = b[7];
  const w = b[12] | (b[13] << 8);
  const h = b[14] | (b[15] << 8);
  const depth = b[16];
  const desc = b[17];
  let p = 18 + idLen + (cmapType ? cmapLen * Math.ceil(cmapDepth / 8) : 0);
  const rle = type >= 9;
  const gray = type === 3 || type === 11;
  const bpp = depth >> 3;
  const n = w * h;
  const px = new Uint8Array(n * 4);
  const read = (o) => {
    if (gray) { const v = b[p]; px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = bpp === 2 ? b[p + 1] : 255; }
    else { px[o] = b[p + 2]; px[o + 1] = b[p + 1]; px[o + 2] = b[p]; px[o + 3] = bpp === 4 ? b[p + 3] : 255; }
  };
  let i = 0;
  while (i < n) {
    if (rle) {
      const hdr = b[p++];
      const count = (hdr & 127) + 1;
      if (hdr & 128) {
        read(i * 4);
        p += bpp;
        for (let k = 1; k < count && i + k < n; k++) px.copyWithin((i + k) * 4, i * 4, i * 4 + 4);
        i += count;
      } else {
        for (let k = 0; k < count && i < n; k++, i++) { read(i * 4); p += bpp; }
      }
    } else {
      read(i * 4);
      p += bpp;
      i++;
    }
  }
  // TGA rows go bottom-up unless bit 5 of the descriptor is set
  if (!(desc & 32)) {
    const row = w * 4;
    const tmp = new Uint8Array(row);
    for (let y = 0; y < h >> 1; y++) {
      const a = y * row, c = (h - 1 - y) * row;
      tmp.set(px.subarray(a, a + row));
      px.copyWithin(a, c, c + row);
      px.set(tmp, c);
    }
  }
  return { width: w, height: h, data: px };
}
