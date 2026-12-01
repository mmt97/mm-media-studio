import { describe, it, expect } from 'vitest';
import qrFormat from '../utils/qrFormat.js';

const {
  formatWifiQR,
  formatVCardQR,
  formatUpiQR,
  formatEmailQR,
  replaceExtension,
  formatBytes,
} = qrFormat;

describe('qrFormat', () => {
  it('formats WiFi, vCard, UPI, and Email QR payloads', () => {
    expect(formatWifiQR('Office;Net', 'pass:123', 'WPA')).toBe('WIFI:T:WPA;S:Office\\;Net;P:pass\\:123;;');
    expect(formatWifiQR('Guest', 'ignored', 'nopass')).toBe('WIFI:T:nopass;S:Guest;P:;;');
    expect(formatVCardQR('Alice', '999', 'a@b.com', 'MM')).toContain('ORG:MM');
    expect(formatUpiQR('test@upi', 'MM Studio', '499.5', 'Invoice 1')).toBe(
      'upi://pay?pa=test%40upi&pn=MM+Studio&am=499.50&tn=Invoice+1&cu=INR'
    );
    expect(formatEmailQR('hi@example.com', 'Hello', 'Test')).toBe('mailto:hi@example.com?subject=Hello&body=Test');
  });

  it('replaces extensions safely including files without extensions', () => {
    expect(replaceExtension('photo.png', '_clean.jpg')).toBe('photo_clean.jpg');
    expect(replaceExtension('README', '_clean.jpg')).toBe('README_clean.jpg');
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.00 MB');
  });
});
