import { describe, it, expect } from 'vitest';
import colorUtils from '../utils/colorUtils.js';

const {
  clampByte,
  rgbToHex,
  hexToRgb,
  rgbToHsl,
  quantizeChannel,
  extractDominantColorsFromData,
  getSignatureThreshold,
  toGrayscaleLuminance,
  applyContrast,
  extractSignaturePixels,
  applyChromaKey,
  floodFillRemoveBg,
} = colorUtils;

describe('colorUtils', () => {
  it('clamps and converts RGB <-> Hex and HSL', () => {
    expect(clampByte(-10)).toBe(0);
    expect(clampByte(300)).toBe(255);
    expect(rgbToHex(195, 7, 63)).toBe('#C3073F');
    expect(hexToRgb('#C3073F')).toEqual({ r: 195, g: 7, b: 63 });
    expect(hexToRgb('#fff')).toEqual({ r: 255, g: 255, b: 255 });
    expect(hexToRgb('xyz')).toEqual({ r: 0, g: 0, b: 0 });
    expect(rgbToHsl(255, 0, 0)).toEqual({ h: 0, s: 100, l: 50 });
    expect(rgbToHsl(0, 255, 0)).toEqual({ h: 120, s: 100, l: 50 });
    expect(rgbToHsl(0, 0, 255)).toEqual({ h: 240, s: 100, l: 50 });
    expect(rgbToHsl(128, 128, 128).s).toBe(0);
  });

  it('quantizes channels and extracts dominant colors skipping transparent pixels', () => {
    expect(quantizeChannel(250, 32)).toBe(255);
    expect(quantizeChannel(10, 32)).toBe(0);

    const data = new Uint8ClampedArray([
      255, 0, 0, 255,
      255, 0, 0, 255,
      0, 0, 255, 0, // transparent — ignored
      0, 128, 0, 255,
    ]);
    const pal = extractDominantColorsFromData(data, 5, 4);
    expect(pal[0].hex).toBe('#FF0000');
    expect(pal.length).toBe(2);
    expect(extractDominantColorsFromData([], 5, 4)).toEqual([]);
  });

  it('extracts signature pixels with transparency or white background and ink boost', () => {
    expect(getSignatureThreshold('low')).toBe(175);
    expect(getSignatureThreshold('medium')).toBe(205);
    expect(getSignatureThreshold('high')).toBe(230);
    expect(getSignatureThreshold('other')).toBe(205);

    const px = new Uint8ClampedArray([250, 250, 250, 255, 40, 40, 100, 255]);
    extractSignaturePixels(px, 200, true, true);
    expect(px[3]).toBe(0); // white background becomes transparent
    expect(px[4]).toBeLessThan(40); // dark ink boosted
    expect(px[7]).toBe(255);

    const pxWhite = new Uint8ClampedArray([240, 240, 240, 255]);
    extractSignaturePixels(pxWhite, 200, false, false);
    expect(Array.from(pxWhite)).toEqual([255, 255, 255, 255]);
  });

  it('computes grayscale luminance and contrast', () => {
    expect(toGrayscaleLuminance(255, 255, 255)).toBeCloseTo(255, 2);
    expect(applyContrast(255, 1.5)).toBe(255);
    expect(applyContrast(0, 1.5)).toBe(0);
  });

  it('removes background via chroma key and edge-aware flood fill', () => {
    const chroma = new Uint8ClampedArray([
      0, 255, 0, 255,
      255, 0, 0, 255,
      10, 240, 10, 255,
    ]);
    applyChromaKey(chroma, { r: 0, g: 255, b: 0 }, 30, 10, null);
    expect(chroma[3]).toBe(0);
    expect(chroma[7]).toBe(255);

    // 3x3 image: white border around red ring around white center pixel (1,1)
    const w = 3, h = 3;
    const img = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < 9; i++) {
      const p = i * 4;
      const isRing = [1, 3, 5, 7].includes(i);
      img[p] = 255;
      img[p + 1] = isRing ? 0 : 255;
      img[p + 2] = isRing ? 0 : 255;
      img[p + 3] = 255;
    }
    floodFillRemoveBg(img, w, h, [{ x: 0, y: 0 }], 20, 5, null);
    // Corner (0,0) becomes transparent, but enclosed white center (1,1) at index 4 stays opaque!
    expect(img[3]).toBe(0);
    expect(img[4 * 4 + 3]).toBe(255);
  });
});
