#!/usr/bin/env node
// Generates the extension icons (a stylised 上 on a jade disc) as PNG files
// without external dependencies. Usage: node scripts/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension', 'icons');
const SIZES = [16, 32, 48, 128];
// The disc shades diagonally from BG_LIGHT (top left) to BG_DARK (bottom right).
const BG_LIGHT = [24, 170, 140];
const BG_DARK = [9, 82, 96];
const FG = [240, 255, 250];
const SS = 4; // supersampling factor for anti-aliasing

// Shape test in unit coordinates (0..1). Returns 'fg', 'bg' or null (transparent).
function shape(x, y) {
  if ((x - 0.5) ** 2 + (y - 0.5) ** 2 > 0.49 ** 2) return null;
  // Shrink the glyph towards the centre so the base stroke fits inside the disc.
  x = (x - 0.5) / 0.84 + 0.5;
  y = (y - 0.5) / 0.84 + 0.5;
  const t = 0.11; // stroke thickness
  const inBox = (x0, y0, x1, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  // 丨: vertical stroke, slightly left of centre
  const stem = inBox(0.42, 0.14, 0.42 + t, 0.8);
  // 一: short horizontal stroke to the right at mid-height
  const tick = inBox(0.42 + t, 0.44, 0.74, 0.44 + t);
  // 一: long base stroke
  const base = inBox(0.16, 0.74, 0.84, 0.74 + t);
  return stem || tick || base ? 'fg' : 'bg';
}

function render(size) {
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let fg = 0, bg = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const s = shape((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
          if (s === 'fg') fg++;
          else if (s === 'bg') bg++;
        }
      }
      const n = SS * SS;
      const a = (fg + bg) / n;
      const i = (y * size + x) * 4;
      const k = (x + y + 1) / (2 * size);
      const BG = BG_LIGHT.map((l, c) => l + (BG_DARK[c] - l) * k);
      for (let c = 0; c < 3; c++) px[i + c] = fg + bg ? Math.round((FG[c] * fg + BG[c] * bg) / (fg + bg)) : 0;
      px[i + 3] = Math.round(a * 255);
    }
  }
  return px;
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) {
    c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(OUT, { recursive: true });
for (const size of SIZES) {
  fs.writeFileSync(path.join(OUT, `icon-${size}.png`), png(size, render(size)));
  console.log(`icons/icon-${size}.png`);
}
