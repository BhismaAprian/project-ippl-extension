/**
 * Memvalidasi path redirect pasca-login OAuth agar tetap mengarah ke route internal Web App
 * dan menolak seluruh URL eksternal, protocol-relative (`//`), atau backslash (anti open-redirect).
 */
export function sanitizeAuthNextPath(
  rawNext: string | null | undefined,
  fallback = '/'
): string {
  const safeFallback = /^\/(?!\/)[^\r\n\\]*$/.test(fallback) ? fallback : '/';
  if (typeof rawNext !== 'string') return safeFallback;
  const trimmed = rawNext.trim();
  if (!trimmed) return safeFallback;
  if (!trimmed.startsWith('/')) return safeFallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return safeFallback;
  if (/[\r\n\\]/.test(trimmed)) return safeFallback;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return safeFallback;
  return trimmed;
}
