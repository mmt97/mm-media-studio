/**
 * Pure PDF geometry, watermark layout, signature placement, page range parsing, and ID card layout.
 * Dual-compatible UMD module for browser <script> and Node/Vitest.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MMPdfCalc = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function calcPdfWatermarkFontSize(pageW, pageH, scale = 0.12) {
    return Math.max(12, Math.min(pageW, pageH) * scale);
  }

  function calcPdfWatermarkAngle(position, customAngle = null) {
    if (customAngle !== null && Number.isFinite(Number(customAngle))) {
      return Number(customAngle);
    }
    return position === 'diagonal' ? -35 : 0;
  }

  /**
   * Computes centered PDF drawText origin (x, y) accounting for text width and rotation angle.
   */
  function calcPdfWatermarkPosition(pageW, pageH, position, textWidth = 0, fontSize = 36, angleDeg = 0) {
    if (position === 'top') {
      return { x: Math.max(20, (pageW - textWidth) / 2), y: pageH - fontSize - 28 };
    }
    if (position === 'bottom') {
      return { x: Math.max(20, (pageW - textWidth) / 2), y: 28 };
    }
    // Center / diagonal: adjust anchor so rotated text midpoint sits at page center
    const rad = (angleDeg * Math.PI) / 180;
    const halfW = textWidth / 2;
    const halfH = fontSize * 0.35;
    const cx = pageW / 2;
    const cy = pageH / 2;
    return {
      x: cx - (halfW * Math.cos(rad) - halfH * Math.sin(rad)),
      y: cy - (halfW * Math.sin(rad) + halfH * Math.cos(rad)),
    };
  }

  function calcImageWatermarkFontSize(imgW, scale = 0.03) {
    return Math.max(12, imgW * scale);
  }

  function calcImageWatermarkPosition(imgW, imgH, textW, position, margin = 30, textH = 30) {
    switch (position) {
      case 'bottom-right':
        return { x: imgW - textW - margin, y: imgH - margin };
      case 'bottom-left':
        return { x: margin, y: imgH - margin };
      case 'top-right':
        return { x: imgW - textW - margin, y: margin + textH };
      case 'top-left':
        return { x: margin, y: margin + textH };
      case 'center':
      default:
        return { x: (imgW - textW) / 2, y: imgH / 2 };
    }
  }

  function calcSignatureDimensions(canvasW, canvasH, targetWidth = 150) {
    const safeW = Math.max(1, canvasW);
    return { sW: targetWidth, sH: targetWidth * (canvasH / safeW) };
  }

  function calcSignaturePosition(pageW, pageH, sigW, sigH, position, customX = null, customY = null, margin = 30) {
    if (position === 'custom' && Number.isFinite(customX) && Number.isFinite(customY)) {
      return {
        x: Math.max(0, Math.min(pageW - sigW, customX)),
        y: Math.max(0, Math.min(pageH - sigH, customY)),
      };
    }
    if (position === 'bottom-left') return { x: margin, y: margin };
    if (position === 'bottom-center') return { x: (pageW - sigW) / 2, y: margin };
    if (position === 'top-right') return { x: pageW - sigW - margin, y: pageH - sigH - margin };
    if (position === 'top-left') return { x: margin, y: pageH - sigH - margin };
    return { x: pageW - sigW - margin, y: margin };
  }

  function calcPdfImageLayout(imgW, imgH, pageSize = 'auto') {
    if (pageSize === 'auto') {
      return { pageW: imgW, pageH: imgH, x: 0, y: 0, drawW: imgW, drawH: imgH };
    }
    const sizes = { a4: [595.28, 841.89], letter: [612, 792] };
    const [pageW, pageH] = sizes[pageSize] || sizes.a4;
    const scale = Math.min(pageW / imgW, pageH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    return {
      pageW,
      pageH,
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      drawW,
      drawH,
    };
  }

  /**
   * Parses 1-based page range expressions (e.g. "1-3, 5, 8-10") into sorted unique 0-based indices.
   */
  function parsePageRanges(expr, maxPage) {
    const clean = String(expr || '').trim();
    if (!clean || maxPage < 1) return [];
    const result = new Set();
    const parts = clean.split(',');
    for (const rawPart of parts) {
      const part = rawPart.trim();
      if (!part) continue;
      if (part.includes('-')) {
        const [aRaw, bRaw] = part.split('-').map((s) => parseInt(s.trim(), 10));
        if (!Number.isInteger(aRaw) || !Number.isInteger(bRaw)) continue;
        const start = Math.max(1, Math.min(aRaw, bRaw));
        const end = Math.min(maxPage, Math.max(aRaw, bRaw));
        for (let p = start; p <= end; p++) result.add(p - 1);
      } else {
        const p = parseInt(part, 10);
        if (Number.isInteger(p) && p >= 1 && p <= maxPage) {
          result.add(p - 1);
        }
      }
    }
    return Array.from(result).sort((a, b) => a - b);
  }

  /**
   * Computes CR80 standard ID card slots (85.6mm x 53.98mm = 242.65pt x 153.01pt, scaled cleanly)
   * on an A4 sheet (595.28 x 841.89 pt) in stacked or side-by-side layout.
   */
  function calcIdCardA4Layout(layout = 'stacked', scale = 1.15, pageW = 595.28, pageH = 841.89) {
    const baseW = 242.65 * scale;
    const baseH = 153.01 * scale;
    if (layout === 'side-by-side') {
      const gap = 24;
      const cardW = Math.min(baseW, (pageW - 60 - gap) / 2);
      const cardH = cardW * (53.98 / 85.6);
      const totalW = cardW * 2 + gap;
      const startX = (pageW - totalW) / 2;
      const y = pageH - 140 - cardH;
      return {
        pageW,
        pageH,
        front: { x: startX, y, w: cardW, h: cardH },
        back: { x: startX + cardW + gap, y, w: cardW, h: cardH },
      };
    }
    const gap = 36;
    const cardW = Math.min(baseW, pageW - 80);
    const cardH = cardW * (53.98 / 85.6);
    const x = (pageW - cardW) / 2;
    const topY = pageH - 130 - cardH;
    return {
      pageW,
      pageH,
      front: { x, y: topY, w: cardW, h: cardH },
      back: { x, y: topY - gap - cardH, w: cardW, h: cardH },
    };
  }

  return {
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
  };
});
