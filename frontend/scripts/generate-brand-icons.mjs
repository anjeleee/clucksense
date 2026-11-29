import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '../public');
const brandDir = path.join(publicDir, 'brand');

const CANDIDATE_NAMES = ['logo.png', 'logo.jpg', 'logo.jpeg'];

async function findBrandLogo() {
  for (const name of CANDIDATE_NAMES) {
    const candidate = path.join(brandDir, name);
    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile()) return candidate;
    } catch {
      // Try next candidate
    }
  }
  const entries = await fs.readdir(brandDir);
  const firstImg = entries.find((f) => /\.(png|jpe?g)$/i.test(f));
  if (!firstImg) {
    throw new Error(`No PNG or JPEG logo found in ${brandDir}`);
  }
  return path.join(brandDir, firstImg);
}

function decodeImageBuffer(buffer, ext) {
  if (ext === '.png') {
    const parsed = PNG.sync.read(buffer);
    return { width: parsed.width, height: parsed.height, data: parsed.data };
  }
  const parsed = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
  return { width: parsed.width, height: parsed.height, data: parsed.data };
}

/**
 * Places a non-square image centered onto a square white canvas without stretching,
 * recoloring, redrawing, or adding any visual effect.
 */
function ensureSquareCanvas(src) {
  if (src.width === src.height) {
    return src;
  }
  const side = Math.max(src.width, src.height);
  const out = new Uint8Array(side * side * 4);
  out.fill(255);
  const offsetX = Math.floor((side - src.width) / 2);
  const offsetY = Math.floor((side - src.height) / 2);

  for (let y = 0; y < src.height; y += 1) {
    for (let x = 0; x < src.width; x += 1) {
      const sIdx = (y * src.width + x) * 4;
      const dIdx = ((y + offsetY) * side + (x + offsetX)) * 4;
      out[dIdx] = src.data[sIdx];
      out[dIdx + 1] = src.data[sIdx + 1];
      out[dIdx + 2] = src.data[sIdx + 2];
      out[dIdx + 3] = src.data[sIdx + 3];
    }
  }
  return { width: side, height: side, data: out };
}

/**
 * Inspects outer margin around non-white artwork to verify Android maskable safe-zone (central 80%).
 * Only adds uniform white padding if outer margin is narrower than 10%.
 */
function prepareMaskableSource(squareImg) {
  const { width, height, data } = squareImg;
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      if (a > 16 && (r < 244 || g < 244 || b < 244)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const minMarginRatio = Math.min(
    minX / width,
    (width - 1 - maxX) / width,
    minY / height,
    (height - 1 - maxY) / height
  );

  if (minMarginRatio >= 0.1) {
    return { image: squareImg, minMarginRatio, padded: false };
  }

  const paddedSide = Math.ceil(width / 0.76);
  const out = new Uint8Array(paddedSide * paddedSide * 4);
  out.fill(255);
  const offset = Math.floor((paddedSide - width) / 2);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sIdx = (y * width + x) * 4;
      const dIdx = ((y + offset) * paddedSide + (x + offset)) * 4;
      out[dIdx] = data[sIdx];
      out[dIdx + 1] = data[sIdx + 1];
      out[dIdx + 2] = data[sIdx + 2];
      out[dIdx + 3] = data[sIdx + 3];
    }
  }

  return {
    image: { width: paddedSide, height: paddedSide, data: out },
    minMarginRatio,
    padded: true
  };
}

/**
 * Area-averaging downsampler for crisp icon generation without distortion.
 */
function resizeRgba(src, targetSize) {
  const png = new PNG({ width: targetSize, height: targetSize });
  const scaleX = src.width / targetSize;
  const scaleY = src.height / targetSize;

  for (let ty = 0; ty < targetSize; ty += 1) {
    const sy0 = ty * scaleY;
    const sy1 = (ty + 1) * scaleY;
    const yStart = Math.floor(sy0);
    const yEnd = Math.min(src.height - 1, Math.ceil(sy1) - 1);

    for (let tx = 0; tx < targetSize; tx += 1) {
      const sx0 = tx * scaleX;
      const sx1 = (tx + 1) * scaleX;
      const xStart = Math.floor(sx0);
      const xEnd = Math.min(src.width - 1, Math.ceil(sx1) - 1);

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let aSum = 0;
      let weightSum = 0;

      for (let sy = yStart; sy <= yEnd; sy += 1) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        for (let sx = xStart; sx <= xEnd; sx += 1) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          const w = wx * wy;
          const idx = (sy * src.width + sx) * 4;
          rSum += src.data[idx] * w;
          gSum += src.data[idx + 1] * w;
          bSum += src.data[idx + 2] * w;
          aSum += src.data[idx + 3] * w;
          weightSum += w;
        }
      }

      const outIdx = (ty * targetSize + tx) * 4;
      png.data[outIdx] = Math.round(rSum / weightSum);
      png.data[outIdx + 1] = Math.round(gSum / weightSum);
      png.data[outIdx + 2] = Math.round(bSum / weightSum);
      png.data[outIdx + 3] = Math.round(aSum / weightSum);
    }
  }

  return PNG.sync.write(png);
}

async function run() {
  const logoPath = await findBrandLogo();
  const ext = path.extname(logoPath).toLowerCase();
  const rawBuffer = await fs.readFile(logoPath);
  const decoded = decodeImageBuffer(rawBuffer, ext);

  if (decoded.width < 512 || decoded.height < 512) {
    console.warn(
      `[brand-icons] WARNING: Source logo (${decoded.width}x${decoded.height}) is smaller than 512x512. Provide at least 512x512 for crisp PWA icons.`
    );
  }

  const square = ensureSquareCanvas(decoded);
  const maskableInfo = prepareMaskableSource(square);

  const outputs = [
    { file: 'favicon-32x32.png', size: 32, source: square },
    { file: 'apple-touch-icon.png', size: 180, source: square },
    { file: 'pwa-192x192.png', size: 192, source: square },
    { file: 'pwa-512x512.png', size: 512, source: square },
    { file: 'pwa-maskable-512x512.png', size: 512, source: maskableInfo.image }
  ];

  for (const item of outputs) {
    const outBuffer = resizeRgba(item.source, item.size);
    await fs.writeFile(path.join(publicDir, item.file), outBuffer);
  }

  console.log(
    `[brand-icons] Source: ${path.basename(logoPath)} (${decoded.width}x${decoded.height}, min outer margin ${(
      maskableInfo.minMarginRatio * 100
    ).toFixed(1)}%). Generated ${outputs.map((o) => o.file).join(', ')}.`
  );
}

run().catch((err) => {
  console.error('[brand-icons] Failed to generate icons:', err);
  process.exit(1);
});
