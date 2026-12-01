import { describe, it, expect } from 'vitest';
import pdfCalc from '../utils/pdfCalc.js';

const {
  calcPdfWatermarkFontSize,
  calcPdfWatermarkAngle,
  calcPdfWatermarkPosition,
  calcImageWatermarkFontSize,
  calcImageWatermarkPosition,
  calcSignatureDimensions,
  calcSignaturePosition,
  calcPdfImageLayout,
  parsePageRanges,
  calcIdCardA4Layout,
} = pdfCalc;

describe('pdfCalc', () => {
  it('computes watermark sizing, angles, and centered positioning', () => {
    expect(calcPdfWatermarkFontSize(600, 800, 0.12)).toBe(72);
    expect(calcPdfWatermarkAngle('diagonal')).toBe(-35);
    expect(calcPdfWatermarkAngle('top')).toBe(0);
    expect(calcPdfWatermarkAngle('diagonal', 45)).toBe(45);

    const topPos = calcPdfWatermarkPosition(600, 800, 'top', 100, 40, 0);
    expect(topPos.x).toBe(250);
    expect(topPos.y).toBe(732);

    const diagPos = calcPdfWatermarkPosition(600, 800, 'diagonal', 200, 40, -35);
    expect(diagPos.x).toBeLessThan(300);
    expect(diagPos.y).toBeGreaterThan(380);

    expect(calcImageWatermarkFontSize(2000)).toBe(60);
    expect(calcImageWatermarkPosition(1000, 800, 200, 'bottom-right', 30)).toEqual({ x: 770, y: 770 });
  });

  it('computes signature positions including custom coordinates', () => {
    expect(calcSignatureDimensions(700, 200, 140)).toEqual({ sW: 140, sH: 40 });
    expect(calcSignaturePosition(600, 800, 150, 40, 'bottom-left')).toEqual({ x: 30, y: 30 });
    expect(calcSignaturePosition(600, 800, 150, 40, 'custom', 220, 310)).toEqual({ x: 220, y: 310 });
    expect(calcSignaturePosition(600, 800, 150, 40, 'custom', 999, -20)).toEqual({ x: 450, y: 0 });
  });

  it('computes PDF image page fit, parses page ranges, and calculates ID card A4 slots', () => {
    const auto = calcPdfImageLayout(800, 600, 'auto');
    expect(auto.pageW).toBe(800);
    const a4 = calcPdfImageLayout(1000, 500, 'a4');
    expect(a4.pageW).toBeCloseTo(595.28, 1);

    expect(parsePageRanges('1-3, 5, 7-6, 99, abc', 8)).toEqual([0, 1, 2, 4, 5, 6]);
    expect(parsePageRanges('', 5)).toEqual([]);

    const stacked = calcIdCardA4Layout('stacked');
    expect(stacked.front.y).toBeGreaterThan(stacked.back.y);
    const side = calcIdCardA4Layout('side-by-side');
    expect(side.back.x).toBeGreaterThan(side.front.x);
  });
});
