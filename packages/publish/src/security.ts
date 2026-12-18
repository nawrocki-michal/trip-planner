/**
 * Content-Security-Policy for the trip apps and the landing page. Everything is served
 * from our origin; the only third party is OpenFreeMap (map style, tiles, glyphs) used
 * by the lazily loaded map tab. Theme CSS is adopted as a constructed stylesheet, so
 * no 'unsafe-inline' is needed. The same value is in apps/renderer/public/_headers
 * for static pages (a test keeps them in sync).
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://tiles.openfreemap.org",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** Headers for every HTML page (trip apps, landing, legal pages). */
export const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy': CONTENT_SECURITY_POLICY,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
};
