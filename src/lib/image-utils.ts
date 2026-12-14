/**
 * Normalize any image source from MySQL to a browser-safe src.
 * Handles: data URIs, pure base64, http URLs, local paths, nulls.
 */
export function normalizeImageSrc(src: string | null | undefined): string {
  if (src === null || src === undefined) return "";

  let s = String(src);

  // Remove embedded whitespace (CSV/PHPMyAdmin import artifacts)
  // Only for base64-like strings, not URLs
  if (/^[A-Za-z0-9+/=\s]{100,}$/.test(s) || s.trimStart().startsWith("data:")) {
    s = s.replace(/\s+/g, "");
  } else {
    s = s.trim();
  }

  if (!s) return "";

  // Already a data URI
  if (s.startsWith("data:image/")) return s;
  // Malformed data URI without type
  if (s.startsWith("data:") && !s.startsWith("data:image/")) {
    const comma = s.indexOf(",");
    if (comma > 0) return s; // let browser decide
    return "";
  }

  // External URL or protocol-relative
  if (/^https?:\/\//i.test(s) || s.startsWith("//")) return s;

  // Local public path
  if (s.startsWith("/") || s.startsWith("./")) return s;

  // Pure base64 — detect via magic bytes
  if (/^[A-Za-z0-9+/=]+$/.test(s.slice(0, 100))) {
    if (s.startsWith("/9j/"))       return `data:image/jpeg;base64,${s}`;
    if (s.startsWith("iVBOR"))      return `data:image/png;base64,${s}`;
    if (s.startsWith("R0lGOD"))     return `data:image/gif;base64,${s}`;
    if (s.startsWith("UklGR"))      return `data:image/webp;base64,${s}`;
    if (s.startsWith("PHN2Zy") ||
        s.startsWith("PD94"))       return `data:image/svg+xml;base64,${s}`;
    // Default to jpeg
    return `data:image/jpeg;base64,${s}`;
  }

  return s;
}

export function isBase64(src: string | null | undefined): boolean {
  return normalizeImageSrc(src).startsWith("data:");
}

export function isExternalUrl(src: string | null | undefined): boolean {
  return /^https?:\/\//i.test(normalizeImageSrc(src));
}