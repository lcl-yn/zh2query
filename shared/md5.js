/**
 * UTF-8 string → lowercase hex MD5 (RFC 1321).
 * Node tests use crypto; Chrome SW uses the pure implementation below.
 */
function md5Hex(str) {
  const s = String(str);
  if (typeof require === 'function') {
    try {
      const crypto = require('crypto');
      if (crypto && typeof crypto.createHash === 'function') {
        return crypto.createHash('md5').update(s, 'utf8').digest('hex');
      }
    } catch (_err) {
      /* fall through to pure impl (e.g. browserified require) */
    }
  }
  return bytesToHex(md5Blocks(utf8Bytes(s)));
}

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(str));
  }
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) {
      out.push(c);
    } else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff) {
      const c2 = str.charCodeAt(++i);
      const u = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
      out.push(
        0xf0 | (u >> 18),
        0x80 | ((u >> 12) & 0x3f),
        0x80 | ((u >> 6) & 0x3f),
        0x80 | (u & 0x3f)
      );
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return out;
}

function md5Blocks(bytes) {
  const originalLen = bytes.length;
  const withPad = bytes.slice();
  withPad.push(0x80);
  while (withPad.length % 64 !== 56) withPad.push(0);
  const bitLenLo = (originalLen * 8) >>> 0;
  const bitLenHi = Math.floor(originalLen / 0x20000000); // >> 29 without sign issues
  withPad.push(
    bitLenLo & 0xff,
    (bitLenLo >>> 8) & 0xff,
    (bitLenLo >>> 16) & 0xff,
    (bitLenLo >>> 24) & 0xff,
    bitLenHi & 0xff,
    (bitLenHi >>> 8) & 0xff,
    (bitLenHi >>> 16) & 0xff,
    (bitLenHi >>> 24) & 0xff
  );

  let a = 0x67452301;
  let b = 0xefcdab89;
  let c = 0x98badcfe;
  let d = 0x10325476;

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5,
    9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11,
    16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10,
    15, 21,
  ];
  const K = new Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = (Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0) >>> 0;
  }

  function add(x, y) {
    return (x + y) >>> 0;
  }
  function rotl(x, n) {
    return ((x << n) | (x >>> (32 - n))) >>> 0;
  }

  for (let offset = 0; offset < withPad.length; offset += 64) {
    const M = new Array(16);
    for (let j = 0; j < 16; j++) {
      const k = offset + j * 4;
      M[j] =
        (withPad[k] |
          (withPad[k + 1] << 8) |
          (withPad[k + 2] << 16) |
          (withPad[k + 3] << 24)) >>>
        0;
    }

    let A = a;
    let B = b;
    let C = c;
    let D = d;

    for (let i = 0; i < 64; i++) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = add(add(add(F >>> 0, A), K[i]), M[g]);
      A = D;
      D = C;
      C = B;
      B = add(B, rotl(F, S[i]));
    }

    a = add(a, A);
    b = add(b, B);
    c = add(c, C);
    d = add(d, D);
  }

  return [
    a & 0xff,
    (a >>> 8) & 0xff,
    (a >>> 16) & 0xff,
    (a >>> 24) & 0xff,
    b & 0xff,
    (b >>> 8) & 0xff,
    (b >>> 16) & 0xff,
    (b >>> 24) & 0xff,
    c & 0xff,
    (c >>> 8) & 0xff,
    (c >>> 16) & 0xff,
    (c >>> 24) & 0xff,
    d & 0xff,
    (d >>> 8) & 0xff,
    (d >>> 16) & 0xff,
    (d >>> 24) & 0xff,
  ];
}

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += (bytes[i] + 0x100).toString(16).slice(1);
  }
  return out;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { md5Hex };
}
