/**
 * Normalizes any image source (DB value) to a valid browser src.
 * Handles:
 *  - Already-prefixed data URIs: "data:image/png;base64,..."
 *  - Pure base64 (no prefix) → detects type by magic bytes
 *  - http(s) URLs → passthrough
 *  - Local paths (/logo.png) → passthrough
 *  - Empty / null → ""
 */
export function normalizeImageSrc(src: string | null | undefined): string {
  if (src === null || src === undefined) return "";

  // Trim + remove all internal whitespace/newlines (CSV import artifacts)
  let s = String(src);
  // Only strip whitespace if it looks like base64 (no spaces in URLs)
  const trimmedStart = s.trimStart();
  if (trimmedStart.startsWith("data:") || /^[A-Za-z0-9+/=\s]+$/.test(s.slice(0, 200))) {
    // Remove whitespace inside base64 payload
    s = s.replace(/\s+/g, "").trim();
  } else {
    s = s.trim();
  }

  if (!s) return "";

  // Already a data URI
  if (s.startsWith("data:")) return s;

  // HTTP(S) URL or protocol-relative
  if (/^(https?:)?\/\//i.test(s)) return s;

  // Local path
  if (s.startsWith("/") || s.startsWith("./")) return s;

  // Pure base64 — detect magic bytes
  if (/^[A-Za-z0-9+/=]+$/.test(s.slice(0, 50))) {
    if (s.startsWith("/9j/"))    return `data:image/jpeg;base64,${s}`;
    if (s.startsWith("iVBOR"))   return `data:image/png;base64,${s}`;
    if (s.startsWith("R0lGOD"))  return `data:image/gif;base64,${s}`;
    if (s.startsWith("UklGR"))   return `data:image/webp;base64,${s}`;
    if (s.startsWith("PHN2Zy"))  return `data:image/svg+xml;base64,${s}`;
    // Default assumption
    return `data:image/jpeg;base64,${s}`;
  }

  return s;
}

/**
 * Returns true if the src is a base64 data URI (after normalization).
 */
export function isBase64(src: string | null | undefined): boolean {
  return normalizeImageSrc(src).startsWith("data:");
}

/**
 * Returns true if the src is an external http(s) URL.
 */
export function isExternalUrl(src: string | null | undefined): boolean {
  return /^https?:\/\//i.test(normalizeImageSrc(src));
}