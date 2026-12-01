/**
 * Pure image geometry, perspective homography, DPI binary header injection (JPEG JFIF & PNG pHYs),
 * ICO multi-icon pack builder, and collage grid layout helpers.
 * Dual-compatible UMD module for browser <script> and Node/Vitest.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MMImageCalc = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function calcPerspectiveDimensions(src) {
    const w = Math.max(
      Math.hypot(src[1].x - src[0].x, src[1].y - src[0].y),
      Math.hypot(src[2].x - src[3].x, src[2].y - src[3].y)
    );
    const h = Math.max(
      Math.hypot(src[3].x - src[0].x, src[3].y - src[0].y),
      Math.hypot(src[2].x - src[1].x, src[2].y - src[1].y)
    );
    return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
  }

  /**
   * Solves an 8x8 linear system via Gaussian elimination with partial pivoting
   * to find the 3x3 projective homography mapping dstPts -> srcPts.
   */
  function computeHomographyMatrix(dstPts, srcPts) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const u = dstPts[i].x;
      const v = dstPts[i].y;
      const x = srcPts[i].x;
      const y = srcPts[i].y;
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
      b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
      b.push(y);
    }
    const n = 8;
    for (let col = 0; col < n; col++) {
      let maxRow = col;
      for (let row = col + 1; row < n; row++) {
        if (Math.abs(A[row][col]) > Math.abs(A[maxRow][col])) maxRow = row;
      }
      [A[col], A[maxRow]] = [A[maxRow], A[col]];
      [b[col], b[maxRow]] = [b[maxRow], b[col]];
      const pivot = A[col][col];
      if (Math.abs(pivot) < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
      for (let row = col + 1; row < n; row++) {
        const factor = A[row][col] / pivot;
        for (let k = col; k < n; k++) A[row][k] -= factor * A[col][k];
        b[row] -= factor * b[col];
      }
    }
    const h = new Array(8).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = b[i];
      for (let j = i + 1; j < n; j++) sum -= A[i][j] * h[j];
      h[i] = sum / A[i][i];
    }
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }

  /**
   * Bilinear projective warp from srcPts ([TL, TR, BR, BL]) onto a dstW x dstH RGBA buffer.
   */
  function warpPerspectivePixels(srcData, srcW, srcH, srcPts, dstW, dstH) {
    const dstPts = [
      { x: 0, y: 0 },
      { x: dstW, y: 0 },
      { x: dstW, y: dstH },
      { x: 0, y: dstH },
    ];
    const H = computeHomographyMatrix(dstPts, srcPts);
    const out = new Uint8ClampedArray(dstW * dstH * 4);
    for (let dy = 0; dy < dstH; dy++) {
      for (let dx = 0; dx < dstW; dx++) {
        const denom = H[6] * dx + H[7] * dy + H[8];
        if (Math.abs(denom) < 1e-9) continue;
        const sx = (H[0] * dx + H[1] * dy + H[2]) / denom;
        const sy = (H[3] * dx + H[4] * dy + H[5]) / denom;
        const outIdx = (dy * dstW + dx) * 4;
        if (sx < 0 || sy < 0 || sx >= srcW - 1 || sy >= srcH - 1) {
          const cx = Math.max(0, Math.min(srcW - 1, Math.round(sx)));
          const cy = Math.max(0, Math.min(srcH - 1, Math.round(sy)));
          const si = (cy * srcW + cx) * 4;
          out[outIdx] = srcData[si];
          out[outIdx + 1] = srcData[si + 1];
          out[outIdx + 2] = srcData[si + 2];
          out[outIdx + 3] = srcData[si + 3];
          continue;
        }
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const fx = sx - x0;
        const fy = sy - y0;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        const i00 = (y0 * srcW + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + srcW * 4;
        const i11 = i01 + 4;
        for (let c = 0; c < 4; c++) {
          out[outIdx + c] =
            srcData[i00 + c] * w00 +
            srcData[i10 + c] * w10 +
            srcData[i01 + c] * w01 +
            srcData[i11 + c] * w11;
        }
      }
    }
    return out;
  }

  function calcCropRegion(startX, startY, endX, endY, scale = 1) {
    const safeScale = scale || 1;
    return {
      x: Math.min(startX, endX) / safeScale,
      y: Math.min(startY, endY) / safeScale,
      w: Math.abs(endX - startX) / safeScale,
      h: Math.abs(endY - startY) / safeScale,
    };
  }

  function calcAspectConstrainedEndY(startY, rawEndX, startX, rawEndY, aspectRatio) {
    if (!aspectRatio) return rawEndY;
    const w = Math.abs(rawEndX - startX);
    return startY + (rawEndY >= startY ? w / aspectRatio : -w / aspectRatio);
  }

  function calcAspectRatio(key) {
    const map = {
      free: null,
      '1:1': 1,
      '4:3': 4 / 3,
      '16:9': 16 / 9,
      '3:2': 3 / 2,
      '4:5': 4 / 5,
      'passport-india': 35 / 45,
      'passport-us': 1,
    };
    return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
  }

  function calcFitScale(imgW, imgH, boxW, boxH) {
    return Math.min(boxW / imgW, boxH / imgH);
  }

  function calcCoverScale(imgW, imgH, boxW, boxH) {
    return Math.max(boxW / imgW, boxH / imgH);
  }

  function calcContainLayout(imgW, imgH, boxW, boxH) {
    const scale = calcFitScale(imgW, imgH, boxW, boxH);
    const scaledW = imgW * scale;
    const scaledH = imgH * scale;
    return {
      scale,
      scaledW,
      scaledH,
      offsetX: (boxW - scaledW) / 2,
      offsetY: (boxH - scaledH) / 2,
    };
  }

  function calcCoverLayout(imgW, imgH, boxW, boxH) {
    const scale = calcCoverScale(imgW, imgH, boxW, boxH);
    const scaledW = imgW * scale;
    const scaledH = imgH * scale;
    return {
      scale,
      scaledW,
      scaledH,
      offsetX: (boxW - scaledW) / 2,
      offsetY: (boxH - scaledH) / 2,
    };
  }

  function calcDPIScale(imgW, imgH, targetDPI, baseDPI = 96) {
    const s = targetDPI / baseDPI;
    return { w: Math.max(1, Math.round(imgW * s)), h: Math.max(1, Math.round(imgH * s)) };
  }

  function calcPhysicalSize(pxW, pxH, dpi) {
    const safeDpi = Math.max(1, dpi);
    const inchesW = pxW / safeDpi;
    const inchesH = pxH / safeDpi;
    return {
      inchesW: Number(inchesW.toFixed(2)),
      inchesH: Number(inchesH.toFixed(2)),
      cmW: Number((inchesW * 2.54).toFixed(2)),
      cmH: Number((inchesH * 2.54).toFixed(2)),
    };
  }

  function parseResizePreset(preset) {
    const [w, h] = String(preset || '').split('x').map(Number);
    return { w, h };
  }

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  /**
   * Patches or inserts a JFIF APP0 segment with explicit DPI units (unit=1, Xdensity=Ydensity=dpi).
   */
  function setJpegDpi(jpegBytes, dpi) {
    const bytes = jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes);
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
    const safeDpi = Math.max(1, Math.min(65535, Math.round(dpi)));
    const hi = (safeDpi >> 8) & 0xff;
    const lo = safeDpi & 0xff;

    // Check if APP0 JFIF is right after SOI
    if (
      bytes.length >= 18 &&
      bytes[2] === 0xff &&
      bytes[3] === 0xe0 &&
      bytes[6] === 0x4a &&
      bytes[7] === 0x46 &&
      bytes[8] === 0x49 &&
      bytes[9] === 0x46 &&
      bytes[10] === 0x00
    ) {
      const out = new Uint8Array(bytes);
      out[13] = 1; // units = pixels per inch
      out[14] = hi;
      out[15] = lo;
      out[16] = hi;
      out[17] = lo;
      return out;
    }

    const app0 = new Uint8Array([
      0xff, 0xe0, 0x00, 0x10,
      0x4a, 0x46, 0x49, 0x46, 0x00,
      0x01, 0x01, 0x01,
      hi, lo, hi, lo,
      0x00, 0x00,
    ]);
    const out = new Uint8Array(bytes.length + app0.length);
    out.set(bytes.subarray(0, 2), 0);
    out.set(app0, 2);
    out.set(bytes.subarray(2), 2 + app0.length);
    return out;
  }

  /**
   * Inserts or replaces the PNG `pHYs` chunk with pixels-per-meter matching target DPI.
   */
  function setPngDpi(pngBytes, dpi) {
    const bytes = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes);
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (bytes.length < 33 || sig.some((b, i) => bytes[i] !== b)) return bytes;

    const ppm = Math.max(1, Math.round(dpi / 0.0254));
    const physPayload = new Uint8Array(13); // 4 byte type + 9 byte data
    physPayload.set([0x70, 0x48, 0x59, 0x73], 0); // "pHYs"
    const dv = new DataView(physPayload.buffer);
    dv.setUint32(4, ppm, false);
    dv.setUint32(8, ppm, false);
    physPayload[12] = 1; // meters
    const crc = crc32(physPayload);

    const physChunk = new Uint8Array(4 + 13 + 4);
    const cdv = new DataView(physChunk.buffer);
    cdv.setUint32(0, 9, false);
    physChunk.set(physPayload, 4);
    cdv.setUint32(17, crc, false);

    // Strip any existing pHYs chunk and insert right after IHDR
    const chunks = [bytes.subarray(0, 8)];
    let offset = 8;
    let inserted = false;
    while (offset + 12 <= bytes.length) {
      const len =
        ((bytes[offset] << 24) |
          (bytes[offset + 1] << 16) |
          (bytes[offset + 2] << 8) |
          bytes[offset + 3]) >>>
        0;
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7]
      );
      const totalLen = 12 + len;
      if (offset + totalLen > bytes.length) break;
      if (type !== 'pHYs') {
        chunks.push(bytes.subarray(offset, offset + totalLen));
      }
      if (type === 'IHDR' && !inserted) {
        chunks.push(physChunk);
        inserted = true;
      }
      offset += totalLen;
    }

    const totalSize = chunks.reduce((acc, c) => acc + c.length, 0);
    const out = new Uint8Array(totalSize);
    let pos = 0;
    for (const c of chunks) {
      out.set(c, pos);
      pos += c.length;
    }
    return out;
  }

  /**
   * Builds a multi-icon Windows .ico file wrapping PNG payloads.
   */
  function buildIcoFromPngs(entries) {
    if (!entries || !entries.length) return new Uint8Array(0);
    const headerSize = 6 + entries.length * 16;
    const payloadSize = entries.reduce((sum, e) => sum + e.pngBytes.length, 0);
    const out = new Uint8Array(headerSize + payloadSize);
    const dv = new DataView(out.buffer);
    dv.setUint16(0, 0, true); // reserved
    dv.setUint16(2, 1, true); // type 1 = ICO
    dv.setUint16(4, entries.length, true);

    let dataOffset = headerSize;
    entries.forEach((entry, idx) => {
      const base = 6 + idx * 16;
      out[base] = entry.width >= 256 ? 0 : entry.width;
      out[base + 1] = entry.height >= 256 ? 0 : entry.height;
      out[base + 2] = 0;
      out[base + 3] = 0;
      dv.setUint16(base + 4, 1, true);
      dv.setUint16(base + 6, 32, true);
      dv.setUint32(base + 8, entry.pngBytes.length, true);
      dv.setUint32(base + 12, dataOffset, true);
      out.set(entry.pngBytes, dataOffset);
      dataOffset += entry.pngBytes.length;
    });
    return out;
  }

  /**
   * Computes collage cell coordinates for preset grid layouts.
   */
  function calcCollageGrid(layoutId, count, canvasW, canvasH, gap = 16) {
    const pad = gap;
    const innerW = canvasW - pad * 2;
    const innerH = canvasH - pad * 2;
    const cells = [];

    if (layoutId === 'hero-left' && count >= 3) {
      const heroW = innerW * 0.58 - gap / 2;
      const sideW = innerW - heroW - gap;
      const sideCount = Math.min(count - 1, 3);
      const sideH = (innerH - gap * (sideCount - 1)) / sideCount;
      cells.push({ x: pad, y: pad, w: heroW, h: innerH });
      for (let i = 0; i < sideCount; i++) {
        cells.push({ x: pad + heroW + gap, y: pad + i * (sideH + gap), w: sideW, h: sideH });
      }
      return cells;
    }

    if (layoutId === 'hero-top' && count >= 3) {
      const heroH = innerH * 0.58 - gap / 2;
      const botH = innerH - heroH - gap;
      const botCount = Math.min(count - 1, 3);
      const botW = (innerW - gap * (botCount - 1)) / botCount;
      cells.push({ x: pad, y: pad, w: innerW, h: heroH });
      for (let i = 0; i < botCount; i++) {
        cells.push({ x: pad + i * (botW + gap), y: pad + heroH + gap, w: botW, h: botH });
      }
      return cells;
    }

    const gridSpecs = {
      '2x1': [2, 1],
      '1x2': [1, 2],
      '3x1': [3, 1],
      '1x3': [1, 3],
      '2x2': [2, 2],
      '3x2': [3, 2],
      '2x3': [2, 3],
      '3x3': [3, 3],
    };
    let [cols, rows] = gridSpecs[layoutId] || [0, 0];
    if (!cols) {
      cols = count <= 1 ? 1 : count <= 4 ? 2 : 3;
      rows = Math.ceil(Math.max(1, count) / cols);
    }
    const cellW = (innerW - gap * (cols - 1)) / cols;
    const cellH = (innerH - gap * (rows - 1)) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        cells.push({
          x: pad + c * (cellW + gap),
          y: pad + r * (cellH + gap),
          w: cellW,
          h: cellH,
        });
      }
    }
    return cells;
  }

  return {
    calcPerspectiveDimensions,
    computeHomographyMatrix,
    warpPerspectivePixels,
    calcCropRegion,
    calcAspectConstrainedEndY,
    calcAspectRatio,
    calcFitScale,
    calcCoverScale,
    calcContainLayout,
    calcCoverLayout,
    calcDPIScale,
    calcPhysicalSize,
    parseResizePreset,
    crc32,
    setJpegDpi,
    setPngDpi,
    buildIcoFromPngs,
    calcCollageGrid,
  };
});
