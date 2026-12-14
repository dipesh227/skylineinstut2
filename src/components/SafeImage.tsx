"use client";

import Base64Image from "./Base64Image";

/**
 * Universal image component — drop-in replacement for any <img> or <Image>.
 * Handles base64 (DB values), external URLs, and empty states.
 *
 * Usage:
 *   <SafeImage src={settings.site_logo_base64} alt="Logo" width={80} height={80} />
 *   <SafeImage src={t.photo_url} alt={t.student_name} width={48} height={48} className="rounded-full" />
 *   <SafeImage src={settings.hero_bg_image} alt="Hero" fill objectFit="cover" />
 */
export default Base64Image;