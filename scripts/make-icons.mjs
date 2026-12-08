// Generates public/icon.svg and the PNG icons from one shape list. Dependency-free:
// shapes are rasterised (4x4 supersampling) into RGBA and encoded as PNG with node:zlib.
// Usage: npm run icons
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const BG = '#0b0b0d';
const LIGHT = '#fff6d5';
// Design space is 512x512. Shapes: circle {cx,cy,r}, rect {x,y,w,h,rx}; color + opacity.
const glow = [
  { t: 'circle', cx: 256, cy: 200, r: 150, c: LIGHT, a: 0.1 },
  { t: 'circle', cx: 256, cy: 200, r: 122, c: LIGHT, a: 0.18 },
];
const content = [
  ...glow,
  { t: 'circle', cx: 256, cy: 200, r: 96, c: LIGHT, a: 1 },
  { t: 'rect', x: 126, y: 364, w: 40, h: 40, rx: 20, c: LIGHT, a: 1 },
  { t: 'rect', x: 196, y: 364, w: 120, h: 40, rx: 20, c: LIGHT, a: 1 },
  { t: 'rect', x: 346, y: 364, w: 40, h: 40, rx: 20, c: LIGHT, a: 1 },
];

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

function svgOf(shapes, { bgRx, scale }) {
  const body = shapes
    .map((s) =>
      s.t === 'circle'
        ? `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="${s.c}"${s.a < 1 ? ` fill-opacity="${s.a}"` : ''}/>`
        : `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.rx}" fill="${s.c}"/>`,
    )
    .join('\n    ');
  const g = scale === 1 ? body : `<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">\n    ${body}\n    </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">\n  <rect width="512" height="512" rx="${bgRx}" fill="${BG}"/>\n  ${g}\n</svg>\n`;
}

function inRoundRect(px, py, s) {
  const cx = Math.min(Math.max(px, s.x + s.rx), s.x + s.w - s.rx);
  const cy = Math.min(Math.max(py, s.y + s.rx), s.y + s.h - s.rx);
  return (px - cx) ** 2 + (py - cy) ** 2 <= s.rx ** 2;
}

function raster(size, { bgRx, scale }) {
  const SS = 4;
  const buf = Buffer.alloc(size * size * 4);
  const k = 512 / size;
  const bg = hex(BG);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = (x + (sx + 0.5) / SS) * k;
          const py = (y + (sy + 0.5) / SS) * k;
          if (!inRoundRect(px, py, { x: 0, y: 0, w: 512, h: 512, rx: bgRx })) continue;
          let col = bg;
          // Map back through the content scale.
          const qx = (px - 256) / scale + 256;
          const qy = (py - 256) / scale + 256;
          for (const s of content) {
            const hit = s.t === 'circle' ? (qx - s.cx) ** 2 + (qy - s.cy) ** 2 <= s.r ** 2 : inRoundRect(qx, qy, s);
            if (hit) {
              const f = hex(s.c);
              col = col.map((v, i) => v * (1 - s.a) + f[i] * s.a);
            }
          }
          r += col[0]; g += col[1]; b += col[2]; a += 255;
        }
      }
      const n = SS * SS;
      const o = (y * size + x) * 4;
      const cov = a / 255;
      buf[o] = cov ? Math.round(r / cov) : 0;
      buf[o + 1] = cov ? Math.round(g / cov) : 0;
      buf[o + 2] = cov ? Math.round(b / cov) : 0;
      buf[o + 3] = Math.round((a / n));
    }
  }
  return buf;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const any = { bgRx: 96, scale: 1 };
const maskable = { bgRx: 0, scale: 0.72 }; // full bleed; content inside the 80% safe zone
mkdirSync('public', { recursive: true });
writeFileSync('public/icon.svg', svgOf(content, any));
writeFileSync('public/icon-192.png', png(192, raster(192, any)));
writeFileSync('public/icon-512.png', png(512, raster(512, any)));
writeFileSync('public/icon-maskable-512.png', png(512, raster(512, maskable)));
console.log('icons written');
