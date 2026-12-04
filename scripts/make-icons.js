// Generates the PWA icons as PNGs without any dependency (raw PNG + zlib).
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function makeIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.44;
  const bars = [0.34, 0.56, 0.74, 0.5, 0.28];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const t = (x / size) * 0.6 + (y / size) * 0.4;
      let r = Math.round(7 + t * 10);
      let g = Math.round(34 + t * 70);
      let b = Math.round(38 + t * 66);
      // soft radial glow
      const dx = (x - cx) / size;
      const dy = (y - cy) / size;
      const d = Math.sqrt(dx * dx + dy * dy);
      const glow = Math.max(0, 1 - d * 2.1) * 26;
      g = Math.min(255, g + glow);
      b = Math.min(255, b + glow * 0.9);

      // speech bubble disc
      const dd = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      const inDisc = dd < radius;
      const tail = x > cx - radius * 0.62 && x < cx - radius * 0.05 && y > cy + radius * 0.55 && y < cy + radius * 1.12 &&
        (x - cx + radius * 0.62) / (radius * 0.57) + (y - cy - radius * 0.55) / (radius * 0.57) < 1;
      if (inDisc || tail) {
        r = 240; g = 252; b = 250;
      }
      // equalizer bars inside, clipped by the disc
      if (inDisc) {
        const barW = radius * 0.115;
        const gap = radius * 0.055;
        const totalW = bars.length * barW + (bars.length - 1) * gap;
        const startX = cx - totalW / 2;
        for (let i2 = 0; i2 < bars.length; i2++) {
          const bx = startX + i2 * (barW + gap);
          if (x >= bx && x <= bx + barW) {
            const h = bars[i2] * radius * 1.05;
            if (y >= cy - h / 2 && y <= cy + h / 2) {
              r = 12; g = 122; b = 120;
            }
          }
        }
      }
      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', makeIcon(192));
writeFileSync('public/icons/icon-512.png', makeIcon(512));
console.log('icons written');
