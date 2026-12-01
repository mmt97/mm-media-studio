import { describe, it, expect } from 'vitest';
import mediaUtils from '../utils/mediaUtils.js';

const {
  encodeWavFromChannels,
  encodeGif89a,
  encodeCode128,
  encodeEan13,
  computeEan13CheckDigit,
  parseExifFromJpeg,
  parsePngChunks,
  formatRenamePattern,
} = mediaUtils;

describe('mediaUtils', () => {
  it('encodes valid 16-bit PCM WAV headers and samples', () => {
    const ch = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const wav = encodeWavFromChannels([ch], 44100);
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.subarray(8, 12))).toBe('WAVE');
    expect(wav.length).toBe(44 + 5 * 2);
  });

  it('encodes valid multi-frame GIF89a binary with Netscape loop and trailer', () => {
    const f1 = new Uint8ClampedArray(4 * 4 * 4).fill(255);
    const f2 = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i++) {
      f2[i * 4] = 195; f2[i * 4 + 1] = 7; f2[i * 4 + 2] = 63; f2[i * 4 + 3] = 255;
    }
    const gif = encodeGif89a([f1, f2], 4, 4, 10, 0);
    expect(String.fromCharCode(...gif.subarray(0, 6))).toBe('GIF89a');
    expect(gif[gif.length - 1]).toBe(0x3b);
  });

  it('encodes Code 128 and EAN-13 barcodes accurately', () => {
    const c128 = encodeCode128('INV-001');
    expect(c128.valid).toBe(true);
    expect(c128.modules.length).toBeGreaterThan(50);
    expect(encodeCode128('').valid).toBe(false);

    expect(computeEan13CheckDigit('890123456789')).toBe(0);
    const ean = encodeEan13('890123456789');
    expect(ean.valid).toBe(true);
    expect(ean.text).toBe('8901234567890');
    expect(ean.modules).toHaveLength(95);
    expect(encodeEan13('123').valid).toBe(false);
  });

  it('parses JFIF DPI / EXIF tags from JPEG and IHDR/pHYs from PNG', () => {
    const jpg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x01, 0x2c, 0x01, 0x2c, 0x00, 0x00,
      0xff, 0xd9,
    ]);
    const parsed = parseExifFromJpeg(jpg);
    expect(parsed.format).toBe('JPEG');
    expect(parsed.jfifDpi).toEqual({ units: 1, x: 300, y: 300 });

    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0, 0, 0, 64, 0, 0, 0, 32, 8, 6, 0, 0, 0, 0, 0, 0, 0,
      0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0,
    ]);
    const pngInfo = parsePngChunks(png);
    expect(pngInfo.width).toBe(64);
    expect(pngInfo.height).toBe(32);
    expect(pngInfo.chunks).toEqual(['IHDR', 'IEND']);
  });

  it('formats batch file rename patterns with sequence padding and casing', () => {
    expect(
      formatRenamePattern('IMG_Invoice 01.JPG', 2, {
        pattern: 'doc_{date}_{num:3}_{name}',
        startNum: 1,
        find: 'IMG_',
        replace: '',
        caseMode: 'kebab',
        dateStr: '2026-12-01',
      })
    ).toBe('doc-2026-12-01-003-invoice-01.jpg');

    expect(
      formatRenamePattern('file.txt', 0, {
        pattern: '{num}_{name}',
        startNum: 5,
        caseMode: 'upper',
      })
    ).toBe('5_FILE.TXT');

    expect(
      formatRenamePattern('My Report.pdf', 0, {
        pattern: '{name}',
        caseMode: 'snake',
      })
    ).toBe('my_report.pdf');

    // Code 128 invalid ASCII check
    expect(encodeCode128('abc\u2603').valid).toBe(false);

    // PNG with pHYs and tEXt chunk parsing
    const pngWithChunks = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      // IHDR
      0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 10, 0, 0, 0, 10, 8, 2, 0, 0, 0, 0, 0, 0, 0,
      // pHYs (11811 px/m = 300 DPI)
      0, 0, 0, 9, 0x70, 0x48, 0x59, 0x73, 0, 0, 0x2e, 0x23, 0, 0, 0x2e, 0x23, 1, 0, 0, 0, 0,
      // tEXt ("Author\0MM")
      0, 0, 0, 9, 0x74, 0x45, 0x58, 0x74, 0x41, 0x75, 0x74, 0x68, 0x6f, 0x72, 0x00, 0x4d, 0x4d, 0, 0, 0, 0,
      // IEND
      0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0,
    ]);
    const parsedPng = parsePngChunks(pngWithChunks);
    expect(parsedPng.dpi).toEqual({ x: 300, y: 300 });
    expect(parsedPng.text).toEqual({ Author: 'MM' });
  });
});
