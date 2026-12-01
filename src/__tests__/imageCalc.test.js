import { describe, it, expect } from 'vitest';
import imageCalc from '../utils/imageCalc.js';

const {
  calcPerspectiveDimensions,
  computeHomographyMatrix,
  warpPerspectivePixels,
  calcCropRegion,
  calcAspectConstrainedEndY,
  calcAspectRatio,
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
} = imageCalc;

describe('imageCalc', () => {
  it('calculates perspective dimensions and projective homography warp', () => {
    const pts = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }];
    expect(calcPerspectiveDimensions(pts)).toEqual({ w: 4, h: 4 });
    const H = computeHomographyMatrix(pts, pts);
    expect(H[0]).toBeCloseTo(1, 5);
    expect(H[4]).toBeCloseTo(1, 5);

    const src = new Uint8ClampedArray(4 * 4 * 4);
    src.fill(180);
    const out = warpPerspectivePixels(src, 4, 4, pts, 4, 4);
    expect(out.length).toBe(64);
    expect(out[0]).toBe(180);
  });

  it('computes crop regions, aspect ratios, contain/cover layouts, and physical DPI', () => {
    expect(calcCropRegion(20, 40, 120, 140, 2)).toEqual({ x: 10, y: 20, w: 50, h: 50 });
    expect(calcAspectRatio('16:9')).toBeCloseTo(16 / 9);
    expect(calcAspectRatio('free')).toBeNull();
    expect(calcAspectConstrainedEndY(10, 110, 10, 80, 2)).toBe(60);
    expect(calcAspectConstrainedEndY(10, 110, 10, 80, null)).toBe(80);

    const contain = calcContainLayout(1000, 500, 500, 500);
    expect(contain.scaledW).toBe(500);
    expect(contain.offsetY).toBe(125);

    const cover = calcCoverLayout(1000, 500, 500, 500);
    expect(cover.scaledH).toBe(500);
    expect(cover.offsetX).toBe(-250);

    expect(calcDPIScale(96, 96, 300, 96)).toEqual({ w: 300, h: 300 });
    expect(calcPhysicalSize(300, 600, 300)).toEqual({ inchesW: 1, inchesH: 2, cmW: 2.54, cmH: 5.08 });
    expect(parseResizePreset('1920x1080')).toEqual({ w: 1920, h: 1080 });
  });

  it('patches JPEG JFIF APP0 DPI and PNG pHYs DPI headers accurately', () => {
    expect(crc32(new Uint8Array([0x70, 0x48, 0x59, 0x73]))).toBeGreaterThan(0);

    // Minimal JPEG without APP0 (FF D8 FF DB ...)
    const minJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x04, 0x00, 0x00]);
    const patchedJpg = setJpegDpi(minJpg, 300);
    expect(patchedJpg[2]).toBe(0xff);
    expect(patchedJpg[3]).toBe(0xe0);
    expect(patchedJpg[13]).toBe(1);
    expect((patchedJpg[14] << 8) | patchedJpg[15]).toBe(300);

    // Re-patch existing APP0 to 200 DPI
    const repatched = setJpegDpi(patchedJpg, 200);
    expect((repatched[14] << 8) | repatched[15]).toBe(200);

    // Minimal PNG: sig + IHDR (13 data bytes) + IEND (0 data bytes)
    const minPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 0, 0, 0, 0,
      0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0,
    ]);
    const png300 = setPngDpi(minPng, 300);
    const dv = new DataView(png300.buffer);
    expect(String.fromCharCode(png300[37], png300[38], png300[39], png300[40])).toBe('pHYs');
    expect(dv.getUint32(41, false)).toBe(Math.round(300 / 0.0254));
  });

  it('builds multi-size ICO binaries and computes collage grids', () => {
    const ico = buildIcoFromPngs([
      { width: 16, height: 16, pngBytes: new Uint8Array([1, 2, 3, 4]) },
      { width: 32, height: 32, pngBytes: new Uint8Array([5, 6, 7, 8, 9]) },
    ]);
    expect(ico[2]).toBe(1); // ICO type
    expect(ico[4]).toBe(2); // 2 images
    expect(ico[6]).toBe(16);
    expect(ico[22]).toBe(32);

    expect(calcCollageGrid('2x2', 4, 1000, 1000, 20)).toHaveLength(4);
    expect(calcCollageGrid('hero-left', 4, 1000, 1000, 10)).toHaveLength(4);
    expect(calcCollageGrid('hero-top', 3, 1000, 1000, 10)).toHaveLength(3);
    expect(calcCollageGrid('auto', 5, 1000, 1000, 10).length).toBeGreaterThanOrEqual(5);
  });
});
