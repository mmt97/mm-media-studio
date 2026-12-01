/**
 * MM Media Studio Pro v3.0 — Core Shell, Registry, Search/Filter, Routing, History & File Helpers
 */
(function () {
  window.MMTools = window.MMTools || {};
  window.selectedFiles = [];
  window.currentTool = '';

  const CATEGORY_META = [
    { id: 'pdf-v3', icon: '📄', title: 'PDF & Document Suite (New in v3.0)' },
    { id: 'creative-v3', icon: '🎨', title: 'Creative & Image Studio (New in v3.0)' },
    { id: 'media-v3', icon: '🎬', title: 'Audio & Video Studio (New in v3.0)' },
    { id: 'utility-v3', icon: '⚙️', title: 'Utility & Office Pack (New in v3.0)' },
    { id: 'new-v2', icon: '✨', title: 'v2.0 Enhanced Tools' },
    { id: 'pro', icon: '💼', title: 'Professional Business Tools' },
    { id: 'standard', icon: '🛠️', title: 'Standard Media Tools' },
  ];

  const TOOL_REGISTRY = [
    // ── PDF & DOCUMENT SUITE (v3.0) ──
    { id: 'pdf-multi-merge', title: 'Merge Multiple PDFs', icon: '📚', cat: 'pdf-v3', badge: 'v3.0', desc: 'Combine multiple PDF documents in custom order into one PDF file', keywords: 'pdf merge combine join documents' },
    { id: 'pdf-split', title: 'PDF Splitter & Extractor', icon: '✂️', cat: 'pdf-v3', badge: 'v3.0', desc: 'Extract page ranges (e.g. 1-3, 5) or split every page into separate PDFs (ZIP)', keywords: 'pdf split extract pages range separate' },
    { id: 'pdf-to-images', title: 'PDF to Images', icon: '🖼️', cat: 'pdf-v3', badge: 'v3.0', desc: 'Render PDF pages at 1x/2x/3x resolution to PNG or JPG with instant ZIP export', keywords: 'pdf image png jpg render export' },
    { id: 'pdf-rotate', title: 'PDF Page Rotator', icon: '🔄', cat: 'pdf-v3', badge: 'v3.0', desc: 'Rotate individual or all PDF pages 90°, 180°, or 270° with live page thumbnails', keywords: 'pdf rotate orientation landscape portrait' },
    { id: 'ocr-extract', title: 'OCR Text Extractor', icon: '🔍', cat: 'pdf-v3', badge: 'v3.0', desc: 'Extract editable text from images or scanned PDFs client-side via Tesseract.js', keywords: 'ocr text scan extract copy tesseract pdf' },
    { id: 'id-card-merge', title: 'ID Card Front+Back Merger', icon: '🪪', cat: 'pdf-v3', badge: 'v3.0', desc: 'Place front & back of Aadhaar, PAN, License on print-ready A4 PDF/JPG', keywords: 'id card aadhaar pan front back merge print a4' },

    // ── CREATIVE & IMAGE STUDIO (v3.0) ──
    { id: 'collage-maker', title: 'Photo Collage Maker', icon: '🧩', cat: 'creative-v3', badge: 'v3.0', desc: 'Arrange 2–9 photos into customizable grid & hero layouts with gaps and rounded corners', keywords: 'collage grid photo layout frames' },
    { id: 'image-annotator', title: 'Image Annotator & Redactor', icon: '🖍️', cat: 'creative-v3', badge: 'v3.0', desc: 'Draw arrows, boxes, text callouts, and blur/pixelate sensitive data on screenshots', keywords: 'annotate draw arrow blur redact pixelate hide' },
    { id: 'bg-remover', title: 'Smart Background Remover', icon: '🪄', cat: 'creative-v3', badge: 'v3.0', desc: 'Click backdrop or auto-edge flood-fill & chroma-key to make backgrounds transparent', keywords: 'background remove transparent chroma key png' },
    { id: 'favicon-pack', title: 'Favicon & App Icon Pack', icon: '🌐', cat: 'creative-v3', badge: 'v3.0', desc: 'Generate real multi-size favicon.ico, Apple Touch, PWA 192/512 PNGs & HTML snippet', keywords: 'favicon ico pwa icon apple touch manifest' },

    // ── AUDIO & VIDEO STUDIO (v3.0) ──
    { id: 'media-trimmer', title: 'Video & Audio Trimmer', icon: '🎞️', cat: 'media-v3', badge: 'v3.0', desc: 'Trim audio to lossless WAV or clip video segments to WebM directly in browser', keywords: 'trim cut video audio clip wav webm' },
    { id: 'video-to-gif', title: 'Video to GIF Maker', icon: '🌀', cat: 'media-v3', badge: 'v3.0', desc: 'Convert video clips to looping animated GIF89a with FPS, width & speed controls', keywords: 'video gif animated loop boomerang' },
    { id: 'extract-audio', title: 'Extract Audio from Video', icon: '🎵', cat: 'media-v3', badge: 'v3.0', desc: 'Extract clean PCM WAV audio from video files with waveform preview & normalization', keywords: 'extract audio video mp4 wav sound' },
    { id: 'audio-converter', title: 'Audio Converter & Speed', icon: '🔊', cat: 'media-v3', badge: 'v3.0', desc: 'Convert audio to WAV/WebM, adjust speed/pitch (0.5x–2.0x), and normalize volume', keywords: 'audio convert wav speed pitch normalize' },

    // ── UTILITY & OFFICE PACK (v3.0) ──
    { id: 'barcode-gen', title: 'Barcode Generator', icon: '📊', cat: 'utility-v3', badge: 'v3.0', desc: 'Create scannable Code 128 & EAN-13 barcodes for SKUs, invoices, and inventory (PNG/SVG)', keywords: 'barcode code128 ean13 sku label svg' },
    { id: 'exif-viewer', title: 'EXIF & Media Inspector', icon: '🔎', cat: 'utility-v3', badge: 'v3.0', desc: 'Inspect camera EXIF tags, GPS coordinates, PNG/JPEG DPI headers & SHA-256 checksum', keywords: 'exif metadata gps camera dpi inspector sha256' },
    { id: 'base64-svg', title: 'Base64 & SVG Converter', icon: '💻', cat: 'utility-v3', badge: 'v3.0', desc: 'Convert files to Base64/DataURL/CSS or render SVG code/files to crisp high-res PNG/JPG', keywords: 'base64 dataurl svg png convert code' },
    { id: 'batch-rename', title: 'Batch File Renamer', icon: '🏷️', cat: 'utility-v3', badge: 'v3.0', desc: 'Bulk rename files with sequence numbering, date tokens, find/replace & ZIP export', keywords: 'rename batch bulk files sequence zip' },

    // ── V2.0 ENHANCED TOOLS ──
    { id: 'perspective', title: 'Perspective Corrector', icon: '📐', cat: 'new-v2', badge: 'FIXED', desc: 'True projective 4-point homography fix to straighten skewed document scans', keywords: 'perspective skew straighten document scan' },
    { id: 'before-after', title: 'Before/After Preview', icon: '👁️', cat: 'new-v2', badge: 'NEW', desc: 'Interactive drag-slider comparison for any two original vs processed images', keywords: 'before after compare slider diff' },
    { id: 'signature-pad', title: 'Signature Pad → PDF', icon: '✒️', cat: 'new-v2', badge: 'FIXED', desc: 'Draw signature (transparent or white), undo strokes, and embed at custom X/Y in PDF', keywords: 'signature pad draw sign pdf' },
    { id: 'pdf-reorder', title: 'PDF Page Reorder', icon: '🔀', cat: 'new-v2', badge: 'FIXED', desc: 'Real PDF page thumbnails — drag to reorder, rotate, duplicate, or delete pages', keywords: 'pdf reorder arrange delete pages thumbnails' },
    { id: 'social-resize', title: 'Social Media Resizer', icon: '📱', cat: 'new-v2', badge: 'NEW', desc: 'One-click resize with Cover/Contain mode for WhatsApp, Instagram, LinkedIn & YouTube', keywords: 'social media resize instagram youtube linkedin whatsapp' },
    { id: 'color-picker', title: 'Color Picker & Palette', icon: '🎨', cat: 'new-v2', badge: 'NEW', desc: 'Click any image to sample HEX/RGB/HSL and export dominant palette CSS/JSON', keywords: 'color picker eyedropper palette hex rgb' },

    // ── PRO BUSINESS TOOLS ──
    { id: 'signature-extract', title: 'Signature Extractor', icon: '✍️', cat: 'pro', badge: 'PRO', desc: 'Extract ink signatures with live preview & ink boost into clean transparent PNGs', keywords: 'signature extract ink transparent stamp' },
    { id: 'batch-pdf-watermark', title: 'Batch PDF Watermark', icon: '📋', cat: 'pro', badge: 'PRO', desc: 'Stamp AUDITED, PAID, CONFIDENTIAL or custom angled text across multiple PDFs', keywords: 'pdf watermark stamp audited paid batch' },
    { id: 'dpi-control', title: 'DPI Controller', icon: '🔬', cat: 'pro', badge: 'PRO', desc: 'Write genuine 200/300/600 DPI metadata headers (JFIF/pHYs) for GST & Govt portals', keywords: 'dpi gst government portal 200 300 jfif png' },
    { id: 'invoice-scanner', title: 'Invoice Scanner', icon: '📄', cat: 'pro', badge: 'PRO', desc: 'Optimize receipt photos with contrast/B&W boost into compact Tally-ready A4 PDFs', keywords: 'invoice receipt scanner tally grayscale pdf' },
    { id: 'interactive-crop', title: 'Interactive Crop', icon: '✂️', cat: 'pro', badge: 'PRO', desc: 'Precision drag & touch crop with aspect presets and live pixel size readout', keywords: 'crop aspect ratio cut passport' },
    { id: 'zip-export', title: 'Batch ZIP Export', icon: '🗜️', cat: 'pro', badge: 'PRO', desc: 'Batch compress, resize, convert, or strip EXIF across images and download as ZIP', keywords: 'batch zip export compress convert' },

    // ── STANDARD TOOLS ──
    { id: 'compress', title: 'Smart Compress', icon: '⚡', cat: 'standard', desc: 'Compress images (manual or target KB size) & optimize PDFs with size savings stats', keywords: 'compress optimize kb mb size image pdf' },
    { id: 'resize', title: 'Image Resizer', icon: '📏', cat: 'standard', desc: 'Resize images with aspect-ratio lock, % scaling, and FHD/4K presets', keywords: 'resize dimensions scale width height' },
    { id: 'convert', title: 'Format Converter', icon: '🔁', cat: 'standard', desc: 'Convert between JPG, PNG, and WebP with transparency background fill option', keywords: 'convert jpg png webp format' },
    { id: 'pdf-merge', title: 'PDF Image Suite', icon: '📑', cat: 'standard', desc: 'Merge images into PDF (Auto/A4/Letter) OR split any PDF back into PNG/JPG images', keywords: 'pdf images merge split' },
    { id: 'watermark', title: 'Image Watermark', icon: '©️', cat: 'standard', desc: 'Add custom text OR uploaded image/logo watermarks with position, tile & opacity', keywords: 'watermark logo text protect image' },
    { id: 'filters', title: 'Filters & Effects', icon: '🌈', cat: 'standard', desc: 'Apply B&W, Sepia, Vintage, Warm/Cool, Invert, Blur, Brightness, Contrast & Hue', keywords: 'filters effects brightness contrast sepia grayscale' },
    { id: 'passport', title: 'Passport Photo & Sheet', icon: '🪪', cat: 'standard', desc: 'Create India/US/UK/Schengen passport photos + 4x6 printable cut-guide sheet', keywords: 'passport photo print 4x6 india usa uk' },
    { id: 'qr', title: 'QR Generator', icon: '📲', cat: 'standard', desc: 'Generate PNG & SVG QR codes for URLs, WiFi, vCard Contacts, UPI Payments & Email', keywords: 'qr code wifi vcard upi payment svg' },
    { id: 'metadata', title: 'EXIF Remover', icon: '🔒', cat: 'standard', desc: 'Strip GPS, camera model, and privacy metadata from images cleanly', keywords: 'exif privacy metadata strip remove gps' },
  ];

  const TOOL_MAP = Object.fromEntries(TOOL_REGISTRY.map((t) => [t.id, t]));
  window.toolData = TOOL_MAP;

  let activeCategory = 'all';
  let searchQuery = '';
  let favorites = new Set(JSON.parse(localStorage.getItem('mm_favorites') || '[]'));

  // Configure PDF.js worker cleanly if available
  if (typeof pdfjsLib !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  // ── TOASTS ───────────────────────────────────────────────────────────────────
  window.showToast = function (message, type = 'success', duration = 3400) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity .25s';
      setTimeout(() => el.remove(), 260);
    }, duration);
  };

  // ── THEME & PARTICLES ────────────────────────────────────────────────────────
  window.toggleTheme = function () {
    const b = document.body;
    const t = b.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    b.setAttribute('data-theme', t);
    document.getElementById('themeIcon').textContent = t === 'dark' ? '☀️' : '🌙';
    document.getElementById('themeText').textContent = t === 'dark' ? 'Light Mode' : 'Dark Mode';
    localStorage.setItem('theme', t);
  };

  function initParticles() {
    const pc = document.getElementById('particles');
    if (!pc || pc.children.length) return;
    for (let i = 0; i < 18; i++) {
      const p = document.createElement('div');
      p.className = 'particle';
      p.style.left = Math.random() * 100 + '%';
      p.style.top = Math.random() * 100 + '%';
      p.style.animationDelay = Math.random() * 20 + 's';
      pc.appendChild(p);
    }
  }

  // ── CATALOG, SEARCH & FAVORITES ──────────────────────────────────────────────
  function saveFavorites() {
    localStorage.setItem('mm_favorites', JSON.stringify(Array.from(favorites)));
  }

  window.toggleFavorite = function (toolId, ev) {
    if (ev) ev.stopPropagation();
    if (favorites.has(toolId)) favorites.delete(toolId);
    else favorites.add(toolId);
    saveFavorites();
    renderPills();
    renderCatalog();
    updateWsFavButton();
  };

  window.toggleCurrentToolFavorite = function () {
    if (!window.currentTool) return;
    window.toggleFavorite(window.currentTool);
  };

  function updateWsFavButton() {
    const btn = document.getElementById('wsFavBtn');
    if (!btn || !window.currentTool) return;
    const isFav = favorites.has(window.currentTool);
    btn.textContent = isFav ? '★ Favorited' : '☆ Favorite';
    btn.classList.toggle('active', isFav);
  }

  function renderPills() {
    const wrap = document.getElementById('categoryPills');
    if (!wrap) return;
    const pills = [
      { id: 'all', label: `All (${TOOL_REGISTRY.length})` },
      { id: 'favorites', label: `⭐ Favorites (${favorites.size})` },
      { id: 'pdf-v3', label: '📄 PDF & Docs' },
      { id: 'creative-v3', label: '🎨 Creative' },
      { id: 'media-v3', label: '🎬 Audio & Video' },
      { id: 'utility-v3', label: '⚙️ Utilities' },
      { id: 'new-v2', label: '✨ v2.0 Tools' },
      { id: 'pro', label: '💼 Pro' },
      { id: 'standard', label: '🛠️ Standard' },
    ];
    wrap.innerHTML = pills
      .map(
        (p) =>
          `<button class="cat-pill${activeCategory === p.id ? ' active' : ''}" onclick="setCategoryFilter('${p.id}')">${p.label}</button>`
      )
      .join('');
  }

  window.setCategoryFilter = function (cat) {
    activeCategory = cat;
    renderPills();
    renderCatalog();
  };

  window.onSearchTools = function (val) {
    searchQuery = String(val || '').trim().toLowerCase();
    const clr = document.getElementById('searchClearBtn');
    if (clr) clr.classList.toggle('visible', searchQuery.length > 0);
    renderCatalog();
  };

  window.clearToolSearch = function () {
    const input = document.getElementById('toolSearchInput');
    if (input) input.value = '';
    window.onSearchTools('');
  };

  function matchesFilter(tool) {
    if (activeCategory === 'favorites' && !favorites.has(tool.id)) return false;
    if (activeCategory !== 'all' && activeCategory !== 'favorites' && tool.cat !== activeCategory) return false;
    if (!searchQuery) return true;
    const hay = `${tool.title} ${tool.desc} ${tool.keywords} ${tool.id}`.toLowerCase();
    return searchQuery.split(/\s+/).every((term) => hay.includes(term));
  }

  function renderCatalog() {
    const root = document.getElementById('toolsCatalog');
    const stats = document.getElementById('filterStats');
    if (!root) return;

    const matching = TOOL_REGISTRY.filter(matchesFilter);
    if (stats) stats.textContent = `Showing ${matching.length} of ${TOOL_REGISTRY.length} tools`;

    if (!matching.length) {
      root.innerHTML = `<div class="empty-catalog"><h3>No matching tools</h3><p style="margin-top:8px">Try another search term or switch to "All".</p></div>`;
      return;
    }

    const sectionsHtml = CATEGORY_META.map((cat) => {
      const catTools = matching.filter((t) => t.cat === cat.id);
      if (!catTools.length) return '';
      const cards = catTools
        .map((t) => {
          const cardCls =
            t.badge === 'PRO' ? 'pro-feature' : t.badge === 'v3.0' ? 'v3-feature' : t.badge ? 'new-feature' : '';
          const badgeCls =
            t.badge === 'PRO' ? 'badge-pro' : t.badge === 'v3.0' ? 'badge-v3' : 'badge-new';
          const badgeHtml = t.badge ? `<span class="tool-badge ${badgeCls}">${t.badge}</span>` : '';
          const isFav = favorites.has(t.id);
          return `
            <div class="tool-card ${cardCls}" data-tool="${t.id}" onclick="openTool('${t.id}')">
              ${badgeHtml}
              <button class="fav-btn${isFav ? ' active' : ''}" onclick="toggleFavorite('${t.id}', event)" title="Favorite">${isFav ? '★' : '☆'}</button>
              <span class="tool-icon">${t.icon}</span>
              <h3>${t.title}</h3>
              <p>${t.desc}</p>
            </div>`;
        })
        .join('');
      return `
        <div class="category-section">
          <div class="category-header">
            <span class="category-icon">${cat.icon}</span>
            <h2>${cat.title}</h2>
            <span class="category-count">${catTools.length}</span>
          </div>
          <div class="tools-grid">${cards}</div>
        </div>`;
    }).join('');

    root.innerHTML = sectionsHtml;
  }

  // ── NAVIGATION & ?tool= ROUTING ──────────────────────────────────────────────
  function updateUrlParam(toolId) {
    if (window.location.protocol === 'file:') return;
    try {
      const url = new URL(window.location.href);
      if (toolId) url.searchParams.set('tool', toolId);
      else url.searchParams.delete('tool');
      window.history.pushState({ tool: toolId || null }, '', url.toString());
    } catch {
      // Ignore history restrictions in sandboxed environments
    }
  }

  window.openTool = function (toolId, pushUrl = true) {
    const meta = TOOL_MAP[toolId];
    if (!meta) return;
    window.currentTool = toolId;
    window.selectedFiles = [];
    document.getElementById('studioFilterBar').style.display = 'none';
    document.getElementById('toolsCatalog').style.display = 'none';
    const ws = document.getElementById('workspace');
    ws.classList.add('active');
    document.getElementById('workspaceTitle').textContent = meta.title;
    document.getElementById('workspaceIcon').textContent = meta.icon;
    updateWsFavButton();

    const content = document.getElementById('workspaceContent');
    content.innerHTML = '';
    const loader = window.MMTools[toolId];
    if (typeof loader === 'function') {
      loader(content);
    } else {
      content.innerHTML = '<div class="warning-box"><h3>Tool unavailable</h3><p>Tool module failed to load.</p></div>';
    }
    if (pushUrl) updateUrlParam(toolId);
    ws.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  window.backToTools = function (pushUrl = true) {
    window.currentTool = '';
    window.selectedFiles = [];
    document.getElementById('workspace').classList.remove('active');
    document.getElementById('workspaceContent').innerHTML = '';
    document.getElementById('studioFilterBar').style.display = 'block';
    document.getElementById('toolsCatalog').style.display = 'block';
    if (pushUrl) updateUrlParam(null);
  };

  window.copyToolLink = function () {
    if (!window.currentTool) return;
    let urlStr = window.location.href;
    if (window.location.protocol !== 'file:') {
      const u = new URL(window.location.href);
      u.searchParams.set('tool', window.currentTool);
      urlStr = u.toString();
    }
    navigator.clipboard?.writeText(urlStr).then(
      () => window.showToast('Tool link copied to clipboard!'),
      () => window.showToast('Copy failed — use browser address bar', 'info')
    );
  };

  window.addEventListener('popstate', () => {
    const t = new URLSearchParams(window.location.search).get('tool');
    if (t && TOOL_MAP[t]) window.openTool(t, false);
    else window.backToTools(false);
  });

  // Keyboard shortcuts: '/' focuses search, 'Escape' closes workspace or history
  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (e.key === '/' && !typing && !window.currentTool) {
      e.preventDefault();
      document.getElementById('toolSearchInput')?.focus();
    } else if (e.key === 'Escape') {
      const hp = document.getElementById('historyPanel');
      if (hp && hp.classList.contains('open')) {
        hp.classList.remove('open');
      } else if (window.currentTool && !typing) {
        window.backToTools();
      }
    }
  });

  // ── HISTORY (IndexedDB) ──────────────────────────────────────────────────────
  let historyDB = null;
  function openHistoryDB() {
    if (historyDB) return Promise.resolve(historyDB);
    return new Promise((res) => {
      try {
        const req = indexedDB.open('mmstudio_history', 1);
        req.onupgradeneeded = (e) => {
          e.target.result.createObjectStore('files', { keyPath: 'id', autoIncrement: true });
        };
        req.onsuccess = (e) => {
          historyDB = e.target.result;
          res(historyDB);
        };
        req.onerror = () => res(null);
      } catch {
        res(null);
      }
    });
  }

  window.saveToHistory = async function (blob, filename, tool) {
    const db = await openHistoryDB();
    if (!db || !blob) return;
    const item = { filename, tool, size: blob.size, date: new Date().toLocaleString(), blob };
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').add(item);
    tx.oncomplete = () => window.renderHistory();
  };

  window.renderHistory = async function () {
    const db = await openHistoryDB();
    if (!db) return;
    const req = db.transaction('files', 'readonly').objectStore('files').getAll();
    req.onsuccess = (e) => {
      const all = e.target.result || [];
      const items = all.slice().reverse().slice(0, 25);
      const list = document.getElementById('historyList');
      const badge = document.getElementById('historyCount');
      if (badge) {
        badge.textContent = String(all.length);
        badge.classList.toggle('visible', all.length > 0);
      }
      if (!list) return;
      if (!items.length) {
        list.innerHTML = '<div class="history-empty">No files processed yet</div>';
        return;
      }
      list.innerHTML = items
        .map(
          (item) => `
          <div class="history-item">
            <div class="history-item-icon">${TOOL_MAP[item.tool]?.icon || '📄'}</div>
            <div class="history-item-info">
              <div class="history-item-name" title="${escapeHtml(item.filename)}">${escapeHtml(item.filename)}</div>
              <div class="history-item-meta">${window.MMQrFormat.formatBytes(item.size)} · ${escapeHtml(item.date)}</div>
            </div>
            <button class="history-dl" onclick="reDownload(${item.id})">↓</button>
          </div>`
        )
        .join('');
    };
  };

  window.reDownload = async function (id) {
    const db = await openHistoryDB();
    if (!db) return;
    const req = db.transaction('files', 'readonly').objectStore('files').get(id);
    req.onsuccess = (e) => {
      if (e.target.result) window.downloadFile(e.target.result.blob, e.target.result.filename);
    };
  };

  window.clearHistory = async function () {
    const db = await openHistoryDB();
    if (!db) return;
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').clear();
    tx.oncomplete = () => window.renderHistory();
  };

  window.toggleHistory = function () {
    document.getElementById('historyPanel')?.classList.toggle('open');
  };

  // ── SHARED FILE, DOWNLOAD, SCRIPT & CANVAS UTILITIES ─────────────────────────
  window.escapeHtml = function (str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  };

  window.setupFileUpload = function (onFilesReady) {
    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('fileInput');
    if (!dropZone || !fileInput) return;
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('dragover');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('dragover');
      handleFiles(Array.from(e.dataTransfer.files), onFilesReady);
    });
    fileInput.addEventListener('change', (e) => handleFiles(Array.from(e.target.files), onFilesReady));
  };

  function handleFiles(files, onFilesReady) {
    if (!files || !files.length) return;
    window.selectedFiles = files;
    renderPreviewGrid();
    const processBtn = document.getElementById('processBtn');
    if (processBtn) processBtn.disabled = files.length === 0;
    if (typeof onFilesReady === 'function') onFilesReady(files);
  }

  function renderPreviewGrid() {
    const previewGrid = document.getElementById('previewGrid');
    if (!previewGrid) return;
    previewGrid.innerHTML = '';
    window.selectedFiles.forEach((file, idx) => {
      const item = document.createElement('div');
      item.className = 'preview-item';
      const meta = `<div class="filemeta">${window.MMQrFormat.formatBytes(file.size)}</div>`;
      if (file.type && file.type.startsWith('image/')) {
        const url = URL.createObjectURL(file);
        item.innerHTML = `<img src="${url}" onload="URL.revokeObjectURL(this.src)"><div class="filename">${escapeHtml(file.name)}</div>${meta}<button class="remove-btn" onclick="removeFile(${idx})">×</button>`;
      } else {
        const icon = file.name.toLowerCase().endsWith('.pdf') ? '📄' : file.type.startsWith('video/') ? '🎬' : file.type.startsWith('audio/') ? '🎵' : '📁';
        item.innerHTML = `<div style="padding:34px 10px;text-align:center"><div style="font-size:36px;margin-bottom:8px">${icon}</div><div class="filename">${escapeHtml(file.name)}</div>${meta}</div><button class="remove-btn" onclick="removeFile(${idx})">×</button>`;
      }
      previewGrid.appendChild(item);
    });
  }
  window.renderPreviewGrid = renderPreviewGrid;

  // Fixed: re-renders grid so remaining indices stay accurate
  window.removeFile = function (idx) {
    window.selectedFiles.splice(idx, 1);
    const fi = document.getElementById('fileInput');
    if (fi) fi.value = '';
    renderPreviewGrid();
    const pb = document.getElementById('processBtn');
    if (pb) pb.disabled = window.selectedFiles.length === 0;
  };

  window.downloadFile = function (blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  window.downloadFileAndSave = function (blob, filename, tool) {
    window.downloadFile(blob, filename);
    window.saveToHistory(blob, filename, tool || window.currentTool);
    window.showToast(`Downloaded ${filename}`);
  };

  window.showProgress = function (show) {
    document.getElementById('progressContainer')?.classList.toggle('active', show);
  };

  window.updateProgress = function (pct, text) {
    const f = document.getElementById('progressFill');
    const t = document.getElementById('progressText');
    if (f) f.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (t) t.textContent = text || '';
  };

  window.sleep = function (ms) {
    return new Promise((r) => setTimeout(r, ms));
  };

  window.loadImg = function (file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  };

  window.loadImgFromUrl = function (src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  };

  window.canvasToBlobAsync = function (canvas, type = 'image/png', quality = 0.92) {
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  };

  const loadedScripts = new Map();
  window.loadExternalScript = function (url) {
    if (loadedScripts.has(url)) return loadedScripts.get(url);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.onload = resolve;
      s.onerror = () => reject(new Error(`Failed to load ${url}`));
      document.head.appendChild(s);
    });
    loadedScripts.set(url, p);
    return p;
  };

  window.renderPdfDocWithFallback = async function (arrayBuffer) {
    if (typeof pdfjsLib === 'undefined') {
      throw new Error('PDF.js library did not load.');
    }
    const copyA = arrayBuffer.slice(0);
    const copyB = arrayBuffer.slice(0);
    try {
      return await pdfjsLib.getDocument({ data: copyA }).promise;
    } catch {
      return await pdfjsLib.getDocument({ data: copyB, disableWorker: true }).promise;
    }
  };

  // ── INITIALIZATION ───────────────────────────────────────────────────────────
  window.addEventListener('DOMContentLoaded', () => {
    const t = localStorage.getItem('theme') || 'dark';
    document.body.setAttribute('data-theme', t);
    document.getElementById('themeIcon').textContent = t === 'dark' ? '☀️' : '🌙';
    document.getElementById('themeText').textContent = t === 'dark' ? 'Light Mode' : 'Dark Mode';
    initParticles();
    renderPills();
    renderCatalog();
    window.renderHistory();

    const startTool = new URLSearchParams(window.location.search).get('tool');
    if (startTool && TOOL_MAP[startTool]) {
      window.openTool(startTool, false);
    }
  });
})();
