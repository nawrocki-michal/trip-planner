/**
 * Adds a stylesheet built at runtime (theme tokens) without an inline <style> element,
 * so the Content-Security-Policy can keep `style-src 'self'` (no 'unsafe-inline').
 * Constructed stylesheets are CSSOM and not subject to the inline-style rule.
 */
export function adoptCss(css: string, doc: Document = document): void {
  if (
    'adoptedStyleSheets' in doc &&
    typeof CSSStyleSheet !== 'undefined' &&
    'replaceSync' in CSSStyleSheet.prototype
  ) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
    return;
  }
  // Very old browsers (Safari < 16.4): falls back to <style>, which a strict CSP blocks.
  const style = doc.createElement('style');
  style.textContent = css;
  doc.head.appendChild(style);
}
