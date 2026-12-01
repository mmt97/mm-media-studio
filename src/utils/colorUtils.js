/**
 * Pure color, signature ink extraction, contrast, and background removal helpers.
 * Dual-compatible UMD module for browser <script> (including file://) and Node/Vitest.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MMColorUtils = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function clampByte(v) {
    return Math.max(0, Math.min(255, Math.round(v)));
  }

  function rgbToHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map((v) => clampByte(v).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    );
  }

  function hexToRgb(hex) {
    const clean = String(hex || '').replace(/^#/, '').trim();
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean;
    if (!/^[0-9a-fA-F]{6}$/.test(full)) return { r: 0, g: 0, b: 0 };
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
    };
  }

  function rgbToHsl(r, g, b) {
    const rn = clampByte(r) / 255;
    const gn = clampByte(g) / 255;
    const bn = clampByte(b) / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h /= 6;
    }
    return {
      h: Math.round(h * 360),
      s: Math.round(s * 100),
      l: Math.round(l * 100),
    };
  }

  function quantizeChannel(value, step = 32) {
    const safeStep = Math.max(1, step);
    return Math.min(255, Math.round(clampByte(value) / safeStep) * safeStep);
  }

  function extractDominantColorsFromData(data, limit = 8, stride = 20) {
    if (!data || !data.length) return [];
    const safeStride = Math.max(4, stride - (stride % 4));
    const colorMap = new Map();
    for (let i = 0; i + 3 < data.length; i += safeStride) {
      if (data[i + 3] < 20) continue;
      const r = quantizeChannel(data[i]);
      const g = quantizeChannel(data[i + 1]);
      const b = quantizeChannel(data[i + 2]);
      const key = `${r},${g},${b}`;
      colorMap.set(key, (colorMap.get(key) || 0) + 1);
    }
    return Array.from(colorMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, Math.max(1, limit))
      .map(([rgb, count]) => {
        const [r, g, b] = rgb.split(',').map(Number);
        return { r, g, b, hex: rgbToHex(r, g, b), count };
      });
  }

  function getSignatureThreshold(sensitivity) {
    const thresholds = { low: 175, medium: 205, high: 230 };
    return Object.prototype.hasOwnProperty.call(thresholds, sensitivity)
      ? thresholds[sensitivity]
      : 205;
  }

  function toGrayscaleLuminance(r, g, b) {
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  function applyContrast(channel, contrast) {
    return clampByte(((channel / 255 - 0.5) * contrast + 0.5) * 255);
  }

  function extractSignaturePixels(data, threshold, transparent = true, inkBoost = false) {
    for (let i = 0; i + 3 < data.length; i += 4) {
      const brightness = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (brightness > threshold) {
        if (transparent) {
          data[i + 3] = 0;
        } else {
          data[i] = 255;
          data[i + 1] = 255;
          data[i + 2] = 255;
          data[i + 3] = 255;
        }
      } else {
        // Soft anti-aliased edge alpha near threshold
        const edgeRatio = Math.min(1, Math.max(0.15, (threshold - brightness) / 45));
        if (transparent) {
          data[i + 3] = clampByte(edgeRatio * 255);
        }
        if (inkBoost) {
          data[i] = clampByte(data[i] * 0.72);
          data[i + 1] = clampByte(data[i + 1] * 0.72);
          data[i + 2] = clampByte(data[i + 2] * 0.72);
        }
      }
    }
    return data;
  }

  function colorDistance(r1, g1, b1, r2, g2, b2) {
    return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
  }

  /**
   * Removes matching background colors globally using distance + feathering.
   */
  function applyChromaKey(data, targetRgb, tolerance = 45, feather = 18, bgRgb = null) {
    const tr = targetRgb.r;
    const tg = targetRgb.g;
    const tb = targetRgb.b;
    const maxTol = tolerance + Math.max(0, feather);
    for (let i = 0; i + 3 < data.length; i += 4) {
      const dist = colorDistance(data[i], data[i + 1], data[i + 2], tr, tg, tb);
      if (dist <= tolerance) {
        if (bgRgb) {
          data[i] = bgRgb.r;
          data[i + 1] = bgRgb.g;
          data[i + 2] = bgRgb.b;
          data[i + 3] = 255;
        } else {
          data[i + 3] = 0;
        }
      } else if (feather > 0 && dist < maxTol) {
        const alphaFactor = (dist - tolerance) / feather;
        if (bgRgb) {
          data[i] = clampByte(bgRgb.r * (1 - alphaFactor) + data[i] * alphaFactor);
          data[i + 1] = clampByte(bgRgb.g * (1 - alphaFactor) + data[i + 1] * alphaFactor);
          data[i + 2] = clampByte(bgRgb.b * (1 - alphaFactor) + data[i + 2] * alphaFactor);
        } else {
          data[i + 3] = clampByte(data[i + 3] * alphaFactor);
        }
      }
    }
    return data;
  }

  /**
   * Edge-aware BFS flood fill background removal from seed pixels.
   * Preserves interior regions (e.g., white eyes/shirt) that aren't connected to the seed.
   */
  function floodFillRemoveBg(data, width, height, seeds, tolerance = 42, feather = 14, bgRgb = null) {
    if (!data || width <= 0 || height <= 0 || !seeds || !seeds.length) return data;
    const total = width * height;
    const visited = new Uint8Array(total);
    const mask = new Float32Array(total); // 0 = keep, 1 = full remove
    const queue = new Int32Array(total);

    for (const seed of seeds) {
      const sx = Math.max(0, Math.min(width - 1, Math.round(seed.x)));
      const sy = Math.max(0, Math.min(height - 1, Math.round(seed.y)));
      const sIdx = sy * width + sx;
      if (visited[sIdx]) continue;
      const p0 = sIdx * 4;
      const refR = data[p0];
      const refG = data[p0 + 1];
      const refB = data[p0 + 2];

      let head = 0;
      let tail = 0;
      queue[tail++] = sIdx;
      visited[sIdx] = 1;

      while (head < tail) {
        const idx = queue[head++];
        const p = idx * 4;
        const dist = colorDistance(data[p], data[p + 1], data[p + 2], refR, refG, refB);
        if (dist > tolerance + feather) continue;

        const strength = dist <= tolerance ? 1 : Math.max(0, 1 - (dist - tolerance) / Math.max(1, feather));
        if (strength > mask[idx]) mask[idx] = strength;
        if (dist > tolerance) continue;

        const x = idx % width;
        const y = (idx - x) / width;
        if (x > 0 && !visited[idx - 1]) {
          visited[idx - 1] = 1;
          queue[tail++] = idx - 1;
        }
        if (x + 1 < width && !visited[idx + 1]) {
          visited[idx + 1] = 1;
          queue[tail++] = idx + 1;
        }
        if (y > 0 && !visited[idx - width]) {
          visited[idx - width] = 1;
          queue[tail++] = idx - width;
        }
        if (y + 1 < height && !visited[idx + width]) {
          visited[idx + width] = 1;
          queue[tail++] = idx + width;
        }
      }
    }

    for (let i = 0; i < total; i++) {
      const m = mask[i];
      if (m <= 0) continue;
      const p = i * 4;
      if (bgRgb) {
        data[p] = clampByte(data[p] * (1 - m) + bgRgb.r * m);
        data[p + 1] = clampByte(data[p + 1] * (1 - m) + bgRgb.g * m);
        data[p + 2] = clampByte(data[p + 2] * (1 - m) + bgRgb.b * m);
        data[p + 3] = 255;
      } else {
        data[p + 3] = clampByte(data[p + 3] * (1 - m));
      }
    }
    return data;
  }

  return {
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
    colorDistance,
    applyChromaKey,
    floodFillRemoveBg,
  };
});
