// Generuje ikony PWA (PNG 192/512) bez zewnętrznych narzędzi: granatowe tło,
// biały celownik geodezyjny i czerwona linia pasa drogowego.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function icon(size) {
  const px = Buffer.alloc(size * size * 4);
  const s = size / 512;
  const set = (x, y, [r, g, b]) => {
    const i = (y * size + x) * 4;
    px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
  };
  const navy = [31, 59, 87], white = [255, 255, 255], red = [224, 0, 0], orange = [255, 140, 0];
  const c = size / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let col = navy;
      const X = x / s, Y = y / s; // współrzędne w skali 512
      // pas drogowy: dwie ukośne linie
      const d1 = Math.abs(X + Y - 600) / Math.SQRT2;
      const d2 = Math.abs(X + Y - 760) / Math.SQRT2;
      if (d1 < 9) col = red;
      if (d2 < 9) col = orange;
      // celownik
      const r = Math.hypot(X - 256, Y - 236);
      if (Math.abs(r - 120) < 14) col = white;
      if ((Math.abs(X - 256) < 9 && Math.abs(Y - 236) < 170 && r > 40) || (Math.abs(Y - 236) < 9 && Math.abs(X - 256) < 170 && r > 40)) col = white;
      if (r < 18) col = white;
      set(x, y, col);
    }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  void c;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

writeFileSync(new URL('../public/icon-192.png', import.meta.url), icon(192));
writeFileSync(new URL('../public/icon-512.png', import.meta.url), icon(512));
writeFileSync(
  new URL('../public/icon.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1f3b57"/>
<line x1="88" y1="512" x2="512" y2="88" stroke="#e00000" stroke-width="18"/><line x1="248" y1="512" x2="512" y2="248" stroke="#ff8c00" stroke-width="18"/>
<circle cx="256" cy="236" r="120" fill="none" stroke="#fff" stroke-width="28"/><circle cx="256" cy="236" r="18" fill="#fff"/>
<path d="M256 66v156M256 250v156M86 236h156M270 236h156" stroke="#fff" stroke-width="18"/></svg>`,
);
// Ikona Windows (.ico) dla skrótu na pulpicie – obrazy PNG 256/48/32 w kontenerze ICO.
{
  const imgs = [256, 48, 32].map((s) => ({ s, png: icon(s) }));
  const head = Buffer.alloc(6 + 16 * imgs.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(imgs.length, 4);
  let off = head.length;
  imgs.forEach(({ s, png }, i) => {
    const o = 6 + 16 * i;
    head[o] = s >= 256 ? 0 : s;
    head[o + 1] = s >= 256 ? 0 : s;
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(png.length, o + 8);
    head.writeUInt32LE(off, o + 12);
    off += png.length;
  });
  writeFileSync(new URL('./teren.ico', import.meta.url), Buffer.concat([head, ...imgs.map((x) => x.png)]));
}
console.log('Ikony zapisane w public/ i scripts/teren.ico');
