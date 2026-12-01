/**
 * Upgraded & bug-fixed implementations of all 21 v2.0 tools.
 */
(function () {
  const T = window.MMTools;
  const { escapeHtml, loadImg, canvasToBlobAsync, downloadFileAndSave, showProgress, updateProgress, showToast, renderPdfDocWithFallback } = window;
  const C = window.MMColorUtils;
  const I = window.MMImageCalc;
  const P = window.MMPdfCalc;
  const Q = window.MMQrFormat;

  function canvasPoint(canvas, e) {
    const r = canvas.getBoundingClientRect();
    const touch = e.touches ? e.touches[0] : e;
    const sx = canvas.width / (r.width || 1);
    const sy = canvas.height / (r.height || 1);
    return { x: (touch.clientX - r.left) * sx, y: (touch.clientY - r.top) * sy };
  }

  // ── 1. PERSPECTIVE CORRECTOR (True 3x3 Homography) ──────────────────────────
  let perspPoints = [], perspImg = null, perspDragging = -1;
  T['perspective'] = function (container) {
    container.innerHTML = `
      <div class="info-box"><h3>📐 True 4-Point Perspective Corrector</h3>
        <p>Upload a skewed document → drag the 4 corner handles onto document corners → apply true projective homography.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop a document photo</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*"></div>
      <div id="perspWrap" style="display:none;text-align:center"><canvas id="perspCanvas"></canvas></div>
      <div style="display:none;margin-top:18px;gap:10px;flex-wrap:wrap" id="perspBtns">
        <button class="btn-secondary" id="perspResetBtn">🔄 Reset Points</button>
        <button class="btn-primary" id="perspApplyBtn">✅ Correct Perspective</button>
      </div>`;
    window.setupFileUpload((files) => files[0] && loadPerspImage(files[0]));
    document.getElementById('perspResetBtn').onclick = () => {
      const c = document.getElementById('perspCanvas');
      perspPoints = [{ x: 24, y: 24 }, { x: c.width - 24, y: 24 }, { x: c.width - 24, y: c.height - 24 }, { x: 24, y: c.height - 24 }];
      drawPerspCanvas();
    };
    document.getElementById('perspApplyBtn').onclick = applyPerspective;
  };

  async function loadPerspImage(file) {
    perspImg = await loadImg(file);
    const canvas = document.getElementById('perspCanvas');
    const wrap = document.getElementById('perspWrap');
    wrap.style.display = 'block';
    const maxW = Math.min(820, wrap.offsetWidth || 760);
    const scale = Math.min(1, maxW / perspImg.width);
    canvas.width = Math.round(perspImg.width * scale);
    canvas.height = Math.round(perspImg.height * scale);
    canvas.dataset.scale = String(scale);
    perspPoints = [
      { x: 24, y: 24 },
      { x: canvas.width - 24, y: 24 },
      { x: canvas.width - 24, y: canvas.height - 24 },
      { x: 24, y: canvas.height - 24 },
    ];
    drawPerspCanvas();
    document.getElementById('perspBtns').style.display = 'flex';
    document.getElementById('dropZone').style.display = 'none';

    const start = (e) => {
      const pos = canvasPoint(canvas, e);
      perspDragging = perspPoints.findIndex((p) => Math.hypot(p.x - pos.x, p.y - pos.y) < 22);
      if (perspDragging >= 0) e.preventDefault();
    };
    const move = (e) => {
      if (perspDragging < 0) return;
      e.preventDefault();
      const pos = canvasPoint(canvas, e);
      perspPoints[perspDragging] = {
        x: Math.max(0, Math.min(canvas.width, pos.x)),
        y: Math.max(0, Math.min(canvas.height, pos.y)),
      };
      drawPerspCanvas();
    };
    const end = () => { perspDragging = -1; };
    canvas.onmousedown = start; canvas.onmousemove = move; canvas.onmouseup = end; canvas.onmouseleave = end;
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);
  }

  function drawPerspCanvas() {
    const canvas = document.getElementById('perspCanvas');
    const ctx = canvas.getContext('2d');
    ctx.drawImage(perspImg, 0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(195,7,63,0.9)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    perspPoints.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    perspPoints.forEach((p, i) => {
      ctx.fillStyle = i === perspDragging ? '#10B981' : '#C3073F';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px Inter';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), p.x, p.y);
    });
  }

  async function applyPerspective() {
    if (!perspImg) return;
    const canvas = document.getElementById('perspCanvas');
    const scale = parseFloat(canvas.dataset.scale) || 1;
    const srcPts = perspPoints.map((p) => ({ x: p.x / scale, y: p.y / scale }));
    const dims = I.calcPerspectiveDimensions(srcPts);
    const maxDim = 2200;
    const capScale = Math.min(1, maxDim / Math.max(dims.w, dims.h));
    const dstW = Math.max(1, Math.round(dims.w * capScale));
    const dstH = Math.max(1, Math.round(dims.h * capScale));

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = perspImg.width;
    srcCanvas.height = perspImg.height;
    const sCtx = srcCanvas.getContext('2d');
    sCtx.drawImage(perspImg, 0, 0);
    const srcData = sCtx.getImageData(0, 0, perspImg.width, perspImg.height).data;

    const warped = I.warpPerspectivePixels(srcData, perspImg.width, perspImg.height, srcPts, dstW, dstH);
    const out = document.createElement('canvas');
    out.width = dstW;
    out.height = dstH;
    out.getContext('2d').putImageData(new ImageData(warped, dstW, dstH), 0, 0);

    const blob = await canvasToBlobAsync(out, 'image/jpeg', 0.94);
    const name = Q.replaceExtension(window.selectedFiles[0]?.name || 'document.jpg', '_corrected.jpg');
    downloadFileAndSave(blob, name, 'perspective');
    showBAPreview(perspImg.src, out.toDataURL('image/jpeg', 0.92));
  }

  // ── 2. BEFORE / AFTER SLIDER ────────────────────────────────────────────────
  let baUrlA = '', baUrlB = '';
  T['before-after'] = function (container) {
    baUrlA = ''; baUrlB = '';
    container.innerHTML = `
      <div class="info-box"><h3>👁️ Before / After Compare</h3><p>Upload an original and a processed image to compare pixel-for-pixel with a drag slider.</p></div>
      <div class="controls">
        <div class="control-group"><label>Before (Original)</label><input type="file" id="baFileA" accept="image/*"></div>
        <div class="control-group"><label>After (Processed)</label><input type="file" id="baFileB" accept="image/*"></div>
      </div>
      <div style="margin-bottom:12px"><button class="btn-secondary" id="baSwapBtn" style="display:none">⇄ Swap Before &amp; After</button></div>
      <div id="baPreviewArea"></div>`;
    const loadBoth = () => {
      const a = document.getElementById('baFileA').files[0];
      const b = document.getElementById('baFileB').files[0];
      if (!a || !b) return;
      baUrlA = URL.createObjectURL(a);
      baUrlB = URL.createObjectURL(b);
      document.getElementById('baSwapBtn').style.display = 'inline-flex';
      buildBAWidget(document.getElementById('baPreviewArea'), baUrlA, baUrlB);
    };
    document.getElementById('baFileA').onchange = loadBoth;
    document.getElementById('baFileB').onchange = loadBoth;
    document.getElementById('baSwapBtn').onclick = () => {
      [baUrlA, baUrlB] = [baUrlB, baUrlA];
      buildBAWidget(document.getElementById('baPreviewArea'), baUrlA, baUrlB);
    };
  };

  function showBAPreview(urlA, urlB) {
    const ws = document.getElementById('workspaceContent');
    if (!ws) return;
    let sec = document.getElementById('baPreviewSection');
    if (!sec) {
      sec = document.createElement('div');
      sec.id = 'baPreviewSection';
      ws.appendChild(sec);
    }
    sec.innerHTML = `<div style="margin-top:24px"><h3 style="font-family:Montserrat,sans-serif;margin-bottom:10px;color:var(--text-light)">👁️ Before / After Preview</h3><div id="baInlineMount"></div></div>`;
    buildBAWidget(document.getElementById('baInlineMount'), urlA, urlB);
  }
  window.showBAPreview = showBAPreview;

  function buildBAWidget(mount, urlA, urlB) {
    mount.innerHTML = `
      <div class="ba-container" id="baContainer">
        <img src="${urlA}" id="baImgBefore" alt="Before">
        <div class="ba-after" id="baAfter"><img src="${urlB}" id="baImgAfter" alt="After"></div>
        <div class="ba-divider" id="baDivider"></div>
        <div class="ba-handle" id="baHandle">⇔</div>
        <div class="ba-label ba-label-before">BEFORE</div>
        <div class="ba-label ba-label-after">AFTER</div>
      </div>
      <p style="color:var(--text-dim);font-size:13px;text-align:center">← Drag slider to compare →</p>`;
    const container = mount.querySelector('#baContainer');
    const after = mount.querySelector('#baAfter');
    const divider = mount.querySelector('#baDivider');
    const handle = mount.querySelector('#baHandle');
    const beforeImg = mount.querySelector('#baImgBefore');
    const afterImg = mount.querySelector('#baImgAfter');
    let pct = 50;
    let dragging = false;
    function update(nextPct) {
      pct = Math.max(2, Math.min(98, nextPct));
      after.style.width = `${pct}%`;
      divider.style.left = `${pct}%`;
      handle.style.left = `${pct}%`;
      if (beforeImg.offsetWidth) afterImg.style.width = `${beforeImg.offsetWidth}px`;
    }
    const getPct = (e) => {
      const r = container.getBoundingClientRect();
      const t = e.touches ? e.touches[0] : e;
      return ((t.clientX - r.left) / (r.width || 1)) * 100;
    };
    container.onmousedown = (e) => { dragging = true; update(getPct(e)); };
    container.onmousemove = (e) => { if (dragging) update(getPct(e)); };
    window.addEventListener('mouseup', () => { dragging = false; });
    container.addEventListener('touchstart', (e) => { dragging = true; update(getPct(e)); }, { passive: true });
    container.addEventListener('touchmove', (e) => { if (dragging) update(getPct(e)); }, { passive: true });
    beforeImg.onload = () => update(pct);
    window.addEventListener('resize', () => update(pct));
    setTimeout(() => update(50), 80);
  }

  // ── 3. SIGNATURE PAD → PDF (Undo + Transparent PNG + Working Custom X,Y) ────
  T['signature-pad'] = function (container) {
    let sigColor = '#000000', sigSize = 3, drawing = false;
    const strokes = [];
    let currentStroke = null;
    container.innerHTML = `
      <div class="info-box"><h3>✒️ Draw &amp; Embed Signature</h3><p>Draw smoothly, undo strokes, download transparent/white PNG, or embed into any PDF page (including Custom X,Y).</p></div>
      <div class="sig-toolbar">
        <span style="font-size:13px;color:var(--text-dim);font-weight:600">Ink:</span>
        ${['#000000', '#1a237e', '#880e4f', '#1b5e20', '#C3073F'].map((c, idx) => `<div class="color-swatch${idx === 0 ? ' active' : ''}" data-c="${c}" style="background:${c}"></div>`).join('')}
        <span style="font-size:13px;color:var(--text-dim);font-weight:600;margin-left:8px">Size:</span>
        <input type="range" id="sigBrushSize" min="1" max="10" value="3" style="width:95px">
        <label style="display:flex;align-items:center;gap:6px;font-size:13px;color:var(--text-dim);margin-left:8px">
          <input type="checkbox" id="sigTransparent" checked> Transparent PNG
        </label>
        <div style="margin-left:auto;display:flex;gap:8px">
          <button class="btn-secondary" id="sigUndoBtn">↩ Undo</button>
          <button class="btn-secondary" id="sigClearBtn">🗑 Clear</button>
        </div>
      </div>
      <canvas id="sigCanvas" width="760" height="230"></canvas>
      <div class="controls" style="margin-top:18px">
        <div class="control-group"><label>Embed into PDF (optional)</label><input type="file" id="sigPdfFile" accept=".pdf"></div>
        <div class="control-group"><label>Position on PDF Page</label>
          <select id="sigPosition">
            <option value="bottom-right">Bottom Right</option>
            <option value="bottom-left">Bottom Left</option>
            <option value="bottom-center">Bottom Center</option>
            <option value="top-right">Top Right</option>
            <option value="custom">Custom (X, Y pts)</option>
          </select>
        </div>
        <div class="control-group"><label>Page Number (0 = All Pages)</label><input type="number" id="sigPage" value="1" min="0"></div>
      </div>
      <div class="controls" id="sigCustomCoords" style="display:none">
        <div class="control-group"><label>Custom X (points from left)</label><input type="number" id="sigCustomX" value="380" min="0"></div>
        <div class="control-group"><label>Custom Y (points from bottom)</label><input type="number" id="sigCustomY" value="40" min="0"></div>
      </div>
      <div style="display:flex;gap:12px;flex-wrap:wrap">
        <button class="btn-secondary" id="sigDlPngBtn">💾 Download Signature PNG</button>
        <button class="btn-primary" id="sigEmbedBtn">📄 Embed in PDF</button>
      </div>`;

    const canvas = document.getElementById('sigCanvas');
    const ctx = canvas.getContext('2d');

    function redraw(transparentBg) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!transparentBg) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const s of strokes) {
        if (!s.points.length) continue;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size;
        ctx.beginPath();
        s.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();
      }
    }
    redraw(false);

    container.querySelectorAll('.color-swatch').forEach((el) => {
      el.onclick = () => {
        sigColor = el.dataset.c;
        container.querySelectorAll('.color-swatch').forEach((s) => s.classList.remove('active'));
        el.classList.add('active');
      };
    });
    document.getElementById('sigBrushSize').oninput = (e) => { sigSize = Number(e.target.value); };
    document.getElementById('sigPosition').onchange = (e) => {
      document.getElementById('sigCustomCoords').style.display = e.target.value === 'custom' ? 'grid' : 'none';
    };

    const begin = (e) => {
      drawing = true;
      const pt = canvasPoint(canvas, e);
      currentStroke = { color: sigColor, size: sigSize, points: [pt, { x: pt.x + 0.01, y: pt.y + 0.01 }] };
      strokes.push(currentStroke);
      redraw(false);
    };
    const move = (e) => {
      if (!drawing || !currentStroke) return;
      currentStroke.points.push(canvasPoint(canvas, e));
      redraw(false);
    };
    const end = () => { drawing = false; currentStroke = null; };

    canvas.onmousedown = begin; canvas.onmousemove = move; canvas.onmouseup = end; canvas.onmouseleave = end;
    canvas.addEventListener('touchstart', (e) => { e.preventDefault(); begin(e); }, { passive: false });
    canvas.addEventListener('touchmove', (e) => { e.preventDefault(); move(e); }, { passive: false });
    canvas.addEventListener('touchend', end);

    document.getElementById('sigUndoBtn').onclick = () => { strokes.pop(); redraw(false); };
    document.getElementById('sigClearBtn').onclick = () => { strokes.length = 0; redraw(false); };

    async function exportSigBlob(transparent) {
      redraw(transparent);
      const blob = await canvasToBlobAsync(canvas, 'image/png');
      redraw(false);
      return blob;
    }

    document.getElementById('sigDlPngBtn').onclick = async () => {
      const transparent = document.getElementById('sigTransparent').checked;
      const blob = await exportSigBlob(transparent);
      downloadFileAndSave(blob, 'my_signature.png', 'signature-pad');
    };

    document.getElementById('sigEmbedBtn').onclick = async () => {
      const pdfFile = document.getElementById('sigPdfFile').files[0];
      if (!pdfFile) return showToast('Please upload a PDF file first', 'error');
      const sigBlob = await exportSigBlob(true);
      const sigBytes = await sigBlob.arrayBuffer();
      const pdfBytes = await pdfFile.arrayBuffer();
      const { PDFDocument } = PDFLib;
      const pdfDoc = await PDFDocument.load(pdfBytes);
      const sigImg = await pdfDoc.embedPng(sigBytes);
      const pages = pdfDoc.getPages();
      const pageNum = parseInt(document.getElementById('sigPage').value, 10);
      const targets = pageNum === 0 ? pages : [pages[Math.max(0, Math.min(pages.length - 1, (pageNum || 1) - 1))]];
      const pos = document.getElementById('sigPosition').value;
      const customX = parseFloat(document.getElementById('sigCustomX').value);
      const customY = parseFloat(document.getElementById('sigCustomY').value);
      const { sW, sH } = P.calcSignatureDimensions(canvas.width, canvas.height, 150);

      for (const page of targets) {
        const { width, height } = page.getSize();
        const { x, y } = P.calcSignaturePosition(width, height, sW, sH, pos, customX, customY);
        page.drawImage(sigImg, { x, y, width: sW, height: sH });
      }
      const out = await pdfDoc.save();
      downloadFileAndSave(new Blob([out], { type: 'application/pdf' }), Q.replaceExtension(pdfFile.name, '_signed.pdf'), 'signature-pad');
    };
  };

  // ── 4. PDF PAGE REORDER (Real PDF.js Thumbnails + Rotate/Duplicate/Delete) ──
  T['pdf-reorder'] = function (container) {
    let reorderPages = [], dragSrcIdx = -1, srcPdfDoc = null, srcName = 'document.pdf';
    container.innerHTML = `
      <div class="info-box"><h3>🔀 Drag to Reorder PDF Pages</h3><p>Renders real page thumbnails via PDF.js — drag to reorder, rotate 90°, duplicate, or remove pages.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop PDF here</h3><p>Single PDF document</p><input type="file" id="fileInput" accept=".pdf"></div>
      <div id="reorderArea" style="display:none">
        <div class="page-thumbs" id="pageThumbs"></div>
        <div style="display:flex;gap:12px;margin-top:20px;flex-wrap:wrap">
          <button class="btn-secondary" id="revOrderBtn">⇅ Reverse Order</button>
          <button class="btn-primary" id="exportReorderBtn">📑 Export Reordered PDF</button>
        </div>
      </div>`;

    window.setupFileUpload(async (files) => {
      const file = files[0];
      if (!file) return;
      srcName = file.name;
      const ab = await file.arrayBuffer();
      srcPdfDoc = await PDFLib.PDFDocument.load(ab);
      const count = srcPdfDoc.getPageCount();
      reorderPages = Array.from({ length: count }, (_, i) => ({ pageIdx: i, rotation: 0, thumbUrl: '' }));
      document.getElementById('dropZone').style.display = 'none';
      document.getElementById('reorderArea').style.display = 'block';
      renderThumbs();

      try {
        const pdfJsDoc = await renderPdfDocWithFallback(ab.slice(0));
        for (let i = 1; i <= pdfJsDoc.numPages; i++) {
          const page = await pdfJsDoc.getPage(i);
          const vp = page.getViewport({ scale: 0.45 });
          const c = document.createElement('canvas');
          c.width = vp.width;
          c.height = vp.height;
          await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
          const url = c.toDataURL('image/jpeg', 0.8);
          reorderPages.forEach((p) => { if (p.pageIdx === i - 1) p.thumbUrl = url; });
          renderThumbs();
        }
      } catch {
        // Fallback icons remain if PDF.js worker cannot run
      }
    });

    function renderThumbs() {
      const wrap = document.getElementById('pageThumbs');
      wrap.innerHTML = '';
      reorderPages.forEach((pg, i) => {
        const div = document.createElement('div');
        div.className = 'page-thumb';
        div.draggable = true;
        const preview = pg.thumbUrl
          ? `<img src="${pg.thumbUrl}" style="transform:rotate(${pg.rotation}deg)">`
          : `<div style="width:100%;height:150px;background:var(--surface-subtle);border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:28px">📄</div>`;
        div.innerHTML = `
          ${preview}
          <div class="pg-num">Page ${pg.pageIdx + 1}${pg.rotation ? ` (${pg.rotation}°)` : ''}</div>
          <div class="page-thumb-actions">
            <button class="pg-mini-btn" title="Rotate 90°" data-act="rot">↻</button>
            <button class="pg-mini-btn" title="Duplicate" data-act="dup">⧉</button>
          </div>
          <button class="pg-del" title="Delete page">×</button>`;
        div.querySelector('.pg-del').onclick = (e) => { e.stopPropagation(); reorderPages.splice(i, 1); renderThumbs(); };
        div.querySelector('[data-act="rot"]').onclick = (e) => { e.stopPropagation(); pg.rotation = (pg.rotation + 90) % 360; renderThumbs(); };
        div.querySelector('[data-act="dup"]').onclick = (e) => { e.stopPropagation(); reorderPages.splice(i + 1, 0, { ...pg }); renderThumbs(); };
        div.addEventListener('dragstart', () => { dragSrcIdx = i; div.style.opacity = '.4'; });
        div.addEventListener('dragend', () => { div.style.opacity = '1'; });
        div.addEventListener('dragover', (e) => { e.preventDefault(); div.classList.add('drag-over'); });
        div.addEventListener('dragleave', () => div.classList.remove('drag-over'));
        div.addEventListener('drop', (e) => {
          e.preventDefault();
          div.classList.remove('drag-over');
          if (dragSrcIdx === i || dragSrcIdx < 0) return;
          const moved = reorderPages.splice(dragSrcIdx, 1)[0];
          reorderPages.splice(i, 0, moved);
          renderThumbs();
        });
        wrap.appendChild(div);
      });
    }

    document.getElementById('revOrderBtn').onclick = () => { reorderPages.reverse(); renderThumbs(); };
    document.getElementById('exportReorderBtn').onclick = async () => {
      if (!reorderPages.length || !srcPdfDoc) return showToast('No pages left to export', 'error');
      const newDoc = await PDFLib.PDFDocument.create();
      for (const pg of reorderPages) {
        const [copied] = await newDoc.copyPages(srcPdfDoc, [pg.pageIdx]);
        if (pg.rotation) {
          const cur = copied.getRotation().angle || 0;
          copied.setRotation(PDFLib.degrees((cur + pg.rotation) % 360));
        }
        newDoc.addPage(copied);
      }
      const bytes = await newDoc.save();
      downloadFileAndSave(new Blob([bytes], { type: 'application/pdf' }), Q.replaceExtension(srcName, '_reordered.pdf'), 'pdf-reorder');
    };
  };

  // ── 5. SOCIAL MEDIA RESIZER ─────────────────────────────────────────────────
  const SOCIAL_PRESETS = [
    { name: 'WhatsApp DP', icon: '💬', w: 500, h: 500, platform: 'WhatsApp' },
    { name: 'Instagram Post', icon: '📸', w: 1080, h: 1080, platform: 'Instagram' },
    { name: 'Instagram Story', icon: '📱', w: 1080, h: 1920, platform: 'Instagram' },
    { name: 'Instagram Portrait', icon: '🖼️', w: 1080, h: 1350, platform: 'Instagram' },
    { name: 'Facebook Cover', icon: '👤', w: 851, h: 315, platform: 'Facebook' },
    { name: 'YouTube Thumb', icon: '▶️', w: 1280, h: 720, platform: 'YouTube' },
    { name: 'YouTube Channel', icon: '📺', w: 2560, h: 1440, platform: 'YouTube' },
    { name: 'LinkedIn Banner', icon: '💼', w: 1584, h: 396, platform: 'LinkedIn' },
    { name: 'LinkedIn Post', icon: '🔗', w: 1200, h: 627, platform: 'LinkedIn' },
    { name: 'X / Twitter Header', icon: '🐦', w: 1500, h: 500, platform: 'X' },
    { name: 'X / Twitter Post', icon: '🐦', w: 1200, h: 675, platform: 'X' },
    { name: 'Pinterest Pin', icon: '📌', w: 1000, h: 1500, platform: 'Pinterest' },
    { name: 'Passport India', icon: '🪪', w: 413, h: 531, platform: 'Document' },
  ];

  T['social-resize'] = function (container) {
    const selected = new Set([1, 5]);
    container.innerHTML = `
      <div class="info-box"><h3>📱 One-Click Social Media Pack</h3><p>Upload images → pick presets + Contain/Cover fit mode → download organized ZIP.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop images here</h3><p>JPG, PNG, WebP — multiple files supported</p><input type="file" id="fileInput" accept="image/*" multiple></div>
      <div class="preview-grid" id="previewGrid"></div>
      <div class="controls">
        <div class="control-group"><label>Fit Mode</label><select id="socialFit"><option value="cover">Cover (Fill &amp; Crop Center)</option><option value="contain">Contain (Letterbox Fit)</option></select></div>
        <div class="control-group"><label>Letterbox Background</label><input type="color" id="socialBg" value="#ffffff"></div>
      </div>
      <div class="preset-grid" id="socialPresetGrid"></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn-secondary" id="socialAllBtn">☑ Select All</button>
        <button class="btn-secondary" id="socialNoneBtn">☐ Clear</button>
        <button class="btn-primary" id="processBtn" disabled>📥 Download ZIP</button>
      </div>
      <div class="progress-container" id="progressContainer"><div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div><div class="progress-text" id="progressText"></div></div>`;

    const grid = document.getElementById('socialPresetGrid');
    function renderPresets() {
      grid.innerHTML = SOCIAL_PRESETS.map(
        (p, idx) => `<div class="preset-btn${selected.has(idx) ? ' selected' : ''}" data-idx="${idx}"><div class="preset-icon">${p.icon}</div><span class="preset-name">${p.name}</span><span class="preset-dim">${p.w}×${p.h}</span></div>`
      ).join('');
      grid.querySelectorAll('.preset-btn').forEach((el) => {
        el.onclick = () => {
          const i = Number(el.dataset.idx);
          if (selected.has(i)) selected.delete(i);
          else selected.add(i);
          renderPresets();
        };
      });
    }
    renderPresets();
    document.getElementById('socialAllBtn').onclick = () => { SOCIAL_PRESETS.forEach((_, i) => selected.add(i)); renderPresets(); };
    document.getElementById('socialNoneBtn').onclick = () => { selected.clear(); renderPresets(); };
    window.setupFileUpload();

    document.getElementById('processBtn').onclick = async () => {
      if (!window.selectedFiles.length || !selected.size) return showToast('Select files and at least one preset', 'error');
      showProgress(true);
      const fit = document.getElementById('socialFit').value;
      const bg = document.getElementById('socialBg').value;
      const zip = new JSZip();
      const presets = Array.from(selected).map((i) => SOCIAL_PRESETS[i]);
      let done = 0;
      const total = window.selectedFiles.length * presets.length;
      for (const file of window.selectedFiles) {
        const img = await loadImg(file);
        for (const p of presets) {
          updateProgress((done / total) * 100, `Resizing ${file.name} → ${p.name}...`);
          const c = document.createElement('canvas');
          c.width = p.w; c.height = p.h;
          const ctx = c.getContext('2d');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, p.w, p.h);
          const layout = fit === 'cover' ? I.calcCoverLayout(img.width, img.height, p.w, p.h) : I.calcContainLayout(img.width, img.height, p.w, p.h);
          ctx.drawImage(img, layout.offsetX, layout.offsetY, layout.scaledW, layout.scaledH);
          const blob = await canvasToBlobAsync(c, 'image/jpeg', 0.92);
          const base = file.name.replace(/\.[^/.]+$/, '');
          zip.file(`${p.platform}/${p.name.replace(/[\s/]+/g, '_')}/${base}.jpg`, blob);
          done++;
        }
      }
      updateProgress(100, 'Packaging ZIP...');
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadFileAndSave(zipBlob, 'social_media_pack.zip', 'social-resize');
      showProgress(false);
    };
  };

  // ── 6. COLOR PICKER & PALETTE ───────────────────────────────────────────────
  T['color-picker'] = function (container) {
    let palette = [];
    container.innerHTML = `
      <div class="info-box"><h3>🎨 Color Picker &amp; Palette Extractor</h3><p>Click any pixel on the image to copy HEX/RGB/HSL, or export the auto-extracted palette as CSS or JSON.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop an image</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*"></div>
      <div id="colorPickArea" style="display:none">
        <canvas id="colorPickCanvas"></canvas>
        <div class="result-card" style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
          <div id="pickedSwatch" style="width:62px;height:62px;border-radius:10px;border:2px solid #fff;box-shadow:0 4px 15px rgba(0,0,0,.3)"></div>
          <div>
            <div id="pickedHex" style="font-family:monospace;font-size:22px;font-weight:700">#------</div>
            <div id="pickedRgb" style="font-size:13px;color:var(--text-dim)">Click image to sample pixel</div>
            <div id="pickedHsl" style="font-size:12px;color:var(--text-dim)"></div>
          </div>
        </div>
        <h3 style="font-family:Montserrat,sans-serif;font-size:.95rem;color:var(--text-dim);margin:18px 0 10px;text-transform:uppercase;letter-spacing:1px">Dominant Palette</h3>
        <div id="paletteList"></div>
        <div style="display:flex;gap:12px;margin-top:16px;flex-wrap:wrap">
          <button class="btn-primary" id="exportCssBtn">💾 Export CSS Variables</button>
          <button class="btn-secondary" id="exportJsonBtn">📄 Export JSON</button>
        </div>
      </div>`;

    window.setupFileUpload(async (files) => {
      if (!files[0]) return;
      const img = await loadImg(files[0]);
      const area = document.getElementById('colorPickArea');
      area.style.display = 'block';
      document.getElementById('dropZone').style.display = 'none';
      const canvas = document.getElementById('colorPickCanvas');
      const maxW = Math.min(760, area.offsetWidth || 720);
      const scale = Math.min(1, maxW / img.width);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const sampleAt = (e, copy) => {
        const pt = canvasPoint(canvas, e);
        const x = Math.max(0, Math.min(canvas.width - 1, Math.floor(pt.x)));
        const y = Math.max(0, Math.min(canvas.height - 1, Math.floor(pt.y)));
        const px = ctx.getImageData(x, y, 1, 1).data;
        const hex = C.rgbToHex(px[0], px[1], px[2]);
        const hsl = C.rgbToHsl(px[0], px[1], px[2]);
        document.getElementById('pickedSwatch').style.background = hex;
        document.getElementById('pickedHex').textContent = hex;
        document.getElementById('pickedRgb').textContent = `RGB(${px[0]}, ${px[1]}, ${px[2]})`;
        document.getElementById('pickedHsl').textContent = `HSL(${hsl.h}°, ${hsl.s}%, ${hsl.l}%)`;
        if (copy) {
          navigator.clipboard?.writeText(hex);
          showToast(`Copied ${hex}`);
        }
      };
      canvas.onclick = (e) => sampleAt(e, true);
      canvas.onmousemove = (e) => sampleAt(e, false);

      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      palette = C.extractDominantColorsFromData(data, 8, 20);
      document.getElementById('paletteList').innerHTML = palette
        .map(
          (c) => `
          <div class="palette-swatch" data-hex="${c.hex}">
            <div class="swatch-box" style="background:${c.hex}"></div>
            <div class="swatch-info"><div class="swatch-hex">${c.hex}</div><div class="swatch-rgb">RGB(${c.r}, ${c.g}, ${c.b})</div></div>
            <button class="swatch-copy">Copy</button>
          </div>`
        )
        .join('');
      document.querySelectorAll('.palette-swatch').forEach((row) => {
        row.onclick = () => {
          const hex = row.dataset.hex;
          navigator.clipboard?.writeText(hex);
          showToast(`Copied ${hex}`);
        };
      });
    });

    document.getElementById('exportCssBtn').onclick = () => {
      const css = `:root {\n${palette.map((c, i) => `  --color-${i + 1}: ${c.hex};`).join('\n')}\n}`;
      downloadFileAndSave(new Blob([css], { type: 'text/css' }), 'palette.css', 'color-picker');
    };
    document.getElementById('exportJsonBtn').onclick = () => {
      downloadFileAndSave(new Blob([JSON.stringify(palette, null, 2)], { type: 'application/json' }), 'palette.json', 'color-picker');
    };
  };

  // ── 7. SIGNATURE EXTRACTOR ──────────────────────────────────────────────────
  T['signature-extract'] = function (container) {
    container.innerHTML = `
      <div class="info-box"><h3>✍️ Signature Extraction</h3><p>Isolates ink strokes with anti-aliased edge smoothing and optional dark ink boost.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop signature images</h3><p>JPG, PNG</p><input type="file" id="fileInput" accept="image/*" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Sensitivity</label><select id="signatureSensitivity"><option value="low">Low (Crisp Dark Ink)</option><option value="medium" selected>Medium (Balanced)</option><option value="high">High (Faint Ink)</option></select></div>
        <div class="control-group"><label>Output Format</label><select id="signatureFormat"><option value="png">PNG (Transparent)</option><option value="jpg-white">JPG (White BG)</option></select></div>
        <div class="control-group"><label>Boost Ink Contrast</label><input type="checkbox" id="sigInkBoost" checked></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <div class="progress-container" id="progressContainer"><div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div><div class="progress-text" id="progressText"></div></div>
      <button class="btn-primary" id="processBtn" disabled>✍️ Extract Signatures</button>`;
    window.setupFileUpload();
    document.getElementById('processBtn').onclick = async () => {
      const sens = document.getElementById('signatureSensitivity').value;
      const fmt = document.getElementById('signatureFormat').value;
      const boost = document.getElementById('sigInkBoost').checked;
      const threshold = C.getSignatureThreshold(sens);
      showProgress(true);
      for (let i = 0; i < window.selectedFiles.length; i++) {
        const file = window.selectedFiles[i];
        updateProgress((i / window.selectedFiles.length) * 100, `Extracting ${file.name}...`);
        const img = await loadImg(file);
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const id = ctx.getImageData(0, 0, c.width, c.height);
        C.extractSignaturePixels(id.data, threshold, fmt === 'png', boost);
        ctx.putImageData(id, 0, 0);
        const blob = await canvasToBlobAsync(c, fmt === 'png' ? 'image/png' : 'image/jpeg', 0.95);
        downloadFileAndSave(blob, Q.replaceExtension(file.name, `_signature.${fmt === 'png' ? 'png' : 'jpg'}`), 'signature-extract');
      }
      updateProgress(100, 'Done!');
      setTimeout(() => showProgress(false), 1200);
    };
  };

  // ── 8. BATCH PDF WATERMARK (Fixed Angle & Centered Text) ────────────────────
  T['batch-pdf-watermark'] = function (container) {
    container.innerHTML = `
      <div class="info-box"><h3>💼 Batch PDF Watermark</h3><p>Stamp AUDITED, PAID, CONFIDENTIAL, or custom centered stamps across every page of multiple PDFs.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop PDF files here</h3><p>Multiple PDFs allowed</p><input type="file" id="fileInput" accept=".pdf" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Preset</label><select id="watermarkPreset"><option>AUDITED</option><option>PAID</option><option>CONFIDENTIAL</option><option>DRAFT</option><option>COPY</option><option value="custom">Custom</option></select></div>
        <div class="control-group"><label>Stamp Text</label><input type="text" id="watermarkText" value="AUDITED" disabled></div>
        <div class="control-group"><label>Position</label><select id="pdfWatermarkPosition"><option value="diagonal">Diagonal Center</option><option value="top">Top Center</option><option value="bottom">Bottom Center</option></select></div>
        <div class="control-group"><label>Opacity (%)</label><input type="range" id="pdfWatermarkOpacity" min="10" max="80" value="30"><span class="slider-value" id="pdfWmOpVal">30%</span></div>
        <div class="control-group"><label>Color</label><select id="watermarkColor"><option value="red">Red</option><option value="blue">Blue</option><option value="gray">Gray</option><option value="black">Black</option></select></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <div class="progress-container" id="progressContainer"><div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div><div class="progress-text" id="progressText"></div></div>
      <button class="btn-primary" id="processBtn" disabled>📋 Apply Watermarks</button>`;

    document.getElementById('watermarkPreset').onchange = (e) => {
      const t = document.getElementById('watermarkText');
      if (e.target.value !== 'custom') { t.value = e.target.value; t.disabled = true; }
      else { t.disabled = false; t.focus(); }
    };
    document.getElementById('pdfWatermarkOpacity').oninput = (e) => {
      document.getElementById('pdfWmOpVal').textContent = `${e.target.value}%`;
    };
    window.setupFileUpload();

    document.getElementById('processBtn').onclick = async () => {
      const text = document.getElementById('watermarkText').value.trim() || 'STAMP';
      const pos = document.getElementById('pdfWatermarkPosition').value;
      const opacity = parseInt(document.getElementById('pdfWatermarkOpacity').value, 10) / 100;
      const colorName = document.getElementById('watermarkColor').value;
      const { PDFDocument, rgb, degrees, StandardFonts } = PDFLib;
      const colors = { red: rgb(0.8, 0.05, 0.05), blue: rgb(0.05, 0.2, 0.8), gray: rgb(0.45, 0.45, 0.45), black: rgb(0, 0, 0) };
      showProgress(true);
      for (let i = 0; i < window.selectedFiles.length; i++) {
        const f = window.selectedFiles[i];
        updateProgress((i / window.selectedFiles.length) * 100, `Watermarking ${f.name}...`);
        const doc = await PDFDocument.load(await f.arrayBuffer());
        const font = await doc.embedFont(StandardFonts.HelveticaBold);
        for (const page of doc.getPages()) {
          const { width, height } = page.getSize();
          const fontSize = P.calcPdfWatermarkFontSize(width, height, 0.12);
          const angleDeg = P.calcPdfWatermarkAngle(pos);
          const textW = font.widthOfTextAtSize(text, fontSize);
          const { x, y } = P.calcPdfWatermarkPosition(width, height, pos, textW, fontSize, angleDeg);
          page.drawText(text, {
            x, y, size: fontSize, font, color: colors[colorName], opacity,
            rotate: degrees(angleDeg),
          });
        }
        const bytes = await doc.save();
        downloadFileAndSave(new Blob([bytes], { type: 'application/pdf' }), Q.replaceExtension(f.name, '_watermarked.pdf'), 'batch-pdf-watermark');
      }
      updateProgress(100, 'Done!');
      setTimeout(() => showProgress(false), 1200);
    };
  };

  // ── 9. DPI CONTROLLER (Genuine JFIF APP0 & PNG pHYs Headers) ────────────────
  T['dpi-control'] = function (container) {
    container.innerHTML = `
      <div class="warning-box"><h3>⚠️ True DPI Metadata for GST &amp; Govt Portals</h3><p>Writes authentic JFIF APP0 (JPEG) or pHYs (PNG) DPI tags into the exported image binary so portals &amp; print tools read 200/300/600 DPI.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop images here</h3><p>JPG, PNG</p><input type="file" id="fileInput" accept="image/*" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Target DPI</label><select id="targetDPI"><option value="72">72 DPI (Screen)</option><option value="150">150 DPI (Medium)</option><option value="200">200 DPI (GST Portal)</option><option value="300" selected>300 DPI (High / Tax)</option><option value="600">600 DPI (Print)</option></select></div>
        <div class="control-group"><label>Pixel Scaling</label><select id="dpiResize"><option value="none">Keep Original Pixels (Update DPI Tag)</option><option value="scale">Scale Pixels from 96 DPI</option></select></div>
        <div class="control-group"><label>Output Format</label><select id="dpiFormat"><option value="jpeg">JPEG (JFIF APP0)</option><option value="png">PNG (pHYs Chunk)</option></select></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <div id="dpiSummary"></div>
      <button class="btn-primary" id="processBtn" disabled>🔬 Set True DPI</button>`;
    window.setupFileUpload();
    document.getElementById('processBtn').onclick = async () => {
      const dpi = parseInt(document.getElementById('targetDPI').value, 10);
      const resize = document.getElementById('dpiResize').value;
      const fmt = document.getElementById('dpiFormat').value;
      const rows = [];
      for (const file of window.selectedFiles) {
        const img = await loadImg(file);
        const dims = resize === 'scale' ? I.calcDPIScale(img.width, img.height, dpi, 96) : { w: img.width, h: img.height };
        const c = document.createElement('canvas');
        c.width = dims.w; c.height = dims.h;
        c.getContext('2d').drawImage(img, 0, 0, dims.w, dims.h);
        const rawBlob = await canvasToBlobAsync(c, `image/${fmt}`, 0.95);
        const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
        const taggedBytes = fmt === 'png' ? I.setPngDpi(rawBytes, dpi) : I.setJpegDpi(rawBytes, dpi);
        const finalBlob = new Blob([taggedBytes], { type: `image/${fmt}` });
        const ext = fmt === 'png' ? 'png' : 'jpg';
        downloadFileAndSave(finalBlob, Q.replaceExtension(file.name, `_${dpi}dpi.${ext}`), 'dpi-control');
        const phys = I.calcPhysicalSize(dims.w, dims.h, dpi);
        rows.push(`<tr><td>${escapeHtml(file.name)}</td><td>${dims.w}×${dims.h} px</td><td>${dpi} DPI</td><td>${phys.inchesW}" × ${phys.inchesH}" (${phys.cmW}×${phys.cmH} cm)</td></tr>`);
      }
      document.getElementById('dpiSummary').innerHTML = `<div class="result-card"><table class="data-table"><thead><tr><th>File</th><th>Dimensions</th><th>Embedded DPI</th><th>Print Size</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
    };
  };

  // ── 10. INVOICE SCANNER ─────────────────────────────────────────────────────
  T['invoice-scanner'] = function (container) {
    container.innerHTML = `
      <div class="info-box"><h3>📄 Tally-Ready Receipt Optimizer</h3><p>Enhances receipt legibility and compiles multiple bills into a compact A4 or original-ratio PDF.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop receipt photos</h3><p>JPG, PNG — multiple pages merged</p><input type="file" id="fileInput" accept="image/*" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Enhancement</label><select id="enhancementLevel"><option value="light">Light</option><option value="medium" selected>Medium</option><option value="strong">Strong</option><option value="bw">B&amp;W Document Threshold</option></select></div>
        <div class="control-group"><label>Output Mode</label><select id="invoiceOutputMode"><option value="grayscale">Grayscale</option><option value="color">Color</option></select></div>
        <div class="control-group"><label>PDF Page Fit</label><select id="invoicePageSize"><option value="a4">A4 Fit</option><option value="auto">Original Size</option></select></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <button class="btn-primary" id="processBtn" disabled>📄 Create Optimized PDF</button>`;
    window.setupFileUpload();
    document.getElementById('processBtn').onclick = async () => {
      const enh = document.getElementById('enhancementLevel').value;
      const mode = document.getElementById('invoiceOutputMode').value;
      const pageSize = document.getElementById('invoicePageSize').value;
      const pdfDoc = await PDFLib.PDFDocument.create();
      const contrast = { light: 1.25, medium: 1.55, strong: 2.0, bw: 2.6 }[enh] || 1.5;

      for (const file of window.selectedFiles) {
        const img = await loadImg(file);
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const id = ctx.getImageData(0, 0, c.width, c.height);
        const d = id.data;
        for (let i = 0; i < d.length; i += 4) {
          let r = d[i], g = d[i + 1], b = d[i + 2];
          if (mode === 'grayscale' || enh === 'bw') {
            r = g = b = C.toGrayscaleLuminance(r, g, b);
          }
          if (enh === 'bw') {
            const v = r > 145 ? 255 : 0;
            d[i] = d[i + 1] = d[i + 2] = v;
          } else {
            d[i] = C.applyContrast(r, contrast);
            d[i + 1] = C.applyContrast(g, contrast);
            d[i + 2] = C.applyContrast(b, contrast);
          }
        }
        ctx.putImageData(id, 0, 0);
        const jpgBlob = await canvasToBlobAsync(c, 'image/jpeg', 0.82);
        const embedded = await pdfDoc.embedJpg(await jpgBlob.arrayBuffer());
        const lay = P.calcPdfImageLayout(embedded.width, embedded.height, pageSize);
        const page = pdfDoc.addPage([lay.pageW, lay.pageH]);
        page.drawImage(embedded, { x: lay.x, y: lay.y, width: lay.drawW, height: lay.drawH });
      }
      const bytes = await pdfDoc.save({ useObjectStreams: true });
      downloadFileAndSave(new Blob([bytes], { type: 'application/pdf' }), 'optimized_receipts.pdf', 'invoice-scanner');
    };
  };

  // ── 11. INTERACTIVE CROP (Scaled + Touch + Dimension Readout) ───────────────
  T['interactive-crop'] = function (container) {
    let cropImg = null, scale = 1, sx = 0, sy = 0, ex = 0, ey = 0, cropping = false, ar = null;
    container.innerHTML = `
      <div class="info-box"><h3>✂️ Precision Crop</h3><p>Click or touch-drag to select exact crop region. Supports aspect locks and pixel readout.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop image here</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*"></div>
      <div class="controls">
        <div class="control-group"><label>Aspect Ratio</label><select id="cropAspectRatio"><option value="free">Free</option><option value="1:1">1:1 Square</option><option value="4:3">4:3</option><option value="16:9">16:9</option><option value="4:5">4:5 Portrait</option><option value="passport-india">Passport India (35×45)</option></select></div>
        <div class="control-group"><label>Output Format</label><select id="cropFormat"><option value="jpeg">JPG</option><option value="png">PNG</option></select></div>
      </div>
      <p id="cropReadout" style="text-align:center;color:var(--text-dim);font-size:.85rem;margin-bottom:10px;display:none">Selection: 0 × 0 px</p>
      <canvas id="cropCanvas" style="display:none"></canvas>
      <div style="display:none;gap:10px;margin-top:16px" id="cropControls">
        <button class="btn-secondary" id="cropResetBtn">🔄 Reset</button>
        <button class="btn-primary" id="cropApplyBtn">✂️ Apply Crop</button>
      </div>`;

    document.getElementById('cropAspectRatio').onchange = (e) => { ar = I.calcAspectRatio(e.target.value); };
    const canvas = document.getElementById('cropCanvas');
    const ctx = canvas.getContext('2d');

    function drawOverlay() {
      if (!cropImg) return;
      ctx.drawImage(cropImg, 0, 0, canvas.width, canvas.height);
      const x = Math.min(sx, ex), y = Math.min(sy, ey), w = Math.abs(ex - sx), h = Math.abs(ey - sy);
      if (w > 2 && h > 2) {
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        ctx.fillRect(0, 0, canvas.width, y);
        ctx.fillRect(0, y, x, h);
        ctx.fillRect(x + w, y, canvas.width - (x + w), h);
        ctx.fillRect(0, y + h, canvas.width, canvas.height - (y + h));
        ctx.strokeStyle = '#C3073F';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, w, h);
      }
      const reg = I.calcCropRegion(sx, sy, ex, ey, scale);
      document.getElementById('cropReadout').textContent = `Selection: ${Math.round(reg.w)} × ${Math.round(reg.h)} px`;
    }

    window.setupFileUpload(async (files) => {
      if (!files[0]) return;
      cropImg = await loadImg(files[0]);
      scale = Math.min(1, 760 / cropImg.width);
      canvas.width = Math.round(cropImg.width * scale);
      canvas.height = Math.round(cropImg.height * scale);
      canvas.style.display = 'block';
      document.getElementById('dropZone').style.display = 'none';
      document.getElementById('cropControls').style.display = 'flex';
      document.getElementById('cropReadout').style.display = 'block';
      sx = 0; sy = 0; ex = canvas.width; ey = canvas.height;
      drawOverlay();

      const start = (e) => { const p = canvasPoint(canvas, e); sx = p.x; sy = p.y; ex = p.x; ey = p.y; cropping = true; };
      const move = (e) => {
        if (!cropping) return;
        const p = canvasPoint(canvas, e);
        ex = Math.max(0, Math.min(canvas.width, p.x));
        ey = Math.max(0, Math.min(canvas.height, ar ? I.calcAspectConstrainedEndY(sy, ex, sx, p.y, ar) : p.y));
        drawOverlay();
      };
      const end = () => { cropping = false; };
      canvas.onmousedown = start; canvas.onmousemove = move; canvas.onmouseup = end; canvas.onmouseleave = end;
      canvas.addEventListener('touchstart', (e) => { e.preventDefault(); start(e); }, { passive: false });
      canvas.addEventListener('touchmove', (e) => { e.preventDefault(); move(e); }, { passive: false });
      canvas.addEventListener('touchend', end);
    });

    document.getElementById('cropResetBtn').onclick = () => { sx = 0; sy = 0; ex = canvas.width; ey = canvas.height; drawOverlay(); };
    document.getElementById('cropApplyBtn').onclick = async () => {
      if (!cropImg) return;
      const r = I.calcCropRegion(sx, sy, ex, ey, scale);
      if (r.w < 4 || r.h < 4) return showToast('Drag to select a valid crop area', 'error');
      const out = document.createElement('canvas');
      out.width = Math.round(r.w); out.height = Math.round(r.h);
      out.getContext('2d').drawImage(cropImg, r.x, r.y, r.w, r.h, 0, 0, out.width, out.height);
      const fmt = document.getElementById('cropFormat').value;
      const blob = await canvasToBlobAsync(out, `image/${fmt}`, 0.94);
      downloadFileAndSave(blob, Q.replaceExtension(window.selectedFiles[0]?.name || 'image.jpg', `_cropped.${fmt === 'png' ? 'png' : 'jpg'}`), 'interactive-crop');
      showBAPreview(cropImg.src, out.toDataURL(`image/${fmt}`, 0.94));
    };
  };

  // ── 12. BATCH ZIP EXPORT ────────────────────────────────────────────────────
  T['zip-export'] = function (container) {
    container.innerHTML = `
      <div class="info-box"><h3>🗜️ Batch ZIP Export</h3><p>Run a uniform batch operation across dozens of images and bundle all outputs in one ZIP.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop images here</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Operation</label><select id="zipOperation"><option value="compress">Compress (JPG)</option><option value="resize">Max Width 1920px</option><option value="png">Convert to PNG</option><option value="webp">Convert to WebP</option><option value="strip">Strip EXIF Metadata</option></select></div>
        <div class="control-group"><label>Quality (%)</label><input type="range" id="zipQuality" min="20" max="100" value="78"><span class="slider-value" id="zipQV">78%</span></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <div class="progress-container" id="progressContainer"><div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div><div class="progress-text" id="progressText"></div></div>
      <button class="btn-primary" id="processBtn" disabled>🗜️ Process &amp; Download ZIP</button>`;
    document.getElementById('zipQuality').oninput = (e) => { document.getElementById('zipQV').textContent = `${e.target.value}%`; };
    window.setupFileUpload();
    document.getElementById('processBtn').onclick = async () => {
      const op = document.getElementById('zipOperation').value;
      const q = parseInt(document.getElementById('zipQuality').value, 10) / 100;
      const zip = new JSZip();
      showProgress(true);
      for (let i = 0; i < window.selectedFiles.length; i++) {
        const f = window.selectedFiles[i];
        updateProgress((i / window.selectedFiles.length) * 100, `Processing ${f.name}...`);
        const img = await loadImg(f);
        const c = document.createElement('canvas');
        let w = img.width, h = img.height;
        if (op === 'resize' && w > 1920) { h = Math.round(h * (1920 / w)); w = 1920; }
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        const mime = op === 'png' ? 'image/png' : op === 'webp' ? 'image/webp' : 'image/jpeg';
        const ext = op === 'png' ? '.png' : op === 'webp' ? '.webp' : '.jpg';
        const blob = await canvasToBlobAsync(c, mime, q);
        zip.file(Q.replaceExtension(f.name, ext), blob);
      }
      updateProgress(100, 'Generating ZIP...');
      const zBlob = await zip.generateAsync({ type: 'blob' });
      downloadFileAndSave(zBlob, 'batch_processed.zip', 'zip-export');
      showProgress(false);
    };
  };

  // ── 13. SMART COMPRESS (Images + Target KB + PDF Optimization) ──────────────
  T['compress'] = function (container) {
    container.innerHTML = `
      <div class="info-box"><h3>⚡ Smart Image &amp; PDF Compressor</h3><p>Compress images by Quality % OR target exact KB size via binary search. Also optimizes PDF object streams or re-samples PDF pages.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop Images or PDFs</h3><p>JPG, PNG, WebP, or PDF</p><input type="file" id="fileInput" accept="image/*,.pdf" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Image Mode</label><select id="compMode"><option value="quality">Manual Quality %</option><option value="target-kb">Target Max Size (KB)</option></select></div>
        <div class="control-group" id="compQualityGroup"><label>Quality (%)</label><input type="range" id="quality" min="10" max="100" value="75"><span class="slider-value" id="qualityValue">75%</span></div>
        <div class="control-group" id="compTargetGroup" style="display:none"><label>Target Size (KB)</label><input type="number" id="targetKB" value="150" min="10" max="10240"></div>
        <div class="control-group"><label>PDF Mode</label><select id="pdfCompMode"><option value="streams">Lossless Stream Re-pack</option><option value="raster">Rasterize Pages (120 DPI Compact)</option></select></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <div id="compResults"></div>
      <button class="btn-primary" id="processBtn" disabled>⚡ Compress Files</button>`;

    document.getElementById('quality').oninput = (e) => { document.getElementById('qualityValue').textContent = `${e.target.value}%`; };
    document.getElementById('compMode').onchange = (e) => {
      const kb = e.target.value === 'target-kb';
      document.getElementById('compQualityGroup').style.display = kb ? 'none' : 'block';
      document.getElementById('compTargetGroup').style.display = kb ? 'block' : 'none';
    };
    window.setupFileUpload();

    async function compressImageToTargetKB(img, maxBytes) {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      let lo = 0.08, hi = 0.96, bestBlob = await canvasToBlobAsync(c, 'image/jpeg', 0.5);
      for (let iter = 0; iter < 8; iter++) {
        const mid = (lo + hi) / 2;
        const b = await canvasToBlobAsync(c, 'image/jpeg', mid);
        bestBlob = b;
        if (b.size > maxBytes) hi = mid;
        else lo = mid;
      }
      if (bestBlob.size > maxBytes) {
        bestBlob = await canvasToBlobAsync(c, 'image/jpeg', lo);
      }
      return bestBlob;
    }

    document.getElementById('processBtn').onclick = async () => {
      const mode = document.getElementById('compMode').value;
      const q = parseInt(document.getElementById('quality').value, 10) / 100;
      const targetBytes = Math.max(10, parseInt(document.getElementById('targetKB').value, 10) || 150) * 1024;
      const pdfMode = document.getElementById('pdfCompMode').value;
      const rows = [];

      for (const file of window.selectedFiles) {
        let outBlob, outName;
        if (file.name.toLowerCase().endsWith('.pdf')) {
          const ab = await file.arrayBuffer();
          if (pdfMode === 'raster' && typeof pdfjsLib !== 'undefined') {
            const pdfJs = await renderPdfDocWithFallback(ab.slice(0));
            const outDoc = await PDFLib.PDFDocument.create();
            for (let p = 1; p <= pdfJs.numPages; p++) {
              const page = await pdfJs.getPage(p);
              const vp = page.getViewport({ scale: 120 / 72 });
              const c = document.createElement('canvas');
              c.width = vp.width; c.height = vp.height;
              await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
              const jb = await canvasToBlobAsync(c, 'image/jpeg', 0.72);
              const emb = await outDoc.embedJpg(await jb.arrayBuffer());
              const np = outDoc.addPage([emb.width * 0.6, emb.height * 0.6]);
              np.drawImage(emb, { x: 0, y: 0, width: np.getWidth(), height: np.getHeight() });
            }
            outBlob = new Blob([await outDoc.save({ useObjectStreams: true })], { type: 'application/pdf' });
          } else {
            const doc = await PDFLib.PDFDocument.load(ab);
            outBlob = new Blob([await doc.save({ useObjectStreams: true })], { type: 'application/pdf' });
          }
          outName = Q.replaceExtension(file.name, '_compressed.pdf');
        } else {
          const img = await loadImg(file);
          if (mode === 'target-kb') {
            outBlob = await compressImageToTargetKB(img, targetBytes);
          } else {
            const c = document.createElement('canvas');
            c.width = img.width; c.height = img.height;
            c.getContext('2d').drawImage(img, 0, 0);
            outBlob = await canvasToBlobAsync(c, 'image/jpeg', q);
          }
          outName = Q.replaceExtension(file.name, '_compressed.jpg');
        }
        downloadFileAndSave(outBlob, outName, 'compress');
        const savedPct = Math.round(((file.size - outBlob.size) / Math.max(1, file.size)) * 100);
        rows.push(`<tr><td>${escapeHtml(file.name)}</td><td>${Q.formatBytes(file.size)}</td><td>${Q.formatBytes(outBlob.size)}</td><td><strong>${savedPct}%</strong></td></tr>`);
      }
      document.getElementById('compResults').innerHTML = `<div class="result-card"><table class="data-table"><thead><tr><th>File</th><th>Original</th><th>Compressed</th><th>Saved</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
    };
  };

  // ── 14. IMAGE RESIZER (Aspect Lock + % Presets) ─────────────────────────────
  T['resize'] = function (container) {
    let origAR = 16 / 9;
    container.innerHTML = `
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop images here</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Width (px)</label><input type="number" id="resizeWidth" value="1920" min="1"></div>
        <div class="control-group"><label>Height (px)</label><input type="number" id="resizeHeight" value="1080" min="1"></div>
        <div class="control-group"><label>Preset</label><select id="resizePreset"><option value="">Custom</option><option value="1920x1080">1920×1080 FHD</option><option value="3840x2160">3840×2160 4K</option><option value="1280x720">1280×720 HD</option><option value="1080x1080">1080×1080 Square</option></select></div>
        <div class="control-group"><label>Lock Aspect Ratio</label><input type="checkbox" id="resizeLockAR" checked></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <button class="btn-primary" id="processBtn" disabled>📐 Resize Images</button>`;

    const wEl = document.getElementById('resizeWidth');
    const hEl = document.getElementById('resizeHeight');
    const lockEl = document.getElementById('resizeLockAR');
    wEl.oninput = () => { if (lockEl.checked && Number(wEl.value)) hEl.value = Math.max(1, Math.round(Number(wEl.value) / origAR)); };
    hEl.oninput = () => { if (lockEl.checked && Number(hEl.value)) wEl.value = Math.max(1, Math.round(Number(hEl.value) * origAR)); };
    document.getElementById('resizePreset').onchange = (e) => {
      if (!e.target.value) return;
      const { w, h } = I.parseResizePreset(e.target.value);
      wEl.value = w; hEl.value = h;
    };
    window.setupFileUpload(async (files) => {
      if (files[0] && files[0].type.startsWith('image/')) {
        const img = await loadImg(files[0]);
        origAR = img.width / Math.max(1, img.height);
        wEl.value = img.width; hEl.value = img.height;
      }
    });
    document.getElementById('processBtn').onclick = async () => {
      const w = parseInt(wEl.value, 10), h = parseInt(hEl.value, 10);
      for (const file of window.selectedFiles) {
        const img = await loadImg(file);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        const blob = await canvasToBlobAsync(c, 'image/jpeg', 0.93);
        downloadFileAndSave(blob, Q.replaceExtension(file.name, `_${w}x${h}.jpg`), 'resize');
      }
    };
  };

  // ── 15. FORMAT CONVERTER ────────────────────────────────────────────────────
  T['convert'] = function (container) {
    container.innerHTML = `
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop images here</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Convert To</label><select id="convertFormat"><option value="jpeg">JPG</option><option value="png">PNG</option><option value="webp">WebP</option></select></div>
        <div class="control-group"><label>Quality (%)</label><input type="range" id="convertQuality" min="10" max="100" value="92"><span class="slider-value" id="convertQV">92%</span></div>
        <div class="control-group"><label>BG Fill (for JPG)</label><input type="color" id="convertBg" value="#ffffff"></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <button class="btn-primary" id="processBtn" disabled>🔁 Convert</button>`;
    document.getElementById('convertQuality').oninput = (e) => { document.getElementById('convertQV').textContent = `${e.target.value}%`; };
    window.setupFileUpload();
    document.getElementById('processBtn').onclick = async () => {
      const fmt = document.getElementById('convertFormat').value;
      const q = parseInt(document.getElementById('convertQuality').value, 10) / 100;
      const bg = document.getElementById('convertBg').value;
      for (const file of window.selectedFiles) {
        const img = await loadImg(file);
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d');
        if (fmt === 'jpeg') { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0);
        const blob = await canvasToBlobAsync(c, `image/${fmt}`, q);
        downloadFileAndSave(blob, Q.replaceExtension(file.name, `.${fmt === 'jpeg' ? 'jpg' : fmt}`), 'convert');
      }
    };
  };

  // ── 16. PDF IMAGE SUITE (Images → PDF AND PDF → Images!) ───────────────────
  T['pdf-merge'] = function (container) {
    container.innerHTML = `
      <div class="controls"><div class="control-group"><label>Operation</label><select id="pdfOp"><option value="images-to-pdf">Images → PDF</option><option value="pdf-to-images">Split PDF → Images (ZIP)</option></select></div></div>
      <div id="pdfSuiteMount"></div>`;

    function renderOp() {
      const op = document.getElementById('pdfOp').value;
      const m = document.getElementById('pdfSuiteMount');
      if (op === 'images-to-pdf') {
        m.innerHTML = `
          <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop images here (order preserved)</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*" multiple></div>
          <div class="controls"><div class="control-group"><label>Page Size</label><select id="pdfPageSize"><option value="auto">Auto (Image Size)</option><option value="a4">A4</option><option value="letter">Letter</option></select></div></div>
          <div class="preview-grid" id="previewGrid"></div>
          <button class="btn-primary" id="processBtn" disabled>📑 Create PDF</button>`;
        window.setupFileUpload();
        document.getElementById('processBtn').onclick = async () => {
          const doc = await PDFLib.PDFDocument.create();
          const pageSize = document.getElementById('pdfPageSize').value;
          for (const f of window.selectedFiles) {
            const img = await loadImg(f);
            const c = document.createElement('canvas');
            c.width = img.width; c.height = img.height;
            c.getContext('2d').drawImage(img, 0, 0);
            const isPng = f.type === 'image/png';
            const blob = await canvasToBlobAsync(c, isPng ? 'image/png' : 'image/jpeg', 0.92);
            const ab = await blob.arrayBuffer();
            const emb = isPng ? await doc.embedPng(ab) : await doc.embedJpg(ab);
            const lay = P.calcPdfImageLayout(emb.width, emb.height, pageSize);
            const page = doc.addPage([lay.pageW, lay.pageH]);
            page.drawImage(emb, { x: lay.x, y: lay.y, width: lay.drawW, height: lay.drawH });
          }
          const bytes = await doc.save();
          downloadFileAndSave(new Blob([bytes], { type: 'application/pdf' }), 'images_merged.pdf', 'pdf-merge');
        };
      } else {
        m.innerHTML = `
          <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📄</div><h3>Drop a PDF to export pages as images</h3><p>Single PDF file</p><input type="file" id="fileInput" accept=".pdf"></div>
          <div class="controls">
            <div class="control-group"><label>Format</label><select id="splitImgFmt"><option value="png">PNG</option><option value="jpeg">JPG</option></select></div>
            <div class="control-group"><label>Render Scale</label><select id="splitImgScale"><option value="1.5">1.5x Standard</option><option value="2" selected>2x High</option><option value="3">3x Ultra</option></select></div>
          </div>
          <div class="preview-grid" id="previewGrid"></div>
          <button class="btn-primary" id="processBtn" disabled>🖼️ Export Pages ZIP</button>`;
        window.setupFileUpload();
        document.getElementById('processBtn').onclick = async () => {
          const file = window.selectedFiles[0];
          if (!file) return;
          const fmt = document.getElementById('splitImgFmt').value;
          const scale = parseFloat(document.getElementById('splitImgScale').value);
          const pdfJs = await renderPdfDocWithFallback(await file.arrayBuffer());
          const zip = new JSZip();
          for (let p = 1; p <= pdfJs.numPages; p++) {
            const page = await pdfJs.getPage(p);
            const vp = page.getViewport({ scale });
            const c = document.createElement('canvas');
            c.width = vp.width; c.height = vp.height;
            await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
            const blob = await canvasToBlobAsync(c, `image/${fmt}`, 0.93);
            zip.file(`page_${String(p).padStart(3, '0')}.${fmt === 'jpeg' ? 'jpg' : 'png'}`, blob);
          }
          const zBlob = await zip.generateAsync({ type: 'blob' });
          downloadFileAndSave(zBlob, Q.replaceExtension(file.name, '_pages.zip'), 'pdf-merge');
        };
      }
    }
    document.getElementById('pdfOp').onchange = () => { window.selectedFiles = []; renderOp(); };
    renderOp();
  };

  // ── 17. IMAGE WATERMARK (Text OR Logo Image + Tiled Mode) ───────────────────
  T['watermark'] = function (container) {
    let logoImg = null;
    container.innerHTML = `
      <div class="info-box"><h3>©️ Text or Logo Watermark</h3><p>Protect photos with custom text OR an uploaded transparent logo image (corners, center, or tiled grid).</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop target images</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Watermark Type</label><select id="wmType"><option value="text">Text Watermark</option><option value="image">Image / Logo Watermark</option></select></div>
        <div class="control-group" id="wmTextWrap"><label>Text</label><input type="text" id="watermarkText" value="© MM Creatives 2026"></div>
        <div class="control-group" id="wmColorWrap"><label>Text Color</label><input type="color" id="wmColor" value="#ffffff"></div>
        <div class="control-group" id="wmLogoWrap" style="display:none"><label>Logo Image (PNG/JPG)</label><input type="file" id="wmLogoFile" accept="image/*"></div>
        <div class="control-group"><label>Position</label><select id="watermarkPosition"><option value="bottom-right">Bottom Right</option><option value="bottom-left">Bottom Left</option><option value="top-right">Top Right</option><option value="top-left">Top Left</option><option value="center">Center</option><option value="tile">Tiled Grid</option></select></div>
        <div class="control-group"><label>Opacity (%)</label><input type="range" id="watermarkOpacity" min="10" max="100" value="55"><span class="slider-value" id="wmOV">55%</span></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <button class="btn-primary" id="processBtn" disabled>©️ Apply Watermark</button>`;

    document.getElementById('wmType').onchange = (e) => {
      const isImg = e.target.value === 'image';
      document.getElementById('wmTextWrap').style.display = isImg ? 'none' : 'block';
      document.getElementById('wmColorWrap').style.display = isImg ? 'none' : 'block';
      document.getElementById('wmLogoWrap').style.display = isImg ? 'block' : 'none';
    };
    document.getElementById('wmLogoFile').onchange = async (e) => {
      if (e.target.files[0]) logoImg = await loadImg(e.target.files[0]);
    };
    document.getElementById('watermarkOpacity').oninput = (e) => { document.getElementById('wmOV').textContent = `${e.target.value}%`; };
    window.setupFileUpload();

    document.getElementById('processBtn').onclick = async () => {
      const type = document.getElementById('wmType').value;
      if (type === 'image' && !logoImg) return showToast('Upload a logo image first', 'error');
      const text = document.getElementById('watermarkText').value;
      const color = document.getElementById('wmColor').value;
      const pos = document.getElementById('watermarkPosition').value;
      const opacity = parseInt(document.getElementById('watermarkOpacity').value, 10) / 100;

      for (const file of window.selectedFiles) {
        const img = await loadImg(file);
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        ctx.save();
        ctx.globalAlpha = opacity;

        if (type === 'image') {
          const targetW = Math.max(48, img.width * 0.22);
          const targetH = targetW * (logoImg.height / logoImg.width);
          if (pos === 'tile') {
            for (let y = 30; y < img.height; y += targetH * 2) {
              for (let x = 30; x < img.width; x += targetW * 1.8) {
                ctx.drawImage(logoImg, x, y, targetW, targetH);
              }
            }
          } else {
            const pt = P.calcImageWatermarkPosition(img.width, img.height, targetW, pos, 30, 0);
            const drawY = pos.startsWith('top') ? 30 : pos === 'center' ? (img.height - targetH) / 2 : img.height - targetH - 30;
            ctx.drawImage(logoImg, pt.x, drawY, targetW, targetH);
          }
        } else {
          const fSize = P.calcImageWatermarkFontSize(img.width, 0.032);
          ctx.fillStyle = color;
          ctx.font = `bold ${fSize}px Montserrat, Arial`;
          ctx.shadowColor = 'rgba(0,0,0,.55)';
          ctx.shadowBlur = 8;
          const m = ctx.measureText(text);
          if (pos === 'tile') {
            for (let y = fSize + 30; y < img.height; y += fSize * 4.5) {
              for (let x = 30; x < img.width; x += m.width + 110) {
                ctx.fillText(text, x, y);
              }
            }
          } else {
            const pt = P.calcImageWatermarkPosition(img.width, img.height, m.width, pos, 30, fSize);
            ctx.fillText(text, pt.x, pt.y);
          }
        }
        ctx.restore();
        const blob = await canvasToBlobAsync(c, 'image/jpeg', 0.94);
        downloadFileAndSave(blob, Q.replaceExtension(file.name, '_watermarked.jpg'), 'watermark');
      }
    };
  };

  // ── 18. FILTERS & EFFECTS ───────────────────────────────────────────────────
  T['filters'] = function (container) {
    let activePreset = 'none', filterImg = null;
    container.innerHTML = `
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop an image</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*"></div>
      <div class="filter-buttons" id="filterButtons" style="display:none">
        ${[['none', 'Original'], ['grayscale', 'B&W'], ['sepia', 'Sepia'], ['vintage', 'Vintage'], ['warm', 'Warm'], ['cool', 'Cool'], ['invert', 'Invert'], ['blur', 'Blur']].map(([id, label], i) => `<button class="filter-btn${i === 0 ? ' active' : ''}" data-f="${id}">${label}</button>`).join('')}
      </div>
      <div class="controls" id="filterControls" style="display:none">
        <div class="control-group"><label>Brightness</label><input type="range" id="brightness" min="0" max="200" value="100"><span class="slider-value" id="brightnessValue">100%</span></div>
        <div class="control-group"><label>Contrast</label><input type="range" id="contrast" min="0" max="200" value="100"><span class="slider-value" id="contrastValue">100%</span></div>
        <div class="control-group"><label>Saturation</label><input type="range" id="saturation" min="0" max="200" value="100"><span class="slider-value" id="saturationValue">100%</span></div>
        <div class="control-group"><label>Hue Rotate</label><input type="range" id="hueRotate" min="0" max="360" value="0"><span class="slider-value" id="hueValue">0°</span></div>
      </div>
      <canvas id="cropCanvas" style="display:none;margin:16px auto"></canvas>
      <button class="btn-primary" id="processBtn" disabled style="display:none">💾 Save Filtered Image</button>`;

    const canvas = document.getElementById('cropCanvas');
    const ctx = canvas.getContext('2d');

    function render() {
      if (!filterImg) return;
      const b = document.getElementById('brightness').value;
      const c = document.getElementById('contrast').value;
      const s = document.getElementById('saturation').value;
      const h = document.getElementById('hueRotate').value;
      document.getElementById('brightnessValue').textContent = `${b}%`;
      document.getElementById('contrastValue').textContent = `${c}%`;
      document.getElementById('saturationValue').textContent = `${s}%`;
      document.getElementById('hueValue').textContent = `${h}°`;

      let f = `brightness(${b}%) contrast(${c}%) saturate(${s}%) hue-rotate(${h}deg)`;
      if (activePreset === 'grayscale') f += ' grayscale(100%)';
      else if (activePreset === 'sepia') f += ' sepia(100%)';
      else if (activePreset === 'vintage') f += ' sepia(55%) contrast(115%) brightness(95%)';
      else if (activePreset === 'warm') f += ' sepia(25%) saturate(135%)';
      else if (activePreset === 'cool') f += ' hue-rotate(18deg) saturate(110%)';
      else if (activePreset === 'invert') f += ' invert(100%)';
      else if (activePreset === 'blur') f += ' blur(4px)';

      ctx.filter = f;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(filterImg, 0, 0);
      ctx.filter = 'none';
    }

    container.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.onclick = () => {
        activePreset = btn.dataset.f;
        container.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        render();
      };
    });
    ['brightness', 'contrast', 'saturation', 'hueRotate'].forEach((id) => {
      document.getElementById(id).oninput = render;
    });

    window.setupFileUpload(async (files) => {
      if (!files[0]) return;
      filterImg = await loadImg(files[0]);
      canvas.width = filterImg.width; canvas.height = filterImg.height;
      canvas.style.display = 'block';
      document.getElementById('dropZone').style.display = 'none';
      document.getElementById('filterButtons').style.display = 'flex';
      document.getElementById('filterControls').style.display = 'grid';
      const btn = document.getElementById('processBtn');
      btn.style.display = 'inline-flex'; btn.disabled = false;
      render();
    });

    document.getElementById('processBtn').onclick = async () => {
      const blob = await canvasToBlobAsync(canvas, 'image/jpeg', 0.94);
      downloadFileAndSave(blob, Q.replaceExtension(window.selectedFiles[0]?.name || 'image.jpg', '_filtered.jpg'), 'filters');
    };
  };

  // ── 19. PASSPORT PHOTO & 4×6 SHEET ──────────────────────────────────────────
  T['passport'] = function (container) {
    container.innerHTML = `
      <div class="info-box"><h3>🖼️ Passport Photo &amp; Printable 4×6 Sheet</h3><p>Generates exact 300 DPI passport dimensions OR a ready-to-print 4×6 inch sheet with cut guides.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop portrait photo</h3><p>JPG, PNG</p><input type="file" id="fileInput" accept="image/*"></div>
      <div class="controls">
        <div class="control-group"><label>Country / Size</label><select id="passportSize"><option value="413,531">India / UK / Schengen (35×45mm)</option><option value="600,600">USA (2×2 inch)</option><option value="472,709">UAE (40×60mm)</option></select></div>
        <div class="control-group"><label>Output Type</label><select id="passportSheet"><option value="single">Single Photo</option><option value="sheet4x6">4×6 Print Sheet (6–8 Photos + Cut Lines)</option></select></div>
        <div class="control-group"><label>Background Color</label><input type="color" id="passportBg" value="#ffffff"></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <button class="btn-primary" id="processBtn" disabled>🖼️ Create Passport Photo</button>`;
    window.setupFileUpload();
    document.getElementById('processBtn').onclick = async () => {
      const file = window.selectedFiles[0];
      if (!file) return;
      const [w, h] = document.getElementById('passportSize').value.split(',').map(Number);
      const sheetMode = document.getElementById('passportSheet').value;
      const bg = document.getElementById('passportBg').value;
      const img = await loadImg(file);

      const single = document.createElement('canvas');
      single.width = w; single.height = h;
      const sCtx = single.getContext('2d');
      sCtx.fillStyle = bg; sCtx.fillRect(0, 0, w, h);
      const lay = I.calcCoverLayout(img.width, img.height, w, h);
      sCtx.drawImage(img, lay.offsetX, lay.offsetY, lay.scaledW, lay.scaledH);

      let outCanvas = single;
      let suffix = '_passport.jpg';
      if (sheetMode === 'sheet4x6') {
        outCanvas = document.createElement('canvas');
        outCanvas.width = 1800; outCanvas.height = 1200; // 6x4 in at 300 DPI
        const ctx = outCanvas.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 1800, 1200);
        const gap = 28;
        const cols = Math.floor((1800 - gap) / (w + gap));
        const rows = Math.floor((1200 - gap) / (h + gap));
        const startX = (1800 - (cols * w + (cols - 1) * gap)) / 2;
        const startY = (1200 - (rows * h + (rows - 1) * gap)) / 2;
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = startX + c * (w + gap);
            const y = startY + r * (h + gap);
            ctx.drawImage(single, x, y);
            ctx.strokeRect(x, y, w, h);
          }
        }
        suffix = '_passport_4x6_sheet.jpg';
      }

      const rawBlob = await canvasToBlobAsync(outCanvas, 'image/jpeg', 0.95);
      const dpiBytes = I.setJpegDpi(new Uint8Array(await rawBlob.arrayBuffer()), 300);
      downloadFileAndSave(new Blob([dpiBytes], { type: 'image/jpeg' }), Q.replaceExtension(file.name, suffix), 'passport');
    };
  };

  // ── 20. QR GENERATOR (PNG + SVG + UPI/WiFi/vCard/Email + History Fix) ──────
  T['qr'] = function (container) {
    container.innerHTML = `
      <div class="controls">
        <div class="control-group"><label>QR Type</label><select id="qrType"><option value="text">Text / URL</option><option value="upi">UPI Payment</option><option value="wifi">WiFi Network</option><option value="contact">Contact (vCard)</option><option value="email">Email</option></select></div>
        <div class="control-group"><label>Size (px)</label><input type="number" id="qrSize" value="256" min="128" max="1024" step="32"></div>
        <div class="control-group"><label>Foreground</label><input type="color" id="qrColor" value="#000000"></div>
        <div class="control-group"><label>Background</label><input type="color" id="qrBgColor" value="#ffffff"></div>
      </div>
      <div id="qrInputs" class="controls"></div>
      <button class="btn-primary" id="qrGenBtn">📱 Generate QR</button>
      <div id="qrOutput" style="text-align:center;margin:26px 0"></div>`;

    function renderInputs() {
      const t = document.getElementById('qrType').value;
      const box = document.getElementById('qrInputs');
      if (t === 'text') box.innerHTML = `<div class="control-group"><label>URL / Text</label><input type="text" id="qrText" placeholder="https://mohamedmashoodt.github.io/mm-media-studio/"></div>`;
      else if (t === 'wifi') box.innerHTML = `<div class="control-group"><label>SSID</label><input type="text" id="wifiSSID"></div><div class="control-group"><label>Password</label><input type="text" id="wifiPassword"></div><div class="control-group"><label>Security</label><select id="wifiSec"><option value="WPA">WPA/WPA2</option><option value="WEP">WEP</option><option value="nopass">Open (No Password)</option></select></div>`;
      else if (t === 'upi') box.innerHTML = `<div class="control-group"><label>UPI ID (VPA)</label><input type="text" id="upiVpa" placeholder="name@upi"></div><div class="control-group"><label>Payee Name</label><input type="text" id="upiName"></div><div class="control-group"><label>Amount (INR, optional)</label><input type="number" id="upiAmt" step="0.01" min="0"></div><div class="control-group"><label>Note (optional)</label><input type="text" id="upiNote"></div>`;
      else if (t === 'email') box.innerHTML = `<div class="control-group"><label>To Email</label><input type="email" id="emailTo"></div><div class="control-group"><label>Subject</label><input type="text" id="emailSub"></div><div class="control-group"><label>Body</label><input type="text" id="emailBody"></div>`;
      else box.innerHTML = `<div class="control-group"><label>Full Name</label><input type="text" id="contactName"></div><div class="control-group"><label>Phone</label><input type="text" id="contactPhone"></div><div class="control-group"><label>Email</label><input type="email" id="contactEmail"></div><div class="control-group"><label>Organization</label><input type="text" id="contactOrg"></div>`;
    }
    document.getElementById('qrType').onchange = renderInputs;
    renderInputs();

    document.getElementById('qrGenBtn').onclick = () => {
      const t = document.getElementById('qrType').value;
      let data = '';
      if (t === 'text') data = document.getElementById('qrText').value;
      else if (t === 'wifi') data = Q.formatWifiQR(document.getElementById('wifiSSID').value, document.getElementById('wifiPassword').value, document.getElementById('wifiSec').value);
      else if (t === 'upi') data = Q.formatUpiQR(document.getElementById('upiVpa').value, document.getElementById('upiName').value, document.getElementById('upiAmt').value, document.getElementById('upiNote').value);
      else if (t === 'email') data = Q.formatEmailQR(document.getElementById('emailTo').value, document.getElementById('emailSub').value, document.getElementById('emailBody').value);
      else data = Q.formatVCardQR(document.getElementById('contactName').value, document.getElementById('contactPhone').value, document.getElementById('contactEmail').value, document.getElementById('contactOrg').value);
      if (!data) return showToast('Enter QR content first', 'error');

      const size = parseInt(document.getElementById('qrSize').value, 10) || 256;
      const fg = document.getElementById('qrColor').value;
      const bg = document.getElementById('qrBgColor').value;
      const out = document.getElementById('qrOutput');
      out.innerHTML = '<div id="qrcode" style="display:inline-block;padding:14px;background:#fff;border-radius:12px"></div><div id="qrDlRow" style="margin-top:16px;display:flex;justify-content:center;gap:12px;flex-wrap:wrap"></div>';
      const qr = new QRCode(document.getElementById('qrcode'), { text: data, width: size, height: size, colorDark: fg, colorLight: bg, correctLevel: QRCode.CorrectLevel.H });

      setTimeout(() => {
        const canvas = document.querySelector('#qrcode canvas');
        const row = document.getElementById('qrDlRow');
        if (canvas && row) {
          const btnPng = document.createElement('button');
          btnPng.className = 'btn-primary';
          btnPng.textContent = '💾 Download PNG';
          btnPng.onclick = async () => {
            const b = await canvasToBlobAsync(canvas, 'image/png');
            downloadFileAndSave(b, 'qr-code.png', 'qr');
          };
          row.appendChild(btnPng);
        }
        if (qr && qr._oQRCode && row) {
          const code = qr._oQRCode;
          const count = code.moduleCount || (code.getModuleCount ? code.getModuleCount() : 0);
          const rects = [];
          for (let r = 0; r < count; r++) {
            for (let c = 0; c < count; c++) {
              const dark = code.isDark ? code.isDark(r, c) : Boolean(code.modules && code.modules[r][c]);
              if (dark) rects.push(`<rect x="${c}" y="${r}" width="1" height="1" fill="${fg}"/>`);
            }
          }
          const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${count + 4} ${count + 4}" width="${size}" height="${size}"><rect x="-2" y="-2" width="${count + 4}" height="${count + 4}" fill="${bg}"/>${rects.join('')}</svg>`;
          const btnSvg = document.createElement('button');
          btnSvg.className = 'btn-secondary';
          btnSvg.textContent = '📐 Download SVG';
          btnSvg.onclick = () => downloadFileAndSave(new Blob([svgStr], { type: 'image/svg+xml' }), 'qr-code.svg', 'qr');
          row.appendChild(btnSvg);
        }
      }, 150);
    };
  };

  // ── 21. EXIF REMOVER ────────────────────────────────────────────────────────
  T['metadata'] = function (container) {
    container.innerHTML = `
      <div class="warning-box"><h3>🔒 Privacy EXIF Stripper</h3><p>Removes GPS coordinates, camera model, timestamps, and embedded headers via clean canvas re-encoding.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📁</div><h3>Drop images here</h3><p>JPG, PNG, WebP</p><input type="file" id="fileInput" accept="image/*" multiple></div>
      <div class="controls"><div class="control-group"><label>Output Format</label><select id="cleanFmt"><option value="jpeg">JPG</option><option value="png">PNG</option><option value="webp">WebP</option></select></div></div>
      <div class="preview-grid" id="previewGrid"></div>
      <button class="btn-primary" id="processBtn" disabled>🔒 Strip Metadata &amp; Download</button>`;
    window.setupFileUpload();
    document.getElementById('processBtn').onclick = async () => {
      const fmt = document.getElementById('cleanFmt').value;
      for (const file of window.selectedFiles) {
        const img = await loadImg(file);
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        const blob = await canvasToBlobAsync(c, `image/${fmt}`, 0.94);
        downloadFileAndSave(blob, Q.replaceExtension(file.name, `_clean.${fmt === 'jpeg' ? 'jpg' : fmt}`), 'metadata');
      }
    };
  };
})();
