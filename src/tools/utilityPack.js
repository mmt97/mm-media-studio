/**
 * v3.0 Utility & Office Pack (4 New Tools):
 * - barcode-gen
 * - exif-viewer
 * - base64-svg
 * - batch-rename
 */
(function () {
  const T = window.MMTools;
  const { escapeHtml, loadImg, canvasToBlobAsync, downloadFileAndSave, showToast } = window;
  const M = window.MMMediaUtils;
  const Q = window.MMQrFormat;

  // ── 1. BARCODE GENERATOR (Code 128 + EAN-13, PNG & SVG) ─────────────────────
  T['barcode-gen'] = function (container) {
    let lastSvg = '';
    container.innerHTML = `
      <div class="info-box"><h3>📊 Barcode Generator (Code 128 &amp; EAN-13)</h3><p>Generate crisp inventory SKUs, invoice numbers, and retail EAN-13 barcodes with automatic check-digit calculation.</p></div>
      <div class="controls">
        <div class="control-group"><label>Symbology</label><select id="bcType"><option value="code128">Code 128 (Any Alphanumeric)</option><option value="ean13">EAN-13 (12 or 13 Digits)</option></select></div>
        <div class="control-group"><label>Barcode Value</label><input type="text" id="bcValue" value="MM-INV-2026"></div>
        <div class="control-group"><label>Bar Width (px)</label><input type="number" id="bcScale" value="3" min="1" max="8"></div>
        <div class="control-group"><label>Bar Height (px)</label><input type="number" id="bcHeight" value="110" min="40" max="240"></div>
        <div class="control-group"><label>Bar Color</label><input type="color" id="bcColor" value="#000000"></div>
        <div class="control-group"><label>Show Human Label</label><input type="checkbox" id="bcLabel" checked></div>
      </div>
      <div id="bcErr" style="color:var(--error);margin-bottom:10px;font-weight:600"></div>
      <div style="text-align:center;margin:20px 0">
        <canvas id="bcCanvas" style="background:#fff;border-radius:10px;padding:12px;max-width:100%"></canvas>
      </div>
      <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
        <button class="btn-primary" id="bcDlPng">💾 Download PNG</button>
        <button class="btn-secondary" id="bcDlSvg">📐 Download SVG</button>
      </div>`;

    const canvas = document.getElementById('bcCanvas');
    const ctx = canvas.getContext('2d');

    function renderBarcode() {
      const type = document.getElementById('bcType').value;
      const rawVal = document.getElementById('bcValue').value;
      const barW = Math.max(1, parseInt(document.getElementById('bcScale').value, 10) || 3);
      const barH = Math.max(40, parseInt(document.getElementById('bcHeight').value, 10) || 110);
      const color = document.getElementById('bcColor').value;
      const showLbl = document.getElementById('bcLabel').checked;

      const encoded = type === 'ean13' ? M.encodeEan13(rawVal) : M.encodeCode128(rawVal);
      const errEl = document.getElementById('bcErr');
      if (!encoded.valid) {
        errEl.textContent = encoded.error;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        lastSvg = '';
        return;
      }
      errEl.textContent = '';

      const pad = 20;
      const labelH = showLbl ? 26 : 0;
      const totalW = encoded.modules.length * barW + pad * 2;
      const totalH = barH + pad * 2 + labelH;
      canvas.width = totalW;
      canvas.height = totalH;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, totalW, totalH);
      ctx.fillStyle = color;

      const svgRects = [];
      encoded.modules.forEach((bit, idx) => {
        if (bit) {
          const x = pad + idx * barW;
          ctx.fillRect(x, pad, barW, barH);
          svgRects.push(`<rect x="${x}" y="${pad}" width="${barW}" height="${barH}" fill="${color}"/>`);
        }
      });

      if (showLbl) {
        ctx.font = 'bold 16px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(encoded.text, totalW / 2, pad + barH + 20);
      }

      const textNode = showLbl
        ? `<text x="${totalW / 2}" y="${pad + barH + 20}" text-anchor="middle" font-family="monospace" font-size="16" font-weight="bold" fill="${color}">${escapeHtml(encoded.text)}</text>`
        : '';
      lastSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}"><rect width="${totalW}" height="${totalH}" fill="#ffffff"/>${svgRects.join('')}${textNode}</svg>`;
    }

    document.getElementById('bcType').onchange = (e) => {
      document.getElementById('bcValue').value = e.target.value === 'ean13' ? '890123456789' : 'MM-INV-2026';
      renderBarcode();
    };
    ['bcValue', 'bcScale', 'bcHeight', 'bcColor', 'bcLabel'].forEach((id) => {
      document.getElementById(id).oninput = renderBarcode;
      document.getElementById(id).onchange = renderBarcode;
    });
    renderBarcode();

    document.getElementById('bcDlPng').onclick = async () => {
      if (!lastSvg) return showToast('Fix barcode input first', 'error');
      const blob = await canvasToBlobAsync(canvas, 'image/png', 1);
      downloadFileAndSave(blob, 'barcode.png', 'barcode-gen');
    };
    document.getElementById('bcDlSvg').onclick = () => {
      if (!lastSvg) return showToast('Fix barcode input first', 'error');
      downloadFileAndSave(new Blob([lastSvg], { type: 'image/svg+xml' }), 'barcode.svg', 'barcode-gen');
    };
  };

  // ── 2. EXIF & MEDIA INSPECTOR ───────────────────────────────────────────────
  T['exif-viewer'] = function (container) {
    let currentFile = null;
    container.innerHTML = `
      <div class="info-box"><h3>🔎 EXIF &amp; Media Inspector</h3><p>Inspect hidden camera EXIF tags, GPS coordinates, JFIF/PNG DPI headers, PDF page metadata, and SHA-256 checksums locally.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🔎</div><h3>Drop any Image, PDF, Audio, or Video file</h3><p>JPG, PNG, WebP, PDF, MP3, MP4</p><input type="file" id="fileInput"></div>
      <div id="exifReport"></div>`;

    async function sha256Hex(ab) {
      if (!crypto || !crypto.subtle) return 'Unavailable on non-secure origin';
      const hash = await crypto.subtle.digest('SHA-256', ab);
      return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    window.setupFileUpload(async (files) => {
      const f = files[0];
      if (!f) return;
      currentFile = f;
      const ab = await f.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const hashHex = await sha256Hex(ab);

      const rows = [
        ['File Name', f.name],
        ['File Size', `${Q.formatBytes(f.size)} (${f.size.toLocaleString()} bytes)`],
        ['MIME Type', f.type || 'unknown'],
        ['Last Modified', new Date(f.lastModified).toLocaleString()],
        ['SHA-256', hashHex],
      ];

      let extraHtml = '';
      if (f.type.startsWith('image/')) {
        try {
          const img = await loadImg(f);
          rows.push(['Dimensions', `${img.width} × ${img.height} px`]);
        } catch { /* ignore */ }

        const jpgExif = M.parseExifFromJpeg(bytes);
        if (jpgExif.format === 'JPEG') {
          if (jpgExif.jfifDpi) {
            rows.push(['JFIF DPI', `${jpgExif.jfifDpi.x} × ${jpgExif.jfifDpi.y} (unit=${jpgExif.jfifDpi.units})`]);
          }
          for (const [k, v] of Object.entries(jpgExif.tags)) {
            rows.push([`EXIF: ${k}`, Array.isArray(v) ? v.join(', ') : String(v)]);
          }
          if (jpgExif.gps) {
            rows.push(['GPS Coordinates', `${jpgExif.gps.lat}, ${jpgExif.gps.lon}`]);
            extraHtml += `<div class="warning-box" style="margin-top:14px"><h3>📍 GPS Location Detected</h3><p>Latitude: ${jpgExif.gps.lat}, Longitude: ${jpgExif.gps.lon} — <a href="https://maps.google.com/?q=${jpgExif.gps.lat},${jpgExif.gps.lon}" target="_blank" rel="noopener" style="color:var(--primary);font-weight:700">Open in Maps ↗</a></p></div>`;
          }
        }
        const pngInfo = M.parsePngChunks(bytes);
        if (pngInfo) {
          rows.push(['PNG Bit Depth / Color', `${pngInfo.bitDepth}-bit (type ${pngInfo.colorType})`]);
          rows.push(['PNG Chunks', pngInfo.chunks.join(', ')]);
          if (pngInfo.dpi) rows.push(['PNG pHYs DPI', `${pngInfo.dpi.x} × ${pngInfo.dpi.y} DPI`]);
          for (const [k, v] of Object.entries(pngInfo.text)) rows.push([`PNG tEXt (${k})`, v]);
        }
        extraHtml += `<button class="btn-primary" id="inspectorStripBtn" style="margin-top:14px">🔒 Strip All EXIF &amp; Download Clean Copy</button>`;
      } else if (f.name.toLowerCase().endsWith('.pdf')) {
        try {
          const doc = await PDFLib.PDFDocument.load(ab);
          rows.push(['PDF Pages', String(doc.getPageCount())]);
          if (doc.getTitle()) rows.push(['PDF Title', doc.getTitle()]);
          if (doc.getAuthor()) rows.push(['PDF Author', doc.getAuthor()]);
          if (doc.getCreator()) rows.push(['PDF Creator', doc.getCreator()]);
        } catch { /* ignore */ }
      }

      document.getElementById('exifReport').innerHTML = `
        <div class="result-card">
          <table class="data-table"><thead><tr><th>Property</th><th>Value</th></tr></thead>
            <tbody>${rows.map(([k, v]) => `<tr><td style="font-weight:600;width:32%">${escapeHtml(k)}</td><td style="font-family:monospace;word-break:break-all">${escapeHtml(v)}</td></tr>`).join('')}</tbody>
          </table>
          ${extraHtml}
        </div>`;

      const stripBtn = document.getElementById('inspectorStripBtn');
      if (stripBtn) {
        stripBtn.onclick = async () => {
          const img = await loadImg(currentFile);
          const c = document.createElement('canvas');
          c.width = img.width; c.height = img.height;
          c.getContext('2d').drawImage(img, 0, 0);
          const blob = await canvasToBlobAsync(c, 'image/jpeg', 0.94);
          downloadFileAndSave(blob, Q.replaceExtension(currentFile.name, '_clean.jpg'), 'exif-viewer');
        };
      }
    });
  };

  // ── 3. BASE64 & SVG CONVERTER ───────────────────────────────────────────────
  T['base64-svg'] = function (container) {
    container.innerHTML = `
      <div class="info-box"><h3>💻 Base64 &amp; SVG Converter</h3><p>Encode any image/file into Data URL / Base64 / CSS snippets, OR rasterize SVG code/files into crisp high-DPI PNG/JPG/WebP.</p></div>
      <div class="filter-buttons">
        <button class="filter-btn active" id="tabB64">File → Base64 / DataURL</button>
        <button class="filter-btn" id="tabSvg">SVG → PNG / JPG / WebP</button>
      </div>
      <div id="b64Pane">
        <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">💻</div><h3>Drop any image or file</h3><p>PNG, JPG, SVG, Font, or Small File</p><input type="file" id="fileInput"></div>
        <div id="b64OutWrap" style="display:none">
          <div class="controls">
            <div class="control-group"><label>Format</label><select id="b64Format"><option value="dataurl">Data URL (data:...)</option><option value="raw">Raw Base64</option><option value="css">CSS background-image</option><option value="html">HTML &lt;img&gt; tag</option></select></div>
          </div>
          <textarea id="b64Textarea" rows="8" style="width:100%;padding:12px;border-radius:10px;background:var(--surface-subtle);color:var(--text-light);border:1px solid var(--border-soft);font-family:monospace;font-size:.82rem"></textarea>
          <div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap">
            <button class="btn-primary" id="b64CopyBtn">📋 Copy Output</button>
            <button class="btn-secondary" id="b64DlBtn">💾 Download .TXT</button>
          </div>
        </div>
      </div>
      <div id="svgPane" style="display:none">
        <div class="controls">
          <div class="control-group"><label>Upload .SVG File (or paste code below)</label><input type="file" id="svgFileInput" accept=".svg,image/svg+xml"></div>
          <div class="control-group"><label>Scale Multiplier</label><select id="svgScale"><option value="1">1x</option><option value="2" selected>2x</option><option value="4">4x (Ultra HD)</option><option value="8">8x Print</option></select></div>
          <div class="control-group"><label>Export Format</label><select id="svgFmt"><option value="png">PNG (Transparent)</option><option value="jpeg">JPG</option><option value="webp">WebP</option></select></div>
        </div>
        <textarea id="svgCodeInput" rows="8" placeholder="<svg xmlns=&quot;http://www.w3.org/2000/svg&quot; viewBox=&quot;0 0 200 200&quot;>...</svg>" style="width:100%;padding:12px;border-radius:10px;background:var(--surface-subtle);color:var(--text-light);border:1px solid var(--border-soft);font-family:monospace;font-size:.84rem"></textarea>
        <div style="margin-top:14px"><button class="btn-primary" id="svgRenderBtn">🖼️ Render &amp; Download Image</button></div>
      </div>`;

    let lastDataUrl = '', lastFilename = 'encoded.txt';
    function updateB64Text() {
      if (!lastDataUrl) return;
      const mode = document.getElementById('b64Format').value;
      const raw = lastDataUrl.split(',')[1] || '';
      const val =
        mode === 'raw' ? raw :
        mode === 'css' ? `background-image: url("${lastDataUrl}");` :
        mode === 'html' ? `<img src="${lastDataUrl}" alt="${escapeHtml(lastFilename)}">` :
        lastDataUrl;
      document.getElementById('b64Textarea').value = val;
    }

    window.setupFileUpload((files) => {
      const f = files[0];
      if (!f) return;
      lastFilename = f.name;
      const r = new FileReader();
      r.onload = (e) => {
        lastDataUrl = String(e.target.result || '');
        document.getElementById('b64OutWrap').style.display = 'block';
        updateB64Text();
      };
      r.readAsDataURL(f);
    });
    document.getElementById('b64Format').onchange = updateB64Text;
    document.getElementById('b64CopyBtn').onclick = () => {
      navigator.clipboard?.writeText(document.getElementById('b64Textarea').value).then(() => showToast('Copied Base64 snippet!'));
    };
    document.getElementById('b64DlBtn').onclick = () => {
      const txt = document.getElementById('b64Textarea').value;
      downloadFileAndSave(new Blob([txt], { type: 'text/plain' }), Q.replaceExtension(lastFilename, '_base64.txt'), 'base64-svg');
    };

    document.getElementById('tabB64').onclick = () => {
      document.getElementById('tabB64').classList.add('active');
      document.getElementById('tabSvg').classList.remove('active');
      document.getElementById('b64Pane').style.display = 'block';
      document.getElementById('svgPane').style.display = 'none';
    };
    document.getElementById('tabSvg').onclick = () => {
      document.getElementById('tabSvg').classList.add('active');
      document.getElementById('tabB64').classList.remove('active');
      document.getElementById('svgPane').style.display = 'block';
      document.getElementById('b64Pane').style.display = 'none';
    };

    document.getElementById('svgFileInput').onchange = async (e) => {
      if (e.target.files[0]) document.getElementById('svgCodeInput').value = await e.target.files[0].text();
    };
    document.getElementById('svgRenderBtn').onclick = async () => {
      const code = document.getElementById('svgCodeInput').value.trim();
      if (!code.includes('<svg')) return showToast('Paste valid <svg> markup first', 'error');
      const scale = parseInt(document.getElementById('svgScale').value, 10) || 2;
      const fmt = document.getElementById('svgFmt').value;
      const svgBlob = new Blob([code], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      try {
        const img = await window.loadImgFromUrl(url);
        const w = Math.max(64, (img.width || 512) * scale);
        const h = Math.max(64, (img.height || 512) * scale);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        if (fmt === 'jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
        ctx.drawImage(img, 0, 0, w, h);
        const blob = await canvasToBlobAsync(c, `image/${fmt}`, 0.95);
        downloadFileAndSave(blob, `svg_render_${scale}x.${fmt === 'jpeg' ? 'jpg' : fmt}`, 'base64-svg');
      } finally {
        URL.revokeObjectURL(url);
      }
    };
  };

  // ── 4. BATCH FILE RENAMER ───────────────────────────────────────────────────
  T['batch-rename'] = function (container) {
    container.innerHTML = `
      <div class="info-box"><h3>🏷️ Batch File Renamer</h3><p>Rename dozens of files at once using tokens like <code>{name}</code>, <code>{num:3}</code> (001, 002…), and <code>{date}</code>, then export all as a clean ZIP.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🏷️</div><h3>Drop multiple files here</h3><p>Any file type supported</p><input type="file" id="fileInput" multiple></div>
      <div class="controls">
        <div class="control-group"><label>Naming Pattern</label><input type="text" id="renPattern" value="MM_{date}_{num:3}_{name}"></div>
        <div class="control-group"><label>Start Number</label><input type="number" id="renStart" value="1" min="0"></div>
        <div class="control-group"><label>Find Text (optional)</label><input type="text" id="renFind" placeholder="e.g. IMG_"></div>
        <div class="control-group"><label>Replace With</label><input type="text" id="renReplace" placeholder="e.g. invoice_"></div>
        <div class="control-group"><label>Case Style</label><select id="renCase"><option value="keep">Keep Original</option><option value="lower">lowercase</option><option value="upper">UPPERCASE</option><option value="kebab">kebab-case</option><option value="snake">snake_case</option></select></div>
      </div>
      <div id="renPreviewTable"></div>
      <button class="btn-primary" id="processBtn" disabled>📦 Rename &amp; Download ZIP</button>`;

    function getOptions() {
      return {
        pattern: document.getElementById('renPattern').value,
        startNum: parseInt(document.getElementById('renStart').value, 10) || 1,
        find: document.getElementById('renFind').value,
        replace: document.getElementById('renReplace').value,
        caseMode: document.getElementById('renCase').value,
      };
    }

    function renderTable() {
      const box = document.getElementById('renPreviewTable');
      if (!window.selectedFiles.length) { box.innerHTML = ''; return; }
      const opts = getOptions();
      const rows = window.selectedFiles.map((f, idx) => {
        const nextName = M.formatRenamePattern(f.name, idx, opts);
        return `<tr><td>${escapeHtml(f.name)}</td><td>→</td><td style="color:var(--success);font-weight:600">${escapeHtml(nextName)}</td></tr>`;
      });
      box.innerHTML = `<div class="result-card" style="margin-bottom:18px"><table class="data-table"><thead><tr><th>Original Name</th><th></th><th>New Name</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
    }

    window.setupFileUpload(renderTable);
    ['renPattern', 'renStart', 'renFind', 'renReplace', 'renCase'].forEach((id) => {
      document.getElementById(id).oninput = renderTable;
      document.getElementById(id).onchange = renderTable;
    });

    document.getElementById('processBtn').onclick = async () => {
      const zip = new JSZip();
      const opts = getOptions();
      const used = new Set();
      for (let i = 0; i < window.selectedFiles.length; i++) {
        const f = window.selectedFiles[i];
        let newName = M.formatRenamePattern(f.name, i, opts);
        if (used.has(newName)) {
          const dot = newName.lastIndexOf('.');
          newName = dot > 0 ? `${newName.slice(0, dot)}_${i + 1}${newName.slice(dot)}` : `${newName}_${i + 1}`;
        }
        used.add(newName);
        zip.file(newName, await f.arrayBuffer());
      }
      const zBlob = await zip.generateAsync({ type: 'blob' });
      downloadFileAndSave(zBlob, 'renamed_files.zip', 'batch-rename');
    };
  };
})();
