const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

// Minimal CRC32 for PNG chunks
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function clamp(v, min = 0, max = 255) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function roundedRectSdf(px, py, hw, hh, r) {
  const qx = Math.abs(px) - hw + r;
  const qy = Math.abs(py) - hh + r;
  const dx = Math.max(qx, 0);
  const dy = Math.max(qy, 0);
  return Math.hypot(dx, dy) + Math.min(Math.max(qx, qy), 0) - r;
}

function generateIcon(size = 256) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const half = size * 0.45;
  const corner = size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5 - cx;
      const py = y + 0.5 - cy;
      const idx = (y * size + x) * 4;

      const dRect = roundedRectSdf(px, py, half, half, corner);
      const maskAlpha = 1 - smoothstep(-1.0, 1.0, dRect);
      if (maskAlpha <= 0) {
        rgba[idx + 3] = 0;
        continue;
      }

      // Base obsidian gradient (#0f172a -> #070b14)
      const gradT = (y / size);
      let r = lerp(18, 9, gradT);
      let g = lerp(26, 13, gradT);
      let b = lerp(46, 22, gradT);

      // Subtle inner border glow
      if (dRect > -4.5 && dRect < 0.5) {
        const borderT = smoothstep(-4.5, -1.5, dRect) * (1 - smoothstep(-1.5, 0.5, dRect));
        r = lerp(r, 38, borderT * 0.7);
        g = lerp(g, 198, borderT * 0.45);
        b = lerp(b, 218, borderT * 0.55);
      }

      const dist = Math.hypot(px, py);
      const angle = Math.atan2(py, px); // -PI..PI

      // Ambient radial glow behind gauge
      const glow = Math.exp(-Math.pow(dist / (size * 0.34), 2)) * 0.32;
      r += 6 * glow;
      g += 182 * glow;
      b += 190 * glow;

      // Gauge arc (270 degrees, open at bottom)
      const arcRadius = size * 0.275;
      const arcThickness = size * 0.048;
      const inGap = angle > Math.PI * 0.32 && angle < Math.PI * 0.68;

      if (!inGap) {
        const ringDist = Math.abs(dist - arcRadius);
        const ringAlpha = 1 - smoothstep(arcThickness - 1.5, arcThickness + 1.0, ringDist);
        if (ringAlpha > 0) {
          // Sweep from cyan (#06b6d4) on left to emerald (#10b981) on right
          const colorT = Math.max(0, Math.min(1, (px / (arcRadius * 1.6)) + 0.5));
          const cr = lerp(6, 16, colorT);
          const cg = lerp(182, 210, colorT);
          const cb = lerp(225, 135, colorT);
          r = lerp(r, cr, ringAlpha);
          g = lerp(g, cg, ringAlpha);
          b = lerp(b, cb, ringAlpha);
        }
      }

      // Rounded end caps on the gauge arc
      for (const capAngle of [Math.PI * 0.32, Math.PI * 0.68]) {
        const capX = Math.cos(capAngle) * arcRadius;
        const capY = Math.sin(capAngle) * arcRadius;
        const capDist = Math.hypot(px - capX, py - capY);
        const capAlpha = 1 - smoothstep(arcThickness - 1.5, arcThickness + 1.0, capDist);
        if (capAlpha > 0) {
          const isRight = capAngle < Math.PI / 2;
          const cr = isRight ? 16 : 6;
          const cg = isRight ? 205 : 182;
          const cb = isRight ? 140 : 225;
          r = lerp(r, cr, capAlpha);
          g = lerp(g, cg, capAlpha);
          b = lerp(b, cb, capAlpha);
        }
      }

      // Power stem at top center
      const stemHalfW = size * 0.036;
      const stemTop = -size * 0.335;
      const stemBottom = -size * 0.095;
      const stemSdf = Math.hypot(
        Math.max(Math.abs(px) - stemHalfW, 0),
        Math.max(stemTop - py, py - stemBottom, 0)
      );
      const stemAlpha = 1 - smoothstep(1.5, 4.0, stemSdf);
      if (stemAlpha > 0) {
        r = lerp(r, 240, stemAlpha);
        g = lerp(g, 253, stemAlpha);
        b = lerp(b, 250, stemAlpha);
      }

      // Center core dot
      const coreAlpha = 1 - smoothstep(size * 0.075, size * 0.095, dist);
      if (coreAlpha > 0) {
        r = lerp(r, 16, coreAlpha);
        g = lerp(g, 215, coreAlpha);
        b = lerp(b, 150, coreAlpha);
      }

      rgba[idx] = clamp(r);
      rgba[idx + 1] = clamp(g);
      rgba[idx + 2] = clamp(b);
      rgba[idx + 3] = clamp(maskAlpha * 255);
    }
  }

  return encodePng(size, size, rgba);
}

function wrapPngInIco(pngBuffer) {
  // ICONDIR (6 bytes) + ICONDIRENTRY (16 bytes) + PNG payload
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = icon
  header.writeUInt16LE(1, 4); // count = 1

  const entry = Buffer.alloc(16);
  entry[0] = 0; // width 256 encoded as 0
  entry[1] = 0; // height 256 encoded as 0
  entry[2] = 0; // palette colors
  entry[3] = 0; // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(pngBuffer.length, 8); // image size
  entry.writeUInt32LE(22, 12); // image offset (6 + 16)

  return Buffer.concat([header, entry, pngBuffer]);
}

const outDir = path.join(__dirname, '..', 'build');
fs.mkdirSync(outDir, { recursive: true });

const png = generateIcon(256);
const ico = wrapPngInIco(png);

fs.writeFileSync(path.join(outDir, 'icon.png'), png);
fs.writeFileSync(path.join(outDir, 'icon.ico'), ico);
console.log(`Generated icon.png (${png.length} bytes) and icon.ico (${ico.length} bytes) in ${outDir}`);
