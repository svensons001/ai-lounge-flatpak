// Generates a placeholder 512x512 PNG icon (no external deps).
// Replace assets/icon.png with the real AI Lounge artwork once licensing/permission is clear.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const S = 512;
const BG = [16, 20, 24];       // #101418
const FG = [122, 162, 247];    // #7aa2f7
const CX = S / 2, CY = S / 2, R = 170;

const raw = Buffer.alloc(S * (S * 3 + 1));
for (let y = 0; y < S; y++) {
  const row = y * (S * 3 + 1);
  raw[row] = 0; // filter: none
  for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - CX, y - CY);
    let c = BG;
    if (d < R) c = FG;
    else if (d < R + 12) c = BG.map((b, i) => Math.round(b + (FG[i] - b) * (1 - (d - R) / 12)));
    const o = row + 1 + x * 3;
    raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
  }
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = c ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const out = path.join(__dirname, '..', 'assets', 'icon.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, png);
console.log('wrote', out, png.length, 'bytes');