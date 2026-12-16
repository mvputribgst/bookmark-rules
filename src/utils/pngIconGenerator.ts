import { crc32 } from './zipBuilder';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

/**
 * Pure TypeScript zlib wrapper using uncompressed DEFLATE stored blocks (RFC 1950 / RFC 1951).
 * Works identically in browsers and Node.js with zero external dependencies.
 */
function zlibStore(raw: Uint8Array): Uint8Array {
  const MAX_BLOCK = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / MAX_BLOCK));
  const totalSize = 2 + raw.length + blockCount * 5 + 4;
  const out = new Uint8Array(totalSize);
  let pos = 0;

  // zlib header: CMF=0x78 (deflate, 32K window), FLG=0x01 (no dict, FCHECK valid: 0x7801 % 31 === 0)
  out[pos++] = 0x78;
  out[pos++] = 0x01;

  for (let offset = 0; offset < raw.length || (raw.length === 0 && offset === 0); offset += MAX_BLOCK) {
    const end = Math.min(offset + MAX_BLOCK, raw.length);
    const len = end - offset;
    const isFinal = end >= raw.length ? 1 : 0;
    const nlen = (~len) & 0xffff;

    out[pos++] = isFinal; // BFINAL + BTYPE=00 (stored)
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;

    if (len > 0) {
      out.set(raw.subarray(offset, end), pos);
      pos += len;
    }
    if (raw.length === 0) break;
  }

  const checksum = adler32(raw);
  out[pos++] = (checksum >>> 24) & 0xff;
  out[pos++] = (checksum >>> 16) & 0xff;
  out[pos++] = (checksum >>> 8) & 0xff;
  out[pos++] = checksum & 0xff;

  return out;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

export function encodeRgbaToPng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  if (rgba.length !== width * height * 4) {
    throw new Error('Ukuran buffer RGBA tidak sesuai dengan dimensi gambar.');
  }

  // Filter type 0 (None) per scanline
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }

  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 6; // color type: RGBA
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace

  const ihdr = makePngChunk('IHDR', ihdrData);
  const idat = makePngChunk('IDAT', zlibStore(raw));
  const iend = makePngChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(PNG_SIGNATURE.length + ihdr.length + idat.length + iend.length);
  let cursor = 0;
  png.set(PNG_SIGNATURE, cursor);
  cursor += PNG_SIGNATURE.length;
  png.set(ihdr, cursor);
  cursor += ihdr.length;
  png.set(idat, cursor);
  cursor += idat.length;
  png.set(iend, cursor);

  return png;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function sdfRoundedRect(px: number, py: number, cx: number, cy: number, hw: number, hh: number, r: number): number {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  const outDist = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inDist = Math.min(Math.max(dx, dy), 0);
  return outDist + inDist - r;
}

function blendPixel(
  dst: [number, number, number, number],
  srcR: number,
  srcG: number,
  srcB: number,
  srcA: number,
): [number, number, number, number] {
  const a = clamp01(srcA);
  if (a <= 0) return dst;
  const inv = 1 - a;
  const outA = a + dst[3] * inv;
  if (outA <= 0) return [0, 0, 0, 0];
  return [
    (srcR * a + dst[0] * dst[3] * inv) / outA,
    (srcG * a + dst[1] * dst[3] * inv) / outA,
    (srcB * a + dst[2] * dst[3] * inv) / outA,
    outA,
  ];
}

function sampleBookmarkIconPixel(u: number, v: number): [number, number, number, number] {
  let color: [number, number, number, number] = [0, 0, 0, 0];

  // 1. Rounded square base badge (#1D4ED8 -> #0F172A deep cobalt gradient)
  const badgeSdf = sdfRoundedRect(u, v, 0.5, 0.5, 0.45, 0.45, 0.21);
  if (badgeSdf < 0.02) {
    const coverage = clamp01(0.5 - badgeSdf * 45);
    const t = clamp01(v * 0.85 + u * 0.15);
    const bgR = 37 + (23 - 37) * t; // #2563EB -> #172554
    const bgG = 99 + (37 - 99) * t;
    const bgB = 235 + (84 - 235) * t;
    color = blendPixel(color, bgR, bgG, bgB, coverage);

    // Subtle crisp inner highlight border at top edge
    const borderDist = Math.abs(badgeSdf + 0.028);
    if (borderDist < 0.015 && badgeSdf < 0) {
      const borderA = clamp01(1 - borderDist / 0.015) * 0.22;
      color = blendPixel(color, 191, 219, 254, borderA);
    }
  }

  // 2. Crisp white Bookmark ribbon silhouette with V-notch at bottom
  const bmSdf = sdfRoundedRect(u, v, 0.5, 0.49, 0.22, 0.29, 0.06);
  const notchLine = 0.78 - Math.abs(u - 0.5) * 0.72;
  const inNotch = v > notchLine - 0.01 && Math.abs(u - 0.5) < 0.22;
  if (bmSdf < 0.02 && !inNotch) {
    const edgeAlpha = clamp01(0.5 - bmSdf * 55);
    const notchFade = clamp01((notchLine - v) * 55);
    const alpha = Math.min(edgeAlpha, notchFade);
    color = blendPixel(color, 255, 255, 255, alpha);
  }

  // 3. Rule routing bars inside the bookmark (two crisp cobalt horizontal rule indicators)
  const bar1Sdf = sdfRoundedRect(u, v, 0.47, 0.37, 0.11, 0.026, 0.013);
  if (bar1Sdf < 0.015) {
    color = blendPixel(color, 37, 99, 235, clamp01(0.5 - bar1Sdf * 65));
  }
  const bar2Sdf = sdfRoundedRect(u, v, 0.44, 0.47, 0.08, 0.026, 0.013);
  if (bar2Sdf < 0.015) {
    color = blendPixel(color, 37, 99, 235, clamp01(0.5 - bar2Sdf * 65));
  }

  // 4. Emerald auto-sort dot accent at bottom-right of the rule line
  const dotDist = Math.hypot(u - 0.59, v - 0.47) - 0.04;
  if (dotDist < 0.015) {
    color = blendPixel(color, 16, 185, 129, clamp01(0.5 - dotDist * 65));
  }

  return color;
}

/**
 * Generates an anti-aliased RGBA PNG icon for Bookmark Rules at the requested square pixel size.
 */
export function generateBookmarkRulesIconPng(size: number): Uint8Array {
  const rgba = new Uint8Array(size * size * 4);
  const samples = size <= 32 ? 4 : 2; // 4x4 supersampling for crisp 16px/32px toolbar icons

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;
          const [r, g, b, a] = sampleBookmarkIconPixel(u, v);
          accR += r * a;
          accG += g * a;
          accB += b * a;
          accA += a;
        }
      }

      const count = samples * samples;
      const outA = accA / count;
      const idx = (y * size + x) * 4;
      if (outA > 0.001) {
        rgba[idx] = Math.round(accR / accA);
        rgba[idx + 1] = Math.round(accG / accA);
        rgba[idx + 2] = Math.round(accB / accA);
        rgba[idx + 3] = Math.round(clamp01(outA) * 255);
      }
    }
  }

  return encodeRgbaToPng(size, size, rgba);
}

export const EXTENSION_ICON_SIZES = [16, 32, 48, 128] as const;

let cachedIconEntries: Array<{ size: number; name: string; bytes: Uint8Array }> | null = null;

export function getExtensionIconEntries(): Array<{ size: number; name: string; bytes: Uint8Array }> {
  if (!cachedIconEntries) {
    cachedIconEntries = EXTENSION_ICON_SIZES.map((size) => ({
      size,
      name: `icons/icon-${size}.png`,
      bytes: generateBookmarkRulesIconPng(size),
    }));
  }
  return cachedIconEntries;
}

export function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  }
  // IHDR chunk starts at byte 8 (4-byte len, 4-byte 'IHDR', 4-byte width, 4-byte height)
  const type = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (type !== 'IHDR') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  };
}
