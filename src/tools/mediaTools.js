/**
 * v3.0 Audio & Video Studio (4 New Tools):
 * - media-trimmer
 * - video-to-gif
 * - extract-audio
 * - audio-converter
 */
(function () {
  const T = window.MMTools;
  const { downloadFileAndSave, showProgress, updateProgress, showToast } = window;
  const M = window.MMMediaUtils;
  const Q = window.MMQrFormat;

  function drawWaveform(canvas, audioBuffer, startSec = 0, endSec = null) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width = canvas.offsetWidth || 720;
    const h = canvas.height = 96;
    ctx.clearRect(0, 0, w, h);
    const data = audioBuffer.getChannelData(0);
    const dur = audioBuffer.duration || 1;
    const end = endSec === null ? dur : endSec;

    // Highlight active trim span
    const x1 = Math.max(0, (startSec / dur) * w);
    const x2 = Math.min(w, (end / dur) * w);
    ctx.fillStyle = 'rgba(195, 7, 63, 0.16)';
    ctx.fillRect(x1, 0, Math.max(0, x2 - x1), h);

    const step = Math.max(1, Math.floor(data.length / w));
    const amp = h / 2;
    for (let x = 0; x < w; x++) {
      let min = 1, max = -1;
      const base = x * step;
      for (let j = 0; j < step && base + j < data.length; j++) {
        const v = data[base + j];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      ctx.fillStyle = x >= x1 && x <= x2 ? '#C3073F' : '#64748b';
      ctx.fillRect(x, (1 + min) * amp, 1, Math.max(1, (max - min) * amp));
    }
  }

  function seekVideo(video, timeSec) {
    return new Promise((resolve) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked);
      video.currentTime = Math.max(0, Math.min(video.duration || 0, timeSec));
    });
  }

  // ── 1. VIDEO & AUDIO TRIMMER ────────────────────────────────────────────────
  T['media-trimmer'] = function (container) {
    let mediaFile = null, isVideo = false, audioBuf = null, mediaDuration = 0, objUrl = '';
    container.innerHTML = `
      <div class="info-box"><h3>🎞️ Video &amp; Audio Trimmer</h3><p>Cut audio clips into lossless <strong>WAV</strong> (instant sample slicing) or trim video segments into <strong>WebM</strong> directly in your browser.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🎞️</div><h3>Drop a Video or Audio file</h3><p>MP4, WebM, MOV, MP3, WAV, OGG, M4A</p><input type="file" id="fileInput" accept="video/*,audio/*"></div>
      <div id="trimWorkspace" style="display:none">
        <video id="trimVideoPreview" class="studio-video" controls style="display:none"></video>
        <audio id="trimAudioPreview" controls style="width:100%;display:none;margin-bottom:10px"></audio>
        <canvas id="trimWaveform" class="waveform-canvas" style="display:none"></canvas>
        <div class="controls">
          <div class="control-group"><label>Start Time (sec)</label><input type="number" id="trimStart" value="0" min="0" step="0.1"></div>
          <div class="control-group"><label>End Time (sec)</label><input type="number" id="trimEnd" value="5" min="0.1" step="0.1"></div>
          <div class="control-group" id="trimMuteWrap" style="display:none"><label>Mute Audio (Video)</label><input type="checkbox" id="trimMute"></div>
        </div>
        <div class="progress-container" id="progressContainer"><div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div><div class="progress-text" id="progressText"></div></div>
        <div style="display:flex;gap:12px;flex-wrap:wrap">
          <button class="btn-secondary" id="trimPreviewSegBtn">▶ Preview Segment</button>
          <button class="btn-primary" id="trimExportBtn">✂️ Export Trimmed Clip</button>
        </div>
      </div>`;

    const vEl = document.getElementById('trimVideoPreview');
    const aEl = document.getElementById('trimAudioPreview');
    const wf = document.getElementById('trimWaveform');
    const sEl = document.getElementById('trimStart');
    const eEl = document.getElementById('trimEnd');

    function refreshWaveform() {
      if (audioBuf && !isVideo) {
        drawWaveform(wf, audioBuf, parseFloat(sEl.value) || 0, parseFloat(eEl.value) || mediaDuration);
      }
    }
    sEl.oninput = refreshWaveform;
    eEl.oninput = refreshWaveform;

    window.setupFileUpload(async (files) => {
      const f = files[0];
      if (!f) return;
      mediaFile = f;
      if (objUrl) URL.revokeObjectURL(objUrl);
      objUrl = URL.createObjectURL(f);
      isVideo = f.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(f.name);
      document.getElementById('dropZone').style.display = 'none';
      document.getElementById('trimWorkspace').style.display = 'block';

      if (isVideo) {
        vEl.style.display = 'block';
        aEl.style.display = 'none';
        wf.style.display = 'none';
        document.getElementById('trimMuteWrap').style.display = 'block';
        vEl.src = objUrl;
        vEl.onloadedmetadata = () => {
          mediaDuration = vEl.duration;
          sEl.value = '0';
          eEl.value = mediaDuration.toFixed(1);
          eEl.max = mediaDuration.toFixed(2);
        };
      } else {
        vEl.style.display = 'none';
        aEl.style.display = 'block';
        wf.style.display = 'block';
        document.getElementById('trimMuteWrap').style.display = 'none';
        aEl.src = objUrl;
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        audioBuf = await ctx.decodeAudioData(await f.arrayBuffer());
        await ctx.close();
        mediaDuration = audioBuf.duration;
        sEl.value = '0';
        eEl.value = mediaDuration.toFixed(1);
        refreshWaveform();
      }
    });

    document.getElementById('trimPreviewSegBtn').onclick = () => {
      const start = Math.max(0, parseFloat(sEl.value) || 0);
      const end = Math.min(mediaDuration, parseFloat(eEl.value) || mediaDuration);
      const player = isVideo ? vEl : aEl;
      player.currentTime = start;
      player.play();
      const stopper = () => {
        if (player.currentTime >= end) {
          player.pause();
          player.removeEventListener('timeupdate', stopper);
        }
      };
      player.addEventListener('timeupdate', stopper);
    };

    document.getElementById('trimExportBtn').onclick = async () => {
      const start = Math.max(0, parseFloat(sEl.value) || 0);
      const end = Math.min(mediaDuration, parseFloat(eEl.value) || mediaDuration);
      if (end <= start) return showToast('End time must be greater than Start time', 'error');

      if (!isVideo && audioBuf) {
        const sr = audioBuf.sampleRate;
        const sSample = Math.floor(start * sr);
        const eSample = Math.min(audioBuf.length, Math.floor(end * sr));
        const channels = [];
        for (let ch = 0; ch < audioBuf.numberOfChannels; ch++) {
          channels.push(audioBuf.getChannelData(ch).subarray(sSample, eSample));
        }
        const wavBytes = M.encodeWavFromChannels(channels, sr);
        downloadFileAndSave(new Blob([wavBytes], { type: 'audio/wav' }), Q.replaceExtension(mediaFile.name, '_trimmed.wav'), 'media-trimmer');
        return;
      }

      // Video trim via Canvas + Audio stream -> MediaRecorder
      if (!window.MediaRecorder) return showToast('MediaRecorder unsupported in this browser', 'error');
      const mute = document.getElementById('trimMute').checked;
      showProgress(true);
      updateProgress(2, 'Preparing video capture...');

      const recVideo = document.createElement('video');
      recVideo.src = objUrl;
      recVideo.muted = mute;
      await new Promise((res) => (recVideo.onloadedmetadata = res));
      const canvas = document.createElement('canvas');
      canvas.width = recVideo.videoWidth || 640;
      canvas.height = recVideo.videoHeight || 360;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(30);

      let audioCtx = null;
      if (!mute) {
        try {
          audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          const srcNode = audioCtx.createMediaElementSource(recVideo);
          const dest = audioCtx.createMediaStreamDestination();
          srcNode.connect(dest);
          dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
        } catch { /* proceed video-only if audio graph restricted */ }
      }

      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
      const chunks = [];
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

      await seekVideo(recVideo, start);
      recorder.start(100);
      recVideo.play();
      const span = end - start;

      await new Promise((resolve) => {
        function step() {
          if (recVideo.currentTime >= end || recVideo.ended) {
            recVideo.pause();
            recorder.stop();
            resolve();
            return;
          }
          ctx.drawImage(recVideo, 0, 0, canvas.width, canvas.height);
          updateProgress(((recVideo.currentTime - start) / span) * 100, `Capturing ${(recVideo.currentTime - start).toFixed(1)}s / ${span.toFixed(1)}s`);
          requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      });

      await new Promise((res) => (recorder.onstop = res));
      if (audioCtx) await audioCtx.close();
      const blob = new Blob(chunks, { type: 'video/webm' });
      downloadFileAndSave(blob, Q.replaceExtension(mediaFile.name, '_trimmed.webm'), 'media-trimmer');
      showProgress(false);
    };
  };

  // ── 2. VIDEO TO GIF MAKER (True Animated GIF89a) ────────────────────────────
  T['video-to-gif'] = function (container) {
    let vidFile = null, objUrl = '', duration = 0;
    container.innerHTML = `
      <div class="info-box"><h3>🌀 Video to Animated GIF89a</h3><p>Samples video frames cleanly into an authentic looping GIF with FPS, resolution, speed, and Boomerang (ping-pong) support.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🌀</div><h3>Drop a Video file</h3><p>MP4, WebM, MOV</p><input type="file" id="fileInput" accept="video/*"></div>
      <div id="gifWorkspace" style="display:none">
        <video id="gifVideo" class="studio-video" controls></video>
        <div class="controls">
          <div class="control-group"><label>Start (sec)</label><input type="number" id="gifStart" value="0" min="0" step="0.1"></div>
          <div class="control-group"><label>End (sec, max 12s clip)</label><input type="number" id="gifEnd" value="4" min="0.2" step="0.1"></div>
          <div class="control-group"><label>Frame Rate (FPS)</label><select id="gifFps"><option value="6">6 FPS (Tiny)</option><option value="10" selected>10 FPS (Balanced)</option><option value="15">15 FPS (Smooth)</option></select></div>
          <div class="control-group"><label>Output Width</label><select id="gifWidth"><option value="320">320px</option><option value="480" selected>480px</option><option value="640">640px</option></select></div>
          <div class="control-group"><label>Boomerang Loop</label><input type="checkbox" id="gifBoomerang"></div>
        </div>
        <div class="progress-container" id="progressContainer"><div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div><div class="progress-text" id="progressText"></div></div>
        <button class="btn-primary" id="gifConvertBtn">🌀 Convert to GIF</button>
        <div id="gifPreviewOut" style="text-align:center;margin-top:20px"></div>
      </div>`;

    const vid = document.getElementById('gifVideo');
    window.setupFileUpload((files) => {
      const f = files[0];
      if (!f) return;
      vidFile = f;
      if (objUrl) URL.revokeObjectURL(objUrl);
      objUrl = URL.createObjectURL(f);
      document.getElementById('dropZone').style.display = 'none';
      document.getElementById('gifWorkspace').style.display = 'block';
      vid.src = objUrl;
      vid.onloadedmetadata = () => {
        duration = vid.duration;
        document.getElementById('gifStart').value = '0';
        document.getElementById('gifEnd').value = Math.min(5, duration).toFixed(1);
      };
    });

    document.getElementById('gifConvertBtn').onclick = async () => {
      if (!vidFile) return;
      const start = Math.max(0, parseFloat(document.getElementById('gifStart').value) || 0);
      const end = Math.min(duration, start + 12, parseFloat(document.getElementById('gifEnd').value) || duration);
      if (end <= start) return showToast('End must be greater than Start', 'error');

      const fps = parseInt(document.getElementById('gifFps').value, 10);
      const outW = parseInt(document.getElementById('gifWidth').value, 10);
      const outH = Math.max(1, Math.round(outW * ((vid.videoHeight || 360) / (vid.videoWidth || 640))));
      const boomerang = document.getElementById('gifBoomerang').checked;

      showProgress(true);
      const c = document.createElement('canvas');
      c.width = outW; c.height = outH;
      const ctx = c.getContext('2d', { willReadFrequently: true });

      const step = 1 / fps;
      const frames = [];
      const totalSteps = Math.max(1, Math.floor((end - start) * fps));
      for (let i = 0; i <= totalSteps; i++) {
        const t = start + i * step;
        if (t > end) break;
        updateProgress((i / totalSteps) * 75, `Sampling frame ${i + 1}/${totalSteps + 1}...`);
        await seekVideo(vid, t);
        ctx.drawImage(vid, 0, 0, outW, outH);
        frames.push(new Uint8ClampedArray(ctx.getImageData(0, 0, outW, outH).data));
      }
      if (boomerang && frames.length > 2) {
        const rev = frames.slice(1, -1).reverse();
        frames.push(...rev);
      }

      updateProgress(85, 'Encoding animated GIF89a...');
      await window.sleep(20);
      const delayCs = Math.max(2, Math.round(100 / fps));
      const gifBytes = M.encodeGif89a(frames, outW, outH, delayCs, 0);
      const blob = new Blob([gifBytes], { type: 'image/gif' });
      const gifUrl = URL.createObjectURL(blob);

      document.getElementById('gifPreviewOut').innerHTML = `
        <img src="${gifUrl}" style="max-width:100%;border-radius:12px;border:2px solid var(--primary)">
        <p style="margin-top:8px;color:var(--text-dim)">${outW}×${outH} · ${frames.length} frames · ${Q.formatBytes(blob.size)}</p>`;
      downloadFileAndSave(blob, Q.replaceExtension(vidFile.name, '.gif'), 'video-to-gif');
      updateProgress(100, 'GIF ready!');
      setTimeout(() => showProgress(false), 1000);
    };
  };

  // ── 3. EXTRACT AUDIO FROM VIDEO ─────────────────────────────────────────────
  T['extract-audio'] = function (container) {
    let vidFile = null;
    container.innerHTML = `
      <div class="info-box"><h3>🎵 Extract Audio from Video</h3><p>Decodes the audio track from MP4/WebM/MOV files into clean PCM WAV with optional normalization and mono downmix.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🎵</div><h3>Drop a Video file</h3><p>MP4, WebM, MOV</p><input type="file" id="fileInput" accept="video/*"></div>
      <div class="controls">
        <div class="control-group"><label>Channels</label><select id="extCh"><option value="stereo">Keep Original (Stereo)</option><option value="mono">Mixdown to Mono</option></select></div>
        <div class="control-group"><label>Sample Rate</label><select id="extSr"><option value="0">Keep Native</option><option value="44100">44,100 Hz (CD)</option><option value="16000">16,000 Hz (Voice)</option></select></div>
        <div class="control-group"><label>Normalize Peak (0 dB)</label><input type="checkbox" id="extNorm" checked></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <canvas id="extWave" class="waveform-canvas" style="display:none"></canvas>
      <audio id="extPlayer" controls style="width:100%;display:none;margin-bottom:14px"></audio>
      <button class="btn-primary" id="processBtn" disabled>🎵 Extract &amp; Download WAV</button>`;

    window.setupFileUpload((files) => { vidFile = files[0] || null; });
    document.getElementById('processBtn').onclick = async () => {
      if (!vidFile) return;
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const decoded = await ctx.decodeAudioData(await vidFile.arrayBuffer());
        await ctx.close();

        const targetSr = parseInt(document.getElementById('extSr').value, 10) || decoded.sampleRate;
        const mono = document.getElementById('extCh').value === 'mono';
        const norm = document.getElementById('extNorm').checked;
        const targetCh = mono ? 1 : decoded.numberOfChannels;

        const offCtx = new OfflineAudioContext(targetCh, Math.ceil(decoded.duration * targetSr), targetSr);
        const src = offCtx.createBufferSource();
        src.buffer = decoded;
        src.connect(offCtx.destination);
        src.start(0);
        const rendered = await offCtx.startRendering();

        const channels = [];
        let peak = 0;
        for (let c = 0; c < rendered.numberOfChannels; c++) {
          const arr = new Float32Array(rendered.getChannelData(c));
          for (let i = 0; i < arr.length; i++) peak = Math.max(peak, Math.abs(arr[i]));
          channels.push(arr);
        }
        if (norm && peak > 0.001) {
          const gain = 0.98 / peak;
          channels.forEach((arr) => { for (let i = 0; i < arr.length; i++) arr[i] *= gain; });
        }

        const wf = document.getElementById('extWave');
        wf.style.display = 'block';
        drawWaveform(wf, rendered);

        const wavBytes = M.encodeWavFromChannels(channels, rendered.sampleRate);
        const blob = new Blob([wavBytes], { type: 'audio/wav' });
        const player = document.getElementById('extPlayer');
        player.style.display = 'block';
        player.src = URL.createObjectURL(blob);
        downloadFileAndSave(blob, Q.replaceExtension(vidFile.name, '_audio.wav'), 'extract-audio');
      } catch (err) {
        showToast(`Could not decode audio: ${err.message || err}`, 'error');
      }
    };
  };

  // ── 4. AUDIO CONVERTER & SPEED STUDIO ───────────────────────────────────────
  T['audio-converter'] = function (container) {
    let audioFile = null, decoded = null;
    container.innerHTML = `
      <div class="info-box"><h3>🔊 Audio Converter &amp; Speed Studio</h3><p>Convert MP3/M4A/OGG/WAV files, adjust speed (0.5×–2.0×), reverse, or normalize loudness.</p></div>
      <div class="drop-zone" id="dropZone"><div class="drop-zone-icon">🔊</div><h3>Drop an Audio file</h3><p>MP3, WAV, OGG, M4A, FLAC, AAC</p><input type="file" id="fileInput" accept="audio/*"></div>
      <div class="controls">
        <div class="control-group"><label>Output Format</label><select id="audFmt"><option value="wav">WAV (Lossless PCM)</option><option value="webm">WebM / Opus (Compact)</option></select></div>
        <div class="control-group"><label>Playback Speed</label><input type="range" id="audSpeed" min="0.5" max="2.0" step="0.05" value="1"><span class="slider-value" id="audSpeedVal">1.00x</span></div>
        <div class="control-group"><label>Normalize Peak</label><input type="checkbox" id="audNorm" checked></div>
        <div class="control-group"><label>Reverse Audio</label><input type="checkbox" id="audReverse"></div>
      </div>
      <div class="preview-grid" id="previewGrid"></div>
      <canvas id="audWave" class="waveform-canvas" style="display:none"></canvas>
      <button class="btn-primary" id="processBtn" disabled>🔊 Process &amp; Convert</button>`;

    document.getElementById('audSpeed').oninput = (e) => {
      document.getElementById('audSpeedVal').textContent = `${Number(e.target.value).toFixed(2)}x`;
    };
    window.setupFileUpload(async (files) => {
      audioFile = files[0] || null;
      if (!audioFile) return;
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        decoded = await ctx.decodeAudioData(await audioFile.arrayBuffer());
        await ctx.close();
        const wf = document.getElementById('audWave');
        wf.style.display = 'block';
        drawWaveform(wf, decoded);
      } catch {
        showToast('Could not decode audio file', 'error');
      }
    });

    document.getElementById('processBtn').onclick = async () => {
      if (!decoded || !audioFile) return;
      const speed = parseFloat(document.getElementById('audSpeed').value) || 1;
      const norm = document.getElementById('audNorm').checked;
      const rev = document.getElementById('audReverse').checked;
      const fmt = document.getElementById('audFmt').value;

      const sr = decoded.sampleRate;
      const newLen = Math.max(1, Math.ceil((decoded.length / speed)));
      const offCtx = new OfflineAudioContext(decoded.numberOfChannels, newLen, sr);
      const src = offCtx.createBufferSource();
      src.buffer = decoded;
      src.playbackRate.value = speed;
      src.connect(offCtx.destination);
      src.start(0);
      const rendered = await offCtx.startRendering();

      const channels = [];
      let peak = 0;
      for (let c = 0; c < rendered.numberOfChannels; c++) {
        const arr = new Float32Array(rendered.getChannelData(c));
        if (rev) arr.reverse();
        for (let i = 0; i < arr.length; i++) peak = Math.max(peak, Math.abs(arr[i]));
        channels.push(arr);
      }
      if (norm && peak > 0.001) {
        const g = 0.98 / peak;
        channels.forEach((arr) => { for (let i = 0; i < arr.length; i++) arr[i] *= g; });
      }

      if (fmt === 'wav') {
        const wav = M.encodeWavFromChannels(channels, sr);
        downloadFileAndSave(new Blob([wav], { type: 'audio/wav' }), Q.replaceExtension(audioFile.name, '_converted.wav'), 'audio-converter');
      } else {
        if (!window.MediaRecorder) return showToast('MediaRecorder unavailable — export as WAV instead', 'error');
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const playBuf = ctx.createBuffer(channels.length, channels[0].length, sr);
        channels.forEach((ch, idx) => playBuf.copyToChannel(ch, idx));
        const bSrc = ctx.createBufferSource();
        bSrc.buffer = playBuf;
        const dest = ctx.createMediaStreamDestination();
        bSrc.connect(dest);
        const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm' });
        const chunks = [];
        rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        rec.start();
        bSrc.start();
        await new Promise((res) => (bSrc.onended = () => { rec.stop(); res(); }));
        await new Promise((res) => (rec.onstop = res));
        await ctx.close();
        downloadFileAndSave(new Blob(chunks, { type: 'audio/webm' }), Q.replaceExtension(audioFile.name, '_converted.webm'), 'audio-converter');
      }
    };
  };
})();
