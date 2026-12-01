/**
 * Pure QR payload formatters, byte size formatting, and safe extension replacement.
 * Dual-compatible UMD module for browser <script> and Node/Vitest.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MMQrFormat = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function escapeWifiField(val) {
    return String(val || '').replace(/([\\;,:""])/g, '\\$1');
  }

  function formatWifiQR(ssid, password, security = 'WPA') {
    const sec = security === 'WEP' || security === 'nopass' ? security : 'WPA';
    const pass = sec === 'nopass' ? '' : password || '';
    return `WIFI:T:${sec};S:${escapeWifiField(ssid)};P:${escapeWifiField(pass)};;`;
  }

  function formatVCardQR(name, phone, email, org = '') {
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${name || ''}`,
    ];
    if (org) lines.push(`ORG:${org}`);
    lines.push(`TEL:${phone || ''}`);
    lines.push(`EMAIL:${email || ''}`);
    lines.push('END:VCARD');
    return lines.join('\n');
  }

  function formatUpiQR(vpa, name = '', amount = '', note = '') {
    const params = new URLSearchParams();
    params.set('pa', String(vpa || '').trim());
    if (name) params.set('pn', String(name).trim());
    if (amount && Number(amount) > 0) params.set('am', Number(amount).toFixed(2));
    if (note) params.set('tn', String(note).trim());
    params.set('cu', 'INR');
    return `upi://pay?${params.toString()}`;
  }

  function formatEmailQR(to, subject = '', body = '') {
    const params = new URLSearchParams();
    if (subject) params.set('subject', subject);
    if (body) params.set('body', body);
    const qs = params.toString();
    return `mailto:${String(to || '').trim()}${qs ? '?' + qs : ''}`;
  }

  /**
   * Replaces the last file extension with `newSuffix`, or appends `newSuffix`
   * if the filename has no extension (fixes the v2.0 bug where extensionless files dropped the suffix).
   */
  function replaceExtension(filename, newSuffix) {
    const name = String(filename || 'output');
    if (/\.[^/.]+$/.test(name)) {
      return name.replace(/\.[^/.]+$/, newSuffix);
    }
    return name + newSuffix;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  return {
    formatWifiQR,
    formatVCardQR,
    formatUpiQR,
    formatEmailQR,
    replaceExtension,
    formatBytes,
  };
});
