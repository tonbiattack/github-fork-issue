// Generates the extension icons without any image library.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "extension", "icons");
mkdirSync(outDir, { recursive: true });

const TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const name = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function inRoundRect(x, y, radius) {
  const min = radius;
  const max = 1 - radius;
  const cx = Math.min(Math.max(x, min), max);
  const cy = Math.min(Math.max(y, min), max);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

function isFork(x, y) {
  // A three-tine fork: three vertical prongs joined by a base, plus a handle.
  return (
    (x >= 0.3 && x <= 0.37 && y >= 0.2 && y <= 0.46) ||
    (x >= 0.465 && x <= 0.535 && y >= 0.2 && y <= 0.46) ||
    (x >= 0.63 && x <= 0.7 && y >= 0.2 && y <= 0.46) ||
    (x >= 0.3 && x <= 0.7 && y >= 0.4 && y <= 0.48) ||
    (x >= 0.465 && x <= 0.535 && y >= 0.48 && y <= 0.8)
  );
}

function makePng(size) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let py = 0; py < size; py += 1) {
    raw[py * stride] = 0;
    for (let px = 0; px < size; px += 1) {
      const x = (px + 0.5) / size;
      const y = (py + 0.5) / size;
      const offset = py * stride + 1 + px * 4;
      if (!inRoundRect(x, y, 0.22)) {
        raw[offset + 3] = 0;
        continue;
      }
      const white = isFork(x, y);
      raw[offset] = white ? 255 : 31;
      raw[offset + 1] = white ? 255 : 111;
      raw[offset + 2] = white ? 255 : 235;
      raw[offset + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const size of [16, 32, 48, 128]) {
  const file = join(outDir, `icon-${size}.png`);
  writeFileSync(file, makePng(size));
  console.log(file);
}
