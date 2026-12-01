/**
 * v3.0 PDF & Document Suite (6 New Tools):
 * - pdf-multi-merge
 * - pdf-split
 * - pdf-to-images
 * - pdf-rotate
 * - ocr-extract
 * - id-card-merge
 */
(function () {
  const T = window.MMTools;
  const { escapeHtml, loadImg, canvasToBlobAsync, downloadFileAndSave, showProgress, updateProgress, showToast, renderPdfDocWithFallback, loadExternalScript } = window;
  const P = window.MMPdfCalc;
  const Q = window.MMQrFormat;

  // ── 1. MERGE MULTIPLE PDFs ──────────────────────────────────────────────────
  T['pdf-multi-merge'] = function (container) {
    let items = [];
    container.innerHTML = `
      <div class="info-box"><h3>📚 Merge Multiple PDFs</h3><p>Add 2 or more PDF files, adjust their merge order with ↑/↓, and combine into a single PDF.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">📚</div><h3>Drop PDF files here</h3><p>Select multiple PDFs (or drop additional ones to append)</p><input type="file" id="fileInput" accept=".pdf" multiple></div>
      <div id="mergeListWrap" style="margin-bottom:18px"></div>
      <div class="progress-container" id="progressContainer"><div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div><div class="progress-text" id="progressText"></div></div>
      <button class="btn-primary" id="mergeBtn" disabled>📚 Merge PDFs</button>`;

    function renderList() {
      const wrap = document.getElementById('mergeListWrap');
      document.getElementById('mergeBtn').disabled = items.length < 2;
      if (!items.length) { wrap.innerHTML = ''; return; }
      wrap.innerHTML = `<div class="result-card"><table class="data-table"><thead><tr><th>#</th><th>PDF File</th><th>Pages</th><th>Size</th><th>Order</th></tr></thead><tbody>${items.map((it, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${escapeHtml(it.file.name)}</td>
          <td>${it.pages}</td>
          <td>${Q.formatBytes(it.file.size)}</td>
          <td style="display:flex;gap:6px">
            <button class="pg-mini-btn" data-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
            <button class="pg-mini-btn" data-dn="${idx}" ${idx === items.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="pg-mini-btn" data-rm="${idx}" style="color:var(--error)">✕</button>
          </td>
        </tr>`).join('')}</tbody></table></div>`;
      wrap.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => { const i = +b.dataset.up; [items[i - 1], items[i]] = [items[i], items[i - 1]]; renderList(); }));
      wrap.querySelectorAll('[data-dn]').forEach((b) => (b.onclick = () => { const i = +b.dataset.dn; [items[i + 1], items[i]] = [items[i], items[i + 1]]; renderList(); }));
      wrap.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { items.splice(+b.dataset.rm, 1); renderList(); }));
    }

    window.setupFileUpload(async (files) => {
      for (const file of files) {
        if (!file.name.toLowerCase().endsWith('.pdf')) continue;
        try {
          const ab = await file.arrayBuffer();
          const doc = await PDFLib.PDFDocument.load(ab);
          items.push({ file, ab, pages: doc.getPageCount(), doc });
        } catch {
          showToast(`Could not read ${file.name}`, 'error');
        }
      }
      renderList();
    });

    document.getElementById('mergeBtn').onclick = async () => {
      if (items.length < 2) return;
      showProgress(true);
      const out = await PDFLib.PDFDocument.create();
      for (let i = 0; i < items.length; i++) {
        updateProgress((i / items.length) * 100, `Merging ${items[i].file.name}...`);
        const copied = await out.copyPages(items[i].doc, items[i].doc.getPageIndices());
        copied.forEach((p) => out.addPage(p));
      }
      updateProgress(100, 'Saving merged PDF...');
      const bytes = await out.save({ useObjectStreams: true });
      downloadFileAndSave(new Blob([bytes], { type: 'application/pdf' }), 'merged_documents.pdf', 'pdf-multi-merge');
      setTimeout(() => showProgress(false), 1000);
    };
  };

  // ── 2. PDF SPLITTER & EXTRACTOR ─────────────────────────────────────────────
  T['pdf-split'] = function (container) {
    let srcDoc = null, pageCount = 0, srcName = 'document.pdf', selected = new Set();
    container.innerHTML = `
      <div class="info-box"><h3>✂️ PDF Splitter &amp; Page Extractor</h3><p>Click page thumbnails or type ranges like <code>1-3, 5, 8-10</code> to extract selected pages, or burst all pages into individual PDFs (ZIP).</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">✂️</div><h3>Drop a PDF here</h3><p>Single PDF file</p><input type="file" id="fileInput" accept=".pdf"></div>
      <div id="splitWorkspace" style="display:none">
        <div class="controls">
          <div class="control-group"><label>Page Range Expression (1-based)</label><input type="text" id="splitRangeInput" placeholder="e.g. 1-3, 5"></div>
          <div class="control-group"><label>Quick Select</label><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-secondary" id="selAllBtn">All</button><button class="btn-secondary" id="selOddBtn">Odd</button><button class="btn-secondary" id="selEvenBtn">Even</button><button class="btn-secondary" id="selNoneBtn">None</button></div></div>
        </div>
        <div class="page-thumbs" id="splitThumbs"></div>
        <div style="display:flex;gap:12px;margin-top:20px;flex-wrap:wrap">
          <button class="btn-primary" id="extractPdfBtn">📑 Extract Selected Pages (PDF)</button>
          <button class="btn-secondary" id="burstZipBtn">📦 Split Every Page (ZIP)</button>
        </div>
      </div>`;

    const rangeInput = document.getElementById('splitRangeInput');
    function syncInputFromSet() {
      rangeInput.value = Array.from(selected).sort((a, b) => a - b).map((i) => i + 1).join(', ');
    }
    function renderThumbGrid(urls) {
      const grid = document.getElementById('splitThumbs');
      grid.innerHTML = '';
      for (let i = 0; i < pageCount; i++) {
        const div = document.createElement('div');
        div.className = `page-thumb${selected.has(i) ? ' selected-page' : ''}`;
        div.style.cursor = 'pointer';
        div.innerHTML = `${urls[i] ? `<img src="${urls[i]}">` : '<div style="height:150px;display:flex;align-items:center;justify-content:center;font-size:28px">📄</div>'}<div class="pg-num">Page ${i + 1} ${selected.has(i) ? '✓' : ''}</div>`;
        div.onclick = () => {
          if (selected.has(i)) selected.delete(i);
          else selected.add(i);
          syncInputFromSet();
          renderThumbGrid(urls);
        };
        grid.appendChild(div);
      }
    }

    let thumbUrls = [];
    window.setupFileUpload(async (files) => {
      const f = files[0];
      if (!f) return;
      srcName = f.name;
      const ab = await f.arrayBuffer();
      srcDoc = await PDFLib.PDFDocument.load(ab);
      pageCount = srcDoc.getPageCount();
      selected = new Set(Array.from({ length: pageCount }, (_, i) => i));
      thumbUrls = new Array(pageCount).fill('');
      document.getElementById('dropZone').style.display = 'none';
      document.getElementById('splitWorkspace').style.display = 'block';
      syncInputFromSet();
      renderThumbGrid(thumbUrls);

      try {
        const pdfJs = await renderPdfDocWithFallback(ab.slice(0));
        for (let i = 1; i <= pdfJs.numPages; i++) {
          const p = await pdfJs.getPage(i);
          const vp = p.getViewport({ scale: 0.4 });
          const c = document.createElement('canvas');
          c.width = vp.width; c.height = vp.height;
          await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
          thumbUrls[i - 1] = c.toDataURL('image/jpeg', 0.78);
          renderThumbGrid(thumbUrls);
        }
      } catch { /* fallback icons */ }
    });

    rangeInput.oninput = () => {
      selected = new Set(P.parsePageRanges(rangeInput.value, pageCount));
      renderThumbGrid(thumbUrls);
    };
    document.getElementById('selAllBtn').onclick = () => { selected = new Set(Array.from({ length: pageCount }, (_, i) => i)); syncInputFromSet(); renderThumbGrid(thumbUrls); };
    document.getElementById('selOddBtn').onclick = () => { selected = new Set(Array.from({ length: pageCount }, (_, i) => i).filter((i) => i % 2 === 0)); syncInputFromSet(); renderThumbGrid(thumbUrls); };
    document.getElementById('selEvenBtn').onclick = () => { selected = new Set(Array.from({ length: pageCount }, (_, i) => i).filter((i) => i % 2 === 1)); syncInputFromSet(); renderThumbGrid(thumbUrls); };
    document.getElementById('selNoneBtn').onclick = () => { selected.clear(); syncInputFromSet(); renderThumbGrid(thumbUrls); };

    document.getElementById('extractPdfBtn').onclick = async () => {
      const indices = Array.from(selected).sort((a, b) => a - b);
      if (!indices.length) return showToast('Select at least one page', 'error');
      const out = await PDFLib.PDFDocument.create();
      const copied = await out.copyPages(srcDoc, indices);
      copied.forEach((p) => out.addPage(p));
      const bytes = await out.save();
      downloadFileAndSave(new Blob([bytes], { type: 'application/pdf' }), Q.replaceExtension(srcName, '_extracted.pdf'), 'pdf-split');
    };

    document.getElementById('burstZipBtn').onclick = async () => {
      if (!srcDoc) return;
      const zip = new JSZip();
      for (let i = 0; i < pageCount; i++) {
        const single = await PDFLib.PDFDocument.create();
        const [cp] = await single.copyPages(srcDoc, [i]);
        single.addPage(cp);
        zip.file(`page_${String(i + 1).padStart(3, '0')}.pdf`, await single.save());
      }
      const zBlob = await zip.generateAsync({ type: 'blob' });
      downloadFileAndSave(zBlob, Q.replaceExtension(srcName, '_split_pages.zip'), 'pdf-split');
    };
  };

  // ── 3. PDF TO IMAGES ────────────────────────────────────────────────────────
  T['pdf-to-images'] = function (container) {
    let renderedItems = [], srcName = 'document.pdf';
    container.innerHTML = `
      <div class="info-box"><h3>🖼️ PDF to Images</h3><p>Render PDF pages to sharp PNG or JPG images with instant per-page previews and batch ZIP download.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🖼️</div><h3>Drop a PDF file here</h3><p>Single PDF file</p><input type="file" id="fileInput" accept=".pdf"></div>
      <div class="controls">
        <div class="control-group"><label>Output Format</label><select id="p2iFmt"><option value="png">PNG (Lossless)</option><option value="jpeg">JPG</option></select></div>
        <div class="control-group"><label>Resolution Scale</label><select id="p2iScale"><option value="1">1x (72 DPI)</option><option value="2" selected>2x (144 DPI)</option><option value="3">3x (216 DPI)</option></select></div>
        <div class="control-group"><label>Page Range (optional)</label><input type="text" id="p2iRange" placeholder="All pages (or e.g. 1-3, 5)"></div>
      </div>
      <div class="progress-container" id="progressContainer"><div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div><div class="progress-text" id="progressText"></div></div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:18px">
        <button class="btn-primary" id="processBtn" disabled>🖼️ Render Pages</button>
        <button class="btn-secondary" id="p2iZipBtn" style="display:none">📥 Download All as ZIP</button>
      </div>
      <div class="preview-grid" id="p2iGrid"></div>`;

    window.setupFileUpload((files) => { if (files[0]) srcName = files[0].name; });
    document.getElementById('processBtn').onclick = async () => {
      const f = window.selectedFiles[0];
      if (!f) return;
      const fmt = document.getElementById('p2iFmt').value;
      const scale = parseFloat(document.getElementById('p2iScale').value);
      const rangeStr = document.getElementById('p2iRange').value.trim();
      const pdfJs = await renderPdfDocWithFallback(await f.arrayBuffer());
      const indices = rangeStr ? P.parsePageRanges(rangeStr, pdfJs.numPages) : Array.from({ length: pdfJs.numPages }, (_, i) => i);
      if (!indices.length) return showToast('No valid pages in range', 'error');

      renderedItems = [];
      const grid = document.getElementById('p2iGrid');
      grid.innerHTML = '';
      showProgress(true);

      for (let i = 0; i < indices.length; i++) {
        const pageNum = indices[i] + 1;
        updateProgress((i / indices.length) * 100, `Rendering page ${pageNum}...`);
        const page = await pdfJs.getPage(pageNum);
        const vp = page.getViewport({ scale });
        const c = document.createElement('canvas');
        c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        const blob = await canvasToBlobAsync(c, `image/${fmt}`, 0.93);
        const filename = `page_${String(pageNum).padStart(3, '0')}.${fmt === 'jpeg' ? 'jpg' : 'png'}`;
        renderedItems.push({ blob, filename });
        const url = URL.createObjectURL(blob);
        const card = document.createElement('div');
        card.className = 'preview-item';
        card.innerHTML = `<img src="${url}"><div class="filename">${filename}</div><div class="filemeta">${Q.formatBytes(blob.size)}</div><button class="btn-secondary" style="width:100%;margin-top:8px;padding:7px;justify-content:center">↓ Save</button>`;
        card.querySelector('button').onclick = () => downloadFileAndSave(blob, filename, 'pdf-to-images');
        grid.appendChild(card);
      }
      updateProgress(100, `Rendered ${renderedItems.length} pages!`);
      document.getElementById('p2iZipBtn').style.display = 'inline-flex';
      setTimeout(() => showProgress(false), 1000);
    };

    document.getElementById('p2iZipBtn').onclick = async () => {
      if (!renderedItems.length) return;
      const zip = new JSZip();
      renderedItems.forEach((it) => zip.file(it.filename, it.blob));
      const zBlob = await zip.generateAsync({ type: 'blob' });
      downloadFileAndSave(zBlob, Q.replaceExtension(srcName, '_images.zip'), 'pdf-to-images');
    };
  };

  // ── 4. PDF PAGE ROTATOR ─────────────────────────────────────────────────────
  T['pdf-rotate'] = function (container) {
    let srcDoc = null, srcName = 'document.pdf', pageRotations = [], thumbUrls = [];
    container.innerHTML = `
      <div class="info-box"><h3>🔄 PDF Page Rotator</h3><p>Click any page to rotate it +90°, or rotate all pages together, then export.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🔄</div><h3>Drop a PDF file</h3><p>Single PDF file</p><input type="file" id="fileInput" accept=".pdf"></div>
      <div id="rotWorkspace" style="display:none">
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px">
          <button class="btn-secondary" data-all="90">↻ All +90°</button>
          <button class="btn-secondary" data-all="180">⇅ All 180°</button>
          <button class="btn-secondary" data-all="270">↺ All -90°</button>
          <button class="btn-secondary" id="rotResetBtn">Reset All</button>
        </div>
        <div class="page-thumbs" id="rotThumbs"></div>
        <button class="btn-primary" id="rotSaveBtn" style="margin-top:18px">💾 Export Rotated PDF</button>
      </div>`;

    function renderGrid() {
      const grid = document.getElementById('rotThumbs');
      grid.innerHTML = '';
      pageRotations.forEach((deg, idx) => {
        const div = document.createElement('div');
        div.className = 'page-thumb';
        div.style.cursor = 'pointer';
        div.innerHTML = `${thumbUrls[idx] ? `<img src="${thumbUrls[idx]}" style="transform:rotate(${deg}deg)">` : '<div style="height:150px;display:flex;align-items:center;justify-content:center;font-size:28px">📄</div>'}<div class="pg-num">Page ${idx + 1} · ${deg}°</div>`;
        div.onclick = () => { pageRotations[idx] = (pageRotations[idx] + 90) % 360; renderGrid(); };
        grid.appendChild(div);
      });
    }

    container.querySelectorAll('[data-all]').forEach((b) => {
      b.onclick = () => {
        const d = Number(b.dataset.all);
        pageRotations = pageRotations.map((v) => (v + d) % 360);
        renderGrid();
      };
    });
    document.getElementById('rotResetBtn').onclick = () => { pageRotations = pageRotations.map(() => 0); renderGrid(); };

    window.setupFileUpload(async (files) => {
      const f = files[0];
      if (!f) return;
      srcName = f.name;
      const ab = await f.arrayBuffer();
      srcDoc = await PDFLib.PDFDocument.load(ab);
      pageRotations = new Array(srcDoc.getPageCount()).fill(0);
      thumbUrls = new Array(srcDoc.getPageCount()).fill('');
      document.getElementById('dropZone').style.display = 'none';
      document.getElementById('rotWorkspace').style.display = 'block';
      renderGrid();
      try {
        const pdfJs = await renderPdfDocWithFallback(ab.slice(0));
        for (let i = 1; i <= pdfJs.numPages; i++) {
          const p = await pdfJs.getPage(i);
          const vp = p.getViewport({ scale: 0.4 });
          const c = document.createElement('canvas');
          c.width = vp.width; c.height = vp.height;
          await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
          thumbUrls[i - 1] = c.toDataURL('image/jpeg', 0.78);
          renderGrid();
        }
      } catch { /* keep icons */ }
    });

    document.getElementById('rotSaveBtn').onclick = async () => {
      if (!srcDoc) return;
      const out = await PDFLib.PDFDocument.create();
      const copied = await out.copyPages(srcDoc, srcDoc.getPageIndices());
      copied.forEach((p, i) => {
        const cur = p.getRotation().angle || 0;
        p.setRotation(PDFLib.degrees((cur + pageRotations[i]) % 360));
        out.addPage(p);
      });
      const bytes = await out.save();
      downloadFileAndSave(new Blob([bytes], { type: 'application/pdf' }), Q.replaceExtension(srcName, '_rotated.pdf'), 'pdf-rotate');
    };
  };

  // ── 5. OCR TEXT EXTRACTOR (Tesseract.js Lazy-Loaded) ────────────────────────
  T['ocr-extract'] = function (container) {
    container.innerHTML = `
      <div class="info-box"><h3>🔍 OCR Text Extractor (Images &amp; Scanned PDFs)</h3><p>Recognizes printed text completely in your browser via Tesseract.js. Works on receipts, screenshots, and scanned PDFs.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🔍</div><h3>Drop an Image or PDF</h3><p>JPG, PNG, WebP, or PDF</p><input type="file" id="fileInput" accept="image/*,.pdf"></div>
      <div class="controls">
        <div class="control-group"><label>Language</label><select id="ocrLang"><option value="eng" selected>English</option><option value="hin">Hindi (हिन्दी)</option><option value="eng+hin">English + Hindi</option><option value="tam">Tamil (தமிழ்)</option><option value="ara">Arabic (العربية)</option><option value="fra">French</option><option value="deu">German</option></select></div>
        <div class="control-group"><label>PDF Max Pages to Scan</label><input type="number" id="ocrMaxPages" value="5" min="1" max="30"></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <div class="progress-container" id="progressContainer"><div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div><div class="progress-text" id="progressText"></div></div>
      <button class="btn-primary" id="processBtn" disabled>🔍 Run OCR Extraction</button>
      <div id="ocrResultWrap" style="display:none;margin-top:20px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <span id="ocrStats" style="font-size:.85rem;color:var(--text-dim);font-weight:600"></span>
          <div style="display:flex;gap:8px">
            <button class="btn-secondary" id="ocrCopyBtn">📋 Copy Text</button>
            <button class="btn-primary" id="ocrDlBtn">💾 Download .TXT</button>
          </div>
        </div>
        <textarea id="ocrTextOut" rows="12" style="width:100%;padding:14px;border-radius:10px;background:var(--surface-subtle);color:var(--text-light);border:1px solid var(--border-soft);font-family:monospace;line-height:1.55"></textarea>
      </div>`;

    window.setupFileUpload();
    document.getElementById('processBtn').onclick = async () => {
      const f = window.selectedFiles[0];
      if (!f) return;
      const lang = document.getElementById('ocrLang').value;
      const maxPages = Math.max(1, parseInt(document.getElementById('ocrMaxPages').value, 10) || 5);
      showProgress(true);
      updateProgress(5, 'Loading Tesseract OCR engine...');
      try {
        await loadExternalScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
        const worker = await Tesseract.createWorker(lang, 1, {
          logger: (m) => {
            if (m.status === 'recognizing text' && typeof m.progress === 'number') {
              updateProgress(20 + m.progress * 75, `Recognizing text... ${Math.round(m.progress * 100)}%`);
            } else if (m.status) {
              updateProgress(15, m.status);
            }
          },
        });

        let fullText = '';
        if (f.name.toLowerCase().endsWith('.pdf')) {
          const pdfJs = await renderPdfDocWithFallback(await f.arrayBuffer());
          const pagesToScan = Math.min(pdfJs.numPages, maxPages);
          const chunks = [];
          for (let p = 1; p <= pagesToScan; p++) {
            updateProgress((p / pagesToScan) * 90, `Scanning PDF page ${p}/${pagesToScan}...`);
            const page = await pdfJs.getPage(p);
            const vp = page.getViewport({ scale: 2.0 });
            const c = document.createElement('canvas');
            c.width = vp.width; c.height = vp.height;
            await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
            const res = await worker.recognize(c);
            chunks.push(`--- Page ${p} ---\n${res.data.text.trim()}`);
          }
          fullText = chunks.join('\n\n');
        } else {
          const res = await worker.recognize(f);
          fullText = res.data.text.trim();
        }
        await worker.terminate();

        document.getElementById('ocrResultWrap').style.display = 'block';
        document.getElementById('ocrTextOut').value = fullText;
        const words = fullText ? fullText.split(/\s+/).length : 0;
        document.getElementById('ocrStats').textContent = `${fullText.length} characters · ${words} words`;
        updateProgress(100, 'OCR Complete!');
        setTimeout(() => showProgress(false), 1200);
      } catch (err) {
        showProgress(false);
        showToast(`OCR failed: ${err.message || err}`, 'error');
      }
    };

    document.getElementById('ocrCopyBtn').onclick = () => {
      const txt = document.getElementById('ocrTextOut').value;
      navigator.clipboard?.writeText(txt).then(() => showToast('Copied extracted text!'));
    };
    document.getElementById('ocrDlBtn').onclick = () => {
      const txt = document.getElementById('ocrTextOut').value;
      const name = Q.replaceExtension(window.selectedFiles[0]?.name || 'ocr.txt', '_ocr.txt');
      downloadFileAndSave(new Blob([txt], { type: 'text/plain;charset=utf-8' }), name, 'ocr-extract');
    };
  };

  // ── 6. ID CARD FRONT + BACK MERGER ──────────────────────────────────────────
  T['id-card-merge'] = function (container) {
    let frontImg = null, backImg = null;
    container.innerHTML = `
      <div class="info-box"><h3>🪪 ID Card Front + Back Merger</h3><p>Combine front &amp; back of Aadhaar, PAN, Driving License, or Business Cards onto a print-ready A4 sheet.</p></div>
      <div class="controls">
        <div class="control-group"><label>Front Side Image</label><input type="file" id="idFrontFile" accept="image/*"></div>
        <div class="control-group"><label>Back Side Image</label><input type="file" id="idBackFile" accept="image/*"></div>
        <div class="control-group"><label>A4 Layout</label><select id="idLayout"><option value="stacked">Stacked (Top / Bottom)</option><option value="side-by-side">Side-by-Side</option></select></div>
        <div class="control-group"><label>Card Scale</label><select id="idScale"><option value="1">Actual CR80 (85.6×54mm)</option><option value="1.2" selected>1.2x Print Friendly</option><option value="1.45">1.45x Large</option></select></div>
        <div class="control-group"><label>KYC Watermark Note (optional)</label><input type="text" id="idKycNote" placeholder="e.g. SELF ATTESTED FOR KYC"></div>
        <div class="control-group"><label>Add Cut Borders</label><input type="checkbox" id="idBorder" checked></div>
      </div>
      <canvas id="idPreviewCanvas" style="max-width:460px;width:100%;display:none;margin:16px auto;border:2px solid var(--primary);border-radius:10px;background:#fff"></canvas>
      <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">
        <button class="btn-primary" id="idDlPdfBtn" disabled>📄 Download A4 PDF</button>
        <button class="btn-secondary" id="idDlJpgBtn" disabled>🖼️ Download A4 JPG</button>
      </div>`;

    const pCanvas = document.getElementById('idPreviewCanvas');
    const pCtx = pCanvas.getContext('2d');

    function drawIdSheet(targetCanvas, wPt, hPt, scaleFactor) {
      targetCanvas.width = Math.round(wPt * scaleFactor);
      targetCanvas.height = Math.round(hPt * scaleFactor);
      const ctx = targetCanvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

      const layoutMode = document.getElementById('idLayout').value;
      const cardScale = parseFloat(document.getElementById('idScale').value);
      const showBorder = document.getElementById('idBorder').checked;
      const kyc = document.getElementById('idKycNote').value.trim();
      const lay = P.calcIdCardA4Layout(layoutMode, cardScale, wPt, hPt);

      const drawCard = (img, box, label) => {
        const x = box.x * scaleFactor;
        const y = (hPt - box.y - box.h) * scaleFactor; // convert PDF bottom-up y to canvas top-down y
        const w = box.w * scaleFactor;
        const h = box.h * scaleFactor;
        ctx.drawImage(img, x, y, w, h);
        if (showBorder) {
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = Math.max(1, scaleFactor);
          ctx.strokeRect(x, y, w, h);
        }
        ctx.fillStyle = '#475569';
        ctx.font = `bold ${Math.round(10 * scaleFactor)}px Inter, sans-serif`;
        ctx.fillText(label, x, y - 6 * scaleFactor);
        if (kyc) {
          ctx.save();
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = '#dc2626';
          ctx.font = `bold ${Math.round(13 * scaleFactor)}px Montserrat, sans-serif`;
          ctx.translate(x + w / 2, y + h / 2);
          ctx.rotate(-0.28);
          ctx.textAlign = 'center';
          ctx.fillText(kyc, 0, 0);
          ctx.restore();
        }
      };
      if (frontImg) drawCard(frontImg, lay.front, 'FRONT SIDE');
      if (backImg) drawCard(backImg, lay.back, 'BACK SIDE');
    }

    function refresh() {
      const ready = Boolean(frontImg && backImg);
      document.getElementById('idDlPdfBtn').disabled = !ready;
      document.getElementById('idDlJpgBtn').disabled = !ready;
      if (frontImg || backImg) {
        pCanvas.style.display = 'block';
        drawIdSheet(pCanvas, 595.28, 841.89, 1.1);
      }
    }

    document.getElementById('idFrontFile').onchange = async (e) => { if (e.target.files[0]) { frontImg = await loadImg(e.target.files[0]); refresh(); } };
    document.getElementById('idBackFile').onchange = async (e) => { if (e.target.files[0]) { backImg = await loadImg(e.target.files[0]); refresh(); } };
    ['idLayout', 'idScale', 'idKycNote', 'idBorder'].forEach((id) => {
      document.getElementById(id).oninput = refresh;
      document.getElementById(id).onchange = refresh;
    });

    document.getElementById('idDlJpgBtn').onclick = async () => {
      const hi = document.createElement('canvas');
      drawIdSheet(hi, 595.28, 841.89, 2.5);
      const blob = await canvasToBlobAsync(hi, 'image/jpeg', 0.95);
      downloadFileAndSave(blob, 'id_card_a4.jpg', 'id-card-merge');
    };

    document.getElementById('idDlPdfBtn').onclick = async () => {
      const hi = document.createElement('canvas');
      drawIdSheet(hi, 595.28, 841.89, 2.5);
      const jpgBlob = await canvasToBlobAsync(hi, 'image/jpeg', 0.94);
      const doc = await PDFLib.PDFDocument.create();
      const emb = await doc.embedJpg(await jpgBlob.arrayBuffer());
      const page = doc.addPage([595.28, 841.89]);
      page.drawImage(emb, { x: 0, y: 0, width: 595.28, height: 841.89 });
      const bytes = await doc.save();
      downloadFileAndSave(new Blob([bytes], { type: 'application/pdf' }), 'id_card_a4.pdf', 'id-card-merge');
    };
  };
})();
