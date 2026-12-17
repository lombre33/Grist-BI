/*
 * De vraies images pour les essais de la tuile « Texte et image » (17/12/2026) : un PNG d'une seule couleur, écrit octet par octet (en-tête, IDAT
 * compressé par zlib, IEND, sommes de contrôle CRC32). Aucune dépendance, Node seulement ; jamais chargé par `index.html`.
 * Un navigateur DÉCODE ces fichiers (`createImageBitmap`), donc ils doivent être valides : un essai qui poserait des octets qui ressemblent à un PNG
 * sans en être un ne verrait jamais le chemin « image abîmée ».
 */
'use strict';
const zlib = require('zlib');

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Un PNG de `width` x `height` pixels, entièrement de la couleur `[r, g, b]`. */
function solidPng(width, height, [r, g, b]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // profondeur
  header[9] = 2; // truecolor
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) { row[1 + x * 3] = r; row[2 + x * 3] = g; row[3 + x * 3] = b; }
  const raw = Buffer.alloc(row.length * height);
  for (let y = 0; y < height; y++) row.copy(raw, y * row.length);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Le début d'un PNG valide dont la suite est perdue : la signature est bonne, le navigateur ne peut pas le décoder. */
function truncatedPng(width, height, color) {
  const whole = solidPng(width, height, color);
  return whole.subarray(0, Math.floor(whole.length / 2));
}

module.exports = { crc32, solidPng, truncatedPng };
