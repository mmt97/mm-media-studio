/**
 * v3.0 Creative & Image Studio (4 New Tools):
 * - collage-maker
 * - image-annotator
 * - bg-remover
 * - favicon-pack
 */
(function () {
  const T = window.MMTools;
  const { loadImg, canvasToBlobAsync, downloadFileAndSave, showToast } = window;
  const C = window.MMColorUtils;
  const I = window.MMImageCalc;
  const Q = window.MMQrFormat;

  function canvasPoint(canvas, e) {
    const r = canvas.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return { x: (t.clientX - r.left) * (canvas.width / (r.width || 1)), y: (t.clientY - r.top) * (canvas.height / (r.height || 1)) };
  }

  // ── 1. PHOTO COLLAGE MAKER ──────────────────────────────────────────────────
  T['collage-maker'] = function (container) {
    let loadedImgs = [];
    container.innerHTML = `
      <div class="info-box"><h3>🧩 Photo Collage Maker</h3><p>Combine 2–9 images into balanced grid or hero layouts with customizable gaps, corner rounding, and background color.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🧩</div><h3>Drop 2 to 9 images here</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Layout</label><select id="colLayout"><option value="auto">Auto Grid</option><option value="2x1">2×1 Side-by-Side</option><option value="1x2">1×2 Stacked</option><option value="2x2">2×2 Grid</option><option value="3x1">3×1 Strip</option><option value="3x2">3×2 Grid</option><option value="3x3">3×3 Grid</option><option value="hero-left">Hero Left + Side</option><option value="hero-top">Hero Top + Bottom</option></select></div>
        <div class="control-group"><label>Aspect Ratio</label><select id="colAspect"><option value="1200,1200">1:1 Square (1200×1200)</option><option value="1080,1350">4:5 Instagram (1080×1350)</option><option value="1600,900">16:9 Widescreen (1600×900)</option><option value="1240,1754">A4 Portrait (1240×1754)</option></select></div>
        <div class="control-group"><label>Gap (px)</label><input type="range" id="colGap" min="0" max="48" value="16"><span class="slider-value" id="colGapVal">16px</span></div>
        <div class="control-group"><label>Corner Radius</label><input type="range" id="colRadius" min="0" max="48" value="16"><span class="slider-value" id="colRadVal">16px</span></div>
        <div class="control-group"><label>Background</label><input type="color" id="colBg" value="#16161a"></div>
        <div class="control-group"><label>Export Format</label><select id="colFmt"><option value="jpeg">JPG</option><option value="png">PNG</option></select></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <canvas id="collageCanvas" style="display:none;max-width:640px;width:100%;margin:16px auto"></canvas>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:14px">
        <button class="btn-secondary" id="colShuffleBtn" style="display:none">🔀 Shuffle Order</button>
        <button class="btn-primary" id="processBtn" disabled>💾 Download Collage</button>
      </div>`;

    const canvas = document.getElementById('collageCanvas');
    const ctx = canvas.getContext('2d');

    function drawRoundedRect(x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }

    function renderCollage() {
      if (!loadedImgs.length) return;
      const [cw, ch] = document.getElementById('colAspect').value.split(',').map(Number);
      const layout = document.getElementById('colLayout').value;
      const gap = parseInt(document.getElementById('colGap').value, 10);
      const radius = parseInt(document.getElementById('colRadius').value, 10);
      const bg = document.getElementById('colBg').value;
      document.getElementById('colGapVal').textContent = `${gap}px`;
      document.getElementById('colRadVal').textContent = `${radius}px`;

      canvas.width = cw; canvas.height = ch;
      canvas.style.display = 'block';
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cw, ch);

      const cells = I.calcCollageGrid(layout, loadedImgs.length, cw, ch, gap);
      cells.forEach((cell, idx) => {
        const img = loadedImgs[idx % loadedImgs.length];
        ctx.save();
        drawRoundedRect(cell.x, cell.y, cell.w, cell.h, radius);
        ctx.clip();
        const lay = I.calcCoverLayout(img.width, img.height, cell.w, cell.h);
        ctx.drawImage(img, cell.x + lay.offsetX, cell.y + lay.offsetY, lay.scaledW, lay.scaledH);
        ctx.restore();
      });
    }

    window.setupFileUpload(async (files) => {
      loadedImgs = [];
      for (const f of files.slice(0, 9)) {
        if (f.type.startsWith('image/')) loadedImgs.push(await loadImg(f));
      }
      document.getElementById('colShuffleBtn').style.display = loadedImgs.length > 1 ? 'inline-flex' : 'none';
      renderCollage();
    });
    ['colLayout', 'colAspect', 'colGap', 'colRadius', 'colBg'].forEach((id) => {
      document.getElementById(id).oninput = renderCollage;
      document.getElementById(id).onchange = renderCollage;
    });
    document.getElementById('colShuffleBtn').onclick = () => {
      loadedImgs.sort(() => Math.random() - 0.5);
      renderCollage();
    };
    document.getElementById('processBtn').onclick = async () => {
      const fmt = document.getElementById('colFmt').value;
      const blob = await canvasToBlobAsync(canvas, `image/${fmt}`, 0.94);
      downloadFileAndSave(blob, `collage_${Date.now()}.${fmt === 'png' ? 'png' : 'jpg'}`, 'collage-maker');
    };
  };

  // ── 2. IMAGE ANNOTATOR & REDACTOR (Draw, Arrow, Box, Text, Blur/Pixelate) ───
  T['image-annotator'] = function (container) {
    let baseImg = null, mode = 'arrow', color = '#ef4444', size = 4;
    let ops = [], drawing = false, startPt = null, freePts = [];

    container.innerHTML = `
      <div class="info-box"><h3>🖍️ Image Annotator &amp; Redactor</h3><p>Draw arrows, boxes, highlight strips, text callouts, or <strong>Pixelate/Blur</strong> private details (phone numbers, PAN, balances) before sharing.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🖍️</div><h3>Drop screenshot or document</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*"></div>
      <div id="annotArea" style="display:none">
        <div class="annot-toolbar">
          ${[['arrow', '↗ Arrow'], ['rect', '⬜ Box'], ['highlight', '🟨 Highlight'], ['pen', '✏️ Pen'], ['text', '🔤 Text'], ['redact', '▦ Pixelate Redact']].map(([id, label], i) => `<button class="btn-secondary${i === 0 ? ' active' : ''}" data-mode="${id}">${label}</button>`).join('')}
          <input type="color" id="annotColor" value="#ef4444" style="width:38px;height:34px;border:none;background:none;cursor:pointer">
          <input type="range" id="annotSize" min="2" max="16" value="4" style="width:90px">
          <button class="btn-secondary" id="annotUndoBtn" style="margin-left:auto">↩ Undo</button>
          <button class="btn-secondary" id="annotClearBtn">🗑 Reset</button>
        </div>
        <canvas id="annotCanvas"></canvas>
        <div style="display:flex;gap:12px;margin-top:16px;flex-wrap:wrap">
          <button class="btn-primary" id="annotSavePngBtn">💾 Download PNG</button>
          <button class="btn-secondary" id="annotSaveJpgBtn">💾 Download JPG</button>
        </div>
      </div>`;

    const canvas = document.getElementById('annotCanvas');
    const ctx = canvas.getContext('2d');

    function pixelateRect(x, y, w, h, block = 14) {
      const rx = Math.max(0, Math.round(Math.min(x, x + w)));
      const ry = Math.max(0, Math.round(Math.min(y, y + h)));
      const rw = Math.min(canvas.width - rx, Math.round(Math.abs(w)));
      const rh = Math.min(canvas.height - ry, Math.round(Math.abs(h)));
      if (rw < 4 || rh < 4) return;
      const id = ctx.getImageData(rx, ry, rw, rh);
      const d = id.data;
      for (let py = 0; py < rh; py += block) {
        for (let px = 0; px < rw; px += block) {
          const i = (py * rw + px) * 4;
          const r = d[i], g = d[i + 1], b = d[i + 2];
          for (let by = py; by < Math.min(rh, py + block); by++) {
            for (let bx = px; bx < Math.min(rw, px + block); bx++) {
              const j = (by * rw + bx) * 4;
              d[j] = r; d[j + 1] = g; d[j + 2] = b;
            }
          }
        }
      }
      ctx.putImageData(id, rx, ry);
    }

    function drawArrow(x1, y1, x2, y2, col, lw) {
      const headLen = Math.max(12, lw * 3.5);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }

    function renderOp(op) {
      if (op.mode === 'redact') {
        pixelateRect(op.x1, op.y1, op.x2 - op.x1, op.y2 - op.y1, 14);
      } else if (op.mode === 'rect') {
        ctx.strokeStyle = op.color; ctx.lineWidth = op.size;
        ctx.strokeRect(op.x1, op.y1, op.x2 - op.x1, op.y2 - op.y1);
      } else if (op.mode === 'highlight') {
        ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = op.color;
        ctx.fillRect(op.x1, op.y1, op.x2 - op.x1, op.y2 - op.y1);
        ctx.restore();
      } else if (op.mode === 'arrow') {
        drawArrow(op.x1, op.y1, op.x2, op.y2, op.color, op.size);
      } else if (op.mode === 'pen' && op.pts.length) {
        ctx.strokeStyle = op.color; ctx.lineWidth = op.size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        op.pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      } else if (op.mode === 'text') {
        ctx.fillStyle = op.color;
        ctx.font = `bold ${Math.max(18, op.size * 5)}px Montserrat, sans-serif`;
        ctx.fillText(op.text, op.x1, op.y1);
      }
    }

    function redraw(previewOp = null) {
      if (!baseImg) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(baseImg, 0, 0, canvas.width, canvas.height);
      ops.forEach(renderOp);
      if (previewOp) renderOp(previewOp);
    }

    container.querySelectorAll('[data-mode]').forEach((b) => {
      b.onclick = () => {
        mode = b.dataset.mode;
        container.querySelectorAll('[data-mode]').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
      };
    });
    document.getElementById('annotColor').oninput = (e) => { color = e.target.value; };
    document.getElementById('annotSize').oninput = (e) => { size = Number(e.target.value); };
    document.getElementById('annotUndoBtn').onclick = () => { ops.pop(); redraw(); };
    document.getElementById('annotClearBtn').onclick = () => { ops = []; redraw(); };

    window.setupFileUpload(async (files) => {
      if (!files[0]) return;
      baseImg = await loadImg(files[0]);
      const cap = Math.min(1, 1400 / Math.max(baseImg.width, baseImg.height));
      canvas.width = Math.round(baseImg.width * cap);
      canvas.height = Math.round(baseImg.height * cap);
      document.getElementById('dropZone').style.display = 'none';
      document.getElementById('annotArea').style.display = 'block';
      ops = [];
      redraw();

      const start = (e) => {
        const pt = canvasPoint(canvas, e);
        if (mode === 'text') {
          const text = window.prompt('Enter callout text:');
          if (text) { ops.push({ mode: 'text', x1: pt.x, y1: pt.y, text, color, size }); redraw(); }
          return;
        }
        drawing = true;
        startPt = pt;
        freePts = [pt];
      };
      const move = (e) => {
        if (!drawing) return;
        const pt = canvasPoint(canvas, e);
        if (mode === 'pen') {
          freePts.push(pt);
          redraw({ mode: 'pen', pts: freePts, color, size });
        } else {
          redraw({ mode, x1: startPt.x, y1: startPt.y, x2: pt.x, y2: pt.y, color, size });
        }
      };
      const end = (e) => {
        if (!drawing) return;
        drawing = false;
        const pt = e.changedTouches ? canvasPoint(canvas, { touches: e.changedTouches }) : canvasPoint(canvas, e);
        if (mode === 'pen') ops.push({ mode: 'pen', pts: freePts.slice(), color, size });
        else ops.push({ mode, x1: startPt.x, y1: startPt.y, x2: pt.x, y2: pt.y, color, size });
        redraw();
      };
      canvas.onmousedown = start; canvas.onmousemove = move; canvas.onmouseup = end;
      canvas.addEventListener('touchstart', (e) => { e.preventDefault(); start(e); }, { passive: false });
      canvas.addEventListener('touchmove', (e) => { e.preventDefault(); move(e); }, { passive: false });
      canvas.addEventListener('touchend', end);
    });

    async function saveAnnotated(fmt) {
      const blob = await canvasToBlobAsync(canvas, `image/${fmt}`, 0.94);
      downloadFileAndSave(blob, Q.replaceExtension(window.selectedFiles[0]?.name || 'annotated.png', `_annotated.${fmt === 'png' ? 'png' : 'jpg'}`), 'image-annotator');
    }
    document.getElementById('annotSavePngBtn').onclick = () => saveAnnotated('png');
    document.getElementById('annotSaveJpgBtn').onclick = () => saveAnnotated('jpeg');
  };

  // ── 3. SMART BACKGROUND REMOVER (Flood Fill + Chroma Key) ───────────────────
  T['bg-remover'] = function (container) {
    let origImg = null, seeds = [], origData = null;
    container.innerHTML = `
      <div class="info-box"><h3>🪄 Smart Background Remover</h3><p>Removes solid, studio, or green-screen backdrops using edge-aware flood fill (preserves matching interior highlights) or global chroma-key.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🪄</div><h3>Drop an image here</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*"></div>
      <div id="bgRemoveArea" style="display:none">
        <div class="controls">
          <div class="control-group"><label>Removal Mode</label><select id="bgMode"><option value="auto-flood">Auto Edge Flood-Fill (Smart)</option><option value="click-flood">Click Regions to Erase</option><option value="chroma">Global Chroma Key</option></select></div>
          <div class="control-group"><label>Tolerance</label><input type="range" id="bgTol" min="5" max="120" value="42"><span class="slider-value" id="bgTolVal">42</span></div>
          <div class="control-group"><label>Edge Feather</label><input type="range" id="bgFeather" min="0" max="35" value="14"><span class="slider-value" id="bgFeatherVal">14</span></div>
          <div class="control-group"><label>Replacement Background</label><select id="bgReplace"><option value="transparent">Transparent (PNG)</option><option value="color">Solid Color</option></select></div>
          <div class="control-group" id="bgColorWrap" style="display:none"><label>Fill Color</label><input type="color" id="bgFillColor" value="#ffffff"></div>
        </div>
        <canvas id="bgRemoveCanvas"></canvas>
        <div style="display:flex;gap:12px;margin-top:16px;flex-wrap:wrap">
          <button class="btn-secondary" id="bgResetBtn">🔄 Reset</button>
          <button class="btn-primary" id="bgDlBtn">💾 Download Result</button>
        </div>
      </div>`;

    const canvas = document.getElementById('bgRemoveCanvas');
    const ctx = canvas.getContext('2d');

    function process() {
      if (!origData) return;
      const mode = document.getElementById('bgMode').value;
      const tol = parseInt(document.getElementById('bgTol').value, 10);
      const feather = parseInt(document.getElementById('bgFeather').value, 10);
      const repMode = document.getElementById('bgReplace').value;
      const bgRgb = repMode === 'color' ? C.hexToRgb(document.getElementById('bgFillColor').value) : null;
      document.getElementById('bgTolVal').textContent = String(tol);
      document.getElementById('bgFeatherVal').textContent = String(feather);

      const copy = new Uint8ClampedArray(origData);
      const w = canvas.width, h = canvas.height;
      if (mode === 'auto-flood') {
        const corners = [
          { x: 0, y: 0 },
          { x: w - 1, y: 0 },
          { x: 0, y: h - 1 },
          { x: w - 1, y: h - 1 },
        ];
        const pTL = 0;
        const pTR = (w - 1) * 4;
        const tlMatchesTr = C.colorDistance(copy[pTL], copy[pTL + 1], copy[pTL + 2], copy[pTR], copy[pTR + 1], copy[pTR + 2]) <= tol + feather;
        const autoSeeds = tlMatchesTr
          ? corners.filter((pt) => {
              const p = (pt.y * w + pt.x) * 4;
              return C.colorDistance(copy[p], copy[p + 1], copy[p + 2], copy[pTL], copy[pTL + 1], copy[pTL + 2]) <= tol + feather;
            })
          : [corners[0], corners[1]];
        C.floodFillRemoveBg(copy, w, h, autoSeeds.concat(seeds), tol, feather, bgRgb);
      } else if (mode === 'click-flood') {
        if (seeds.length) C.floodFillRemoveBg(copy, w, h, seeds, tol, feather, bgRgb);
      } else {
        const samplePt = seeds.length ? seeds[seeds.length - 1] : { x: 0, y: 0 };
        const pIdx = (Math.floor(samplePt.y) * w + Math.floor(samplePt.x)) * 4;
        const targetRgb = { r: copy[pIdx], g: copy[pIdx + 1], b: copy[pIdx + 2] };
        C.applyChromaKey(copy, targetRgb, tol, feather, bgRgb);
      }
      ctx.putImageData(new ImageData(copy, w, h), 0, 0);
    }

    window.setupFileUpload(async (files) => {
      if (!files[0]) return;
      origImg = await loadImg(files[0]);
      const cap = Math.min(1, 1000 / Math.max(origImg.width, origImg.height));
      canvas.width = Math.round(origImg.width * cap);
      canvas.height = Math.round(origImg.height * cap);
      ctx.drawImage(origImg, 0, 0, canvas.width, canvas.height);
      origData = new Uint8ClampedArray(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
      seeds = [];
      document.getElementById('dropZone').style.display = 'none';
      document.getElementById('bgRemoveArea').style.display = 'block';
      process();
    });

    canvas.onclick = (e) => {
      const pt = canvasPoint(canvas, e);
      seeds.push(pt);
      process();
    };
    document.getElementById('bgReplace').onchange = (e) => {
      document.getElementById('bgColorWrap').style.display = e.target.value === 'color' ? 'block' : 'none';
      process();
    };
    ['bgMode', 'bgTol', 'bgFeather', 'bgFillColor'].forEach((id) => {
      document.getElementById(id).oninput = process;
      document.getElementById(id).onchange = process;
    });
    document.getElementById('bgResetBtn').onclick = () => { seeds = []; process(); };
    document.getElementById('bgDlBtn').onclick = async () => {
      const blob = await canvasToBlobAsync(canvas, 'image/png', 1);
      downloadFileAndSave(blob, Q.replaceExtension(window.selectedFiles[0]?.name || 'cutout.png', '_nobg.png'), 'bg-remover');
    };
  };

  // ── 4. FAVICON & APP ICON PACK GENERATOR ────────────────────────────────────
  T['favicon-pack'] = function (container) {
    let iconImg = null;
    container.innerHTML = `
      <div class="info-box"><h3>🌐 Favicon &amp; PWA App Icon Pack</h3><p>Generates a real multi-resolution <code>favicon.ico</code> (16×16 + 32×32), Apple Touch 180×180, PWA 192/512 PNGs, Maskable icon, and HTML snippet.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🌐</div><h3>Drop your logo or square icon</h3><p>PNG (transparent OK), JPG, SVG</p><input type="file" id="fileInput" accept="image/*,.svg"></div>
      <div class="controls">
        <div class="control-group"><label>Corner Radius (%)</label><input type="range" id="favRadius" min="0" max="50" value="18"><span class="slider-value" id="favRadVal">18%</span></div>
        <div class="control-group"><label>Padding (%)</label><input type="range" id="favPad" min="0" max="25" value="8"><span class="slider-value" id="favPadVal">8%</span></div>
        <div class="control-group"><label>Background</label><select id="favBgMode"><option value="transparent">Transparent</option><option value="solid">Solid Color</option></select></div>
        <div class="control-group" id="favBgWrap" style="display:none"><label>BG Color</label><input type="color" id="favBgColor" value="#C3073F"></div>
      </div>
      <div id="favPreviewRow" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-bottom:18px"></div>
      <button class="btn-primary" id="processBtn" disabled>📦 Generate Favicon &amp; PWA ZIP</button>
      <div id="favCodeArea" style="display:none;margin-top:18px">
        <h3 style="font-size:.95rem;margin-bottom:8px;color:var(--text-dim)">Paste into your HTML &lt;head&gt;:</h3>
        <pre class="code-pre" id="favHtmlSnippet"></pre>
      </div>`;

    function renderIconCanvas(size, extraPadPct = 0) {
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const ctx = c.getContext('2d');
      const radPct = parseInt(document.getElementById('favRadius').value, 10) / 100;
      const padPct = (parseInt(document.getElementById('favPad').value, 10) + extraPadPct) / 100;
      const bgMode = document.getElementById('favBgMode').value;
      const bgColor = document.getElementById('favBgColor').value;

      const r = size * radPct;
      ctx.beginPath();
      ctx.moveTo(r, 0); ctx.arcTo(size, 0, size, size, r);
      ctx.arcTo(size, size, 0, size, r); ctx.arcTo(0, size, 0, 0, r); ctx.arcTo(0, 0, size, 0, r);
      ctx.closePath();
      ctx.clip();

      if (bgMode === 'solid') {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, size, size);
      }
      const pad = size * padPct;
      const box = size - pad * 2;
      const lay = I.calcContainLayout(iconImg.width, iconImg.height, box, box);
      ctx.drawImage(iconImg, pad + lay.offsetX, pad + lay.offsetY, lay.scaledW, lay.scaledH);
      return c;
    }

    function updatePreviews() {
      document.getElementById('favRadVal').textContent = `${document.getElementById('favRadius').value}%`;
      document.getElementById('favPadVal').textContent = `${document.getElementById('favPad').value}%`;
      if (!iconImg) return;
      const row = document.getElementById('favPreviewRow');
      row.innerHTML = '';
      [16, 32, 64, 128].forEach((sz) => {
        const c = renderIconCanvas(sz);
        c.style.border = '1px solid var(--border-soft)';
        c.style.borderRadius = '6px';
        const wrap = document.createElement('div');
        wrap.style.textAlign = 'center';
        wrap.appendChild(c);
        const lbl = document.createElement('div');
        lbl.style.cssText = 'font-size:11px;color:var(--text-dim);margin-top:4px';
        lbl.textContent = `${sz}×${sz}`;
        wrap.appendChild(lbl);
        row.appendChild(wrap);
      });
    }

    window.setupFileUpload(async (files) => {
      if (!files[0]) return;
      iconImg = await loadImg(files[0]);
      updatePreviews();
    });
    document.getElementById('favBgMode').onchange = (e) => {
      document.getElementById('favBgWrap').style.display = e.target.value === 'solid' ? 'block' : 'none';
      updatePreviews();
    };
    ['favRadius', 'favPad', 'favBgColor'].forEach((id) => {
      document.getElementById(id).oninput = updatePreviews;
    });

    document.getElementById('processBtn').onclick = async () => {
      if (!iconImg) return;
      const zip = new JSZip();
      const specs = [
        ['favicon-16x16.png', 16, 0],
        ['favicon-32x32.png', 32, 0],
        ['favicon-48x48.png', 48, 0],
        ['apple-touch-icon.png', 180, 0],
        ['icon-192.png', 192, 0],
        ['icon-512.png', 512, 0],
        ['maskable-icon-512.png', 512, 12],
      ];
      const icoEntries = [];
      for (const [name, sz, extraPad] of specs) {
        const c = renderIconCanvas(sz, extraPad);
        const blob = await canvasToBlobAsync(c, 'image/png', 1);
        const u8 = new Uint8Array(await blob.arrayBuffer());
        zip.file(name, u8);
        if (sz === 16 || sz === 32 || sz === 48) {
          icoEntries.push({ width: sz, height: sz, pngBytes: u8 });
        }
      }
      const icoBytes = I.buildIcoFromPngs(icoEntries);
      zip.file('favicon.ico', icoBytes);

      const snippet = `<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">\n<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">\n<link rel="manifest" href="/manifest.json">`;
      zip.file('head-tags.html', snippet);
      zip.file('manifest.json', JSON.stringify({
        name: 'App Name',
        short_name: 'App',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      }, null, 2));

      document.getElementById('favCodeArea').style.display = 'block';
      document.getElementById('favHtmlSnippet').textContent = snippet;
      const zBlob = await zip.generateAsync({ type: 'blob' });
      downloadFileAndSave(zBlob, 'favicon_pwa_pack.zip', 'favicon-pack');
      showToast('Generated favicon.ico + PWA icons!');
    };
  };
})();
