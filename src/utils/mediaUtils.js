/**
 * Pure audio/video/barcode/GIF/EXIF/rename codecs and binary parsers.
 * Dual-compatible UMD module for browser <script> and Node/Vitest.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MMMediaUtils = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function writeAscii(view, offset, str) {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  }

  /**
   * Encodes planar Float32Array PCM channels (-1..1) into a standard 16-bit PCM RIFF/WAVE Uint8Array.
   */
  function encodeWavFromChannels(channels, sampleRate) {
    const numChannels = Math.max(1, channels.length);
    const numFrames = channels[0].length;
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const dataSize = numFrames * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    writeAscii(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeAscii(view, 8, 'WAVE');
    writeAscii(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeAscii(view, 36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < numFrames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = Math.max(-1, Math.min(1, channels[ch][i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
    return new Uint8Array(buffer);
  }

  // ── GIF89a ENCODER (256-color 6-6-6 + grays palette + LZW variable-bitstream) ──
  const GIF_PALETTE = (() => {
    const pal = new Uint8Array(256 * 3);
    let idx = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          pal[idx * 3] = r * 51;
          pal[idx * 3 + 1] = g * 51;
          pal[idx * 3 + 2] = b * 51;
          idx++;
        }
      }
    }
    // Fill remaining 40 entries (216..255) with smooth grayscale ramp
    for (let i = 0; i < 40; i++) {
      const v = Math.round((i / 39) * 255);
      pal[(216 + i) * 3] = v;
      pal[(216 + i) * 3 + 1] = v;
      pal[(216 + i) * 3 + 2] = v;
    }
    return pal;
  })();

  function rgbToGifPaletteIndex(r, g, b) {
    // Check if near-grayscale for crisp grayscale ramps
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC - minC < 10) {
      return 216 + Math.min(39, Math.round(((r + g + b) / 3 / 255) * 39));
    }
    const ri = Math.round((r / 255) * 5);
    const gi = Math.round((g / 255) * 5);
    const bi = Math.round((b / 255) * 5);
    return ri * 36 + gi * 6 + bi;
  }

  function lzwCompressGif(indexedPixels, minCodeSize = 8) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    const outBytes = [];
    let bitBuf = 0;
    let bitCount = 0;

    function emit(code, codeSize) {
      bitBuf |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        outBytes.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
      }
    }

    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    let table = new Map();

    function resetTable() {
      table = new Map();
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
    }

    emit(clearCode, codeSize);
    if (indexedPixels.length > 0) {
      let prefix = indexedPixels[0];
      for (let i = 1; i < indexedPixels.length; i++) {
        const k = indexedPixels[i];
        const key = (prefix << 12) | k;
        const found = table.get(key);
        if (found !== undefined) {
          prefix = found;
        } else {
          emit(prefix, codeSize);
          if (nextCode < 4096) {
            table.set(key, nextCode++);
            if (nextCode - 1 === (1 << codeSize) && codeSize < 12) {
              codeSize++;
            }
          } else {
            emit(clearCode, codeSize);
            resetTable();
          }
          prefix = k;
        }
      }
      emit(prefix, codeSize);
    }
    emit(eoiCode, codeSize);
    if (bitCount > 0) outBytes.push(bitBuf & 0xff);
    return new Uint8Array(outBytes);
  }

  /**
   * Encodes an array of RGBA Uint8ClampedArray frames into a valid animated GIF89a Uint8Array.
   * @param {Uint8ClampedArray[]} frames
   * @param {number} width
   * @param {number} height
   * @param {number} delayCs - delay per frame in 1/100s (e.g. 10 = 100ms = 10fps)
   * @param {number} loop - 0 = infinite loop
   */
  function encodeGif89a(frames, width, height, delayCs = 10, loop = 0) {
    if (!frames || !frames.length) return new Uint8Array(0);
    const chunks = [];
    const pushBytes = (arr) => chunks.push(arr instanceof Uint8Array ? arr : new Uint8Array(arr));

    // Header: GIF89a
    pushBytes([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
    // Logical Screen Descriptor
    pushBytes([
      width & 0xff, (width >> 8) & 0xff,
      height & 0xff, (height >> 8) & 0xff,
      0xf7, // Global Color Table flag=1, res=7, sort=0, size=7 (256 colors)
      0x00, // background index
      0x00, // pixel aspect ratio
    ]);
    // Global Color Table (256 * 3 = 768 bytes)
    pushBytes(GIF_PALETTE);
    // Netscape 2.0 Looping Application Extension
    pushBytes([
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, loop & 0xff, (loop >> 8) & 0xff, 0x00,
    ]);

    const pixelCount = width * height;
    const indexed = new Uint8Array(pixelCount);

    for (const rgba of frames) {
      // Graphic Control Extension
      pushBytes([
        0x21, 0xf9, 0x04, 0x04,
        delayCs & 0xff, (delayCs >> 8) & 0xff,
        0x00, 0x00,
      ]);
      // Image Descriptor
      pushBytes([
        0x2c,
        0x00, 0x00, 0x00, 0x00,
        width & 0xff, (width >> 8) & 0xff,
        height & 0xff, (height >> 8) & 0xff,
        0x00, // no local color table
      ]);

      for (let i = 0; i < pixelCount; i++) {
        const p = i * 4;
        indexed[i] = rgbToGifPaletteIndex(rgba[p], rgba[p + 1], rgba[p + 2]);
      }
      const compressed = lzwCompressGif(indexed, 8);
      pushBytes([8]); // LZW minimum code size
      for (let pos = 0; pos < compressed.length; pos += 255) {
        const slice = compressed.subarray(pos, Math.min(compressed.length, pos + 255));
        pushBytes([slice.length]);
        pushBytes(slice);
      }
      pushBytes([0x00]); // Block Terminator
    }

    pushBytes([0x3b]); // GIF Trailer
    const total = chunks.reduce((s, c) => s + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }

  // ── CODE 128B BARCODE ENCODER ─────────────────────────────────────────────────
  const CODE128_PATTERNS = [
    '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
    '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
    '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
    '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
    '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
    '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
    '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
    '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
    '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
    '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
    '114131','311141','411131','211412','211214','211232','2331112',
  ];

  function appendWidthPattern(modules, pattern) {
    let isBar = true;
    for (let i = 0; i < pattern.length; i++) {
      const w = Number(pattern[i]);
      for (let j = 0; j < w; j++) modules.push(isBar ? 1 : 0);
      isBar = !isBar;
    }
  }

  function encodeCode128(text) {
    const str = String(text || '');
    if (!str.length) return { valid: false, modules: [], error: 'Input text cannot be empty' };
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code < 32 || code > 126) {
        return { valid: false, modules: [], error: 'Code 128B supports printable ASCII characters (32-126)' };
      }
    }
    const startB = 104;
    let checksum = startB;
    const modules = [];
    appendWidthPattern(modules, CODE128_PATTERNS[startB]);
    for (let i = 0; i < str.length; i++) {
      const val = str.charCodeAt(i) - 32;
      checksum += val * (i + 1);
      appendWidthPattern(modules, CODE128_PATTERNS[val]);
    }
    appendWidthPattern(modules, CODE128_PATTERNS[checksum % 103]);
    appendWidthPattern(modules, CODE128_PATTERNS[106]); // Stop
    return { valid: true, modules, text: str };
  }

  // ── EAN-13 BARCODE ENCODER ────────────────────────────────────────────────────
  const EAN_L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const EAN_G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
  const EAN_R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100'];
  const EAN_PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];

  function computeEan13CheckDigit(digits12) {
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const d = Number(digits12[i]);
      sum += i % 2 === 0 ? d : d * 3;
    }
    return (10 - (sum % 10)) % 10;
  }

  function encodeEan13(input) {
    const clean = String(input || '').replace(/\D/g, '');
    if (clean.length !== 12 && clean.length !== 13) {
      return { valid: false, modules: [], error: 'EAN-13 requires 12 or 13 digits' };
    }
    const check = computeEan13CheckDigit(clean.slice(0, 12));
    const full = clean.slice(0, 12) + String(check);
    const first = Number(full[0]);
    const parity = EAN_PARITY[first];
    const bits = ['1', '0', '1'];
    for (let i = 1; i <= 6; i++) {
      const d = Number(full[i]);
      bits.push(parity[i - 1] === 'L' ? EAN_L[d] : EAN_G[d]);
    }
    bits.push('0', '1', '0', '1', '0');
    for (let i = 7; i <= 12; i++) {
      bits.push(EAN_R[Number(full[i])]);
    }
    bits.push('1', '0', '1');
    const modules = bits.join('').split('').map(Number);
    return { valid: true, modules, text: full };
  }

  // ── JPEG EXIF & PNG METADATA PARSER ───────────────────────────────────────────
  const EXIF_TAG_NAMES = {
    0x010f: 'Make',
    0x0110: 'Model',
    0x0112: 'Orientation',
    0x011a: 'XResolution',
    0x011b: 'YResolution',
    0x0128: 'ResolutionUnit',
    0x0131: 'Software',
    0x0132: 'DateTime',
    0x829a: 'ExposureTime',
    0x829d: 'FNumber',
    0x8827: 'ISO',
    0x9003: 'DateTimeOriginal',
    0x920a: 'FocalLength',
    0xa002: 'PixelXDimension',
    0xa003: 'PixelYDimension',
    0x8769: 'ExifIFDPointer',
    0x8825: 'GPSInfoIFDPointer',
  };

  function readAsciiRange(bytes, start, len) {
    let s = '';
    for (let i = 0; i < len && start + i < bytes.length; i++) {
      const ch = bytes[start + i];
      if (ch === 0) break;
      s += String.fromCharCode(ch);
    }
    return s.trim();
  }

  function dmsToDecimal(vals, ref) {
    if (!vals || vals.length < 3) return null;
    let dec = vals[0] + vals[1] / 60 + vals[2] / 3600;
    if (ref === 'S' || ref === 'W') dec = -dec;
    return Number(dec.toFixed(6));
  }

  function parseTiffIfd(dv, bytes, tiffStart, ifdOffset, littleEndian, isGps = false) {
    const abs = tiffStart + ifdOffset;
    if (abs + 2 > bytes.length) return [];
    const count = dv.getUint16(abs, littleEndian);
    const entries = [];
    const typeSizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

    for (let i = 0; i < count; i++) {
      const eOff = abs + 2 + i * 12;
      if (eOff + 12 > bytes.length) break;
      const tag = dv.getUint16(eOff, littleEndian);
      const type = dv.getUint16(eOff + 2, littleEndian);
      const numValues = dv.getUint32(eOff + 4, littleEndian);
      const unitSize = typeSizes[type] || 1;
      const totalBytes = numValues * unitSize;
      const valueOffset = totalBytes <= 4 ? eOff + 8 : tiffStart + dv.getUint32(eOff + 8, littleEndian);
      if (valueOffset + totalBytes > bytes.length) continue;

      let value = null;
      if (type === 2) {
        value = readAsciiRange(bytes, valueOffset, numValues);
      } else if (type === 3) {
        value = numValues === 1 ? dv.getUint16(valueOffset, littleEndian) : dv.getUint16(valueOffset, littleEndian);
      } else if (type === 4) {
        value = dv.getUint32(valueOffset, littleEndian);
      } else if (type === 5) {
        const arr = [];
        for (let k = 0; k < Math.min(numValues, 4); k++) {
          const n = dv.getUint32(valueOffset + k * 8, littleEndian);
          const d = dv.getUint32(valueOffset + k * 8 + 4, littleEndian) || 1;
          arr.push(n / d);
        }
        value = numValues === 1 ? Number(arr[0].toFixed(4)) : arr;
      }
      entries.push({
        tag,
        name: isGps ? `GPS_0x${tag.toString(16)}` : EXIF_TAG_NAMES[tag] || `Tag_0x${tag.toString(16)}`,
        value,
      });
    }
    return entries;
  }

  function parseExifFromJpeg(jpegBytes) {
    const bytes = jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes);
    const result = { format: 'Unknown', tags: {}, gps: null, jfifDpi: null };
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return result;
    result.format = 'JPEG';
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
      const segLen = dv.getUint16(offset + 2, false);
      if (offset + 2 + segLen > bytes.length) break;

      if (marker === 0xe0 && segLen >= 16 && readAsciiRange(bytes, offset + 4, 5) === 'JFIF') {
        const units = bytes[offset + 11];
        const xd = dv.getUint16(offset + 12, false);
        const yd = dv.getUint16(offset + 14, false);
        result.jfifDpi = { units, x: xd, y: yd };
      }

      if (marker === 0xe1 && segLen > 14 && readAsciiRange(bytes, offset + 4, 4) === 'Exif') {
        const tiffStart = offset + 10;
        const endianMark = String.fromCharCode(bytes[tiffStart], bytes[tiffStart + 1]);
        const le = endianMark === 'II';
        const ifd0Offset = dv.getUint32(tiffStart + 4, le);
        const ifd0 = parseTiffIfd(dv, bytes, tiffStart, ifd0Offset, le, false);

        for (const item of ifd0) {
          if (item.tag === 0x8769 && typeof item.value === 'number') {
            const sub = parseTiffIfd(dv, bytes, tiffStart, item.value, le, false);
            for (const s of sub) result.tags[s.name] = s.value;
          } else if (item.tag === 0x8825 && typeof item.value === 'number') {
            const gpsEntries = parseTiffIfd(dv, bytes, tiffStart, item.value, le, true);
            const map = Object.fromEntries(gpsEntries.map((e) => [e.tag, e.value]));
            const lat = dmsToDecimal(map[0x0002], map[0x0001] || 'N');
            const lon = dmsToDecimal(map[0x0004], map[0x0003] || 'E');
            if (lat !== null && lon !== null) result.gps = { lat, lon };
          } else {
            result.tags[item.name] = item.value;
          }
        }
      }
      offset += 2 + segLen;
    }
    return result;
  }

  function parsePngChunks(pngBytes) {
    const bytes = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes);
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (bytes.length < 24 || sig.some((b, i) => bytes[i] !== b)) return null;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const info = { format: 'PNG', chunks: [], width: 0, height: 0, dpi: null, text: {} };
    let off = 8;
    while (off + 12 <= bytes.length) {
      const len = dv.getUint32(off, false);
      const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
      if (off + 12 + len > bytes.length) break;
      info.chunks.push(type);
      if (type === 'IHDR' && len >= 13) {
        info.width = dv.getUint32(off + 8, false);
        info.height = dv.getUint32(off + 12, false);
        info.bitDepth = bytes[off + 16];
        info.colorType = bytes[off + 17];
      } else if (type === 'pHYs' && len >= 9) {
        const ppuX = dv.getUint32(off + 8, false);
        const ppuY = dv.getUint32(off + 12, false);
        const unit = bytes[off + 16];
        if (unit === 1) {
          info.dpi = { x: Math.round(ppuX * 0.0254), y: Math.round(ppuY * 0.0254) };
        }
      } else if (type === 'tEXt') {
        const raw = readAsciiRange(bytes, off + 8, len);
        const sep = bytes.subarray(off + 8, off + 8 + len).indexOf(0);
        if (sep > 0) {
          const key = readAsciiRange(bytes, off + 8, sep);
          const val = readAsciiRange(bytes, off + 8 + sep + 1, len - sep - 1);
          info.text[key] = val;
        } else if (raw) {
          info.text.note = raw;
        }
      }
      off += 12 + len;
    }
    return info;
  }

  /**
   * Formats a renamed filename using template tokens: {name}, {ext}, {num}, {num:N}, {date},
   * plus find/replace and case transform.
   */
  function formatRenamePattern(filename, index, options = {}) {
    const raw = String(filename || 'file');
    const dotIdx = raw.lastIndexOf('.');
    const hasExt = dotIdx > 0;
    let base = hasExt ? raw.slice(0, dotIdx) : raw;
    const ext = hasExt ? raw.slice(dotIdx + 1) : '';

    if (options.find) {
      base = base.split(options.find).join(options.replace || '');
    }

    const pattern = options.pattern || '{name}';
    const startNum = Number.isFinite(Number(options.startNum)) ? Number(options.startNum) : 1;
    const seq = startNum + index;
    const dateStr = options.dateStr || new Date().toISOString().slice(0, 10);

    let outBase = pattern
      .replace(/\{name\}/g, base)
      .replace(/\{date\}/g, dateStr)
      .replace(/\{num(?::(\d+))?\}/g, (_, pad) => String(seq).padStart(Number(pad || 1), '0'));

    const c = options.caseMode || 'keep';
    if (c === 'lower') outBase = outBase.toLowerCase();
    else if (c === 'upper') outBase = outBase.toUpperCase();
    else if (c === 'kebab') {
      outBase = outBase.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    } else if (c === 'snake') {
      outBase = outBase.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    }

    const cleanExt = ext ? `.${c === 'upper' ? ext.toUpperCase() : ext.toLowerCase()}` : '';
    return outBase.replace(/\{ext\}/g, ext) + (pattern.includes('{ext}') ? '' : cleanExt);
  }

  return {
    encodeWavFromChannels,
    encodeGif89a,
    encodeCode128,
    encodeEan13,
    computeEan13CheckDigit,
    parseExifFromJpeg,
    parsePngChunks,
    formatRenamePattern,
  };
});
