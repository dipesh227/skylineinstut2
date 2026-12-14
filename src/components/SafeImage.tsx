"use client";

import Image from "next/image";
import { useState } from "react";
import { normalizeImageSrc } from "@/lib/image-utils";

interface SafeImageProps {
  src: string | null | undefined;
  alt: string;
  width?: number;
  height?: number;
  fill?: boolean;
  className?: string;
  style?: React.CSSProperties;
  priority?: boolean;
  sizes?: string;
  quality?: number;
  objectFit?: "contain" | "cover" | "fill" | "none" | "scale-down";
  fallbackText?: string;
}

export default function SafeImage({
  src,
  alt,
  width,
  height,
  fill = false,
  className,
  style,
  priority = false,
  sizes,
  quality = 80,
  objectFit = "cover",
  fallbackText = "No image",
}: SafeImageProps) {
  const normalized = normalizeImageSrc(src);
  const [errored, setErrored] = useState(false);

  // ── Empty state ──
  if (!normalized || errored) {
    const emptyStyle: React.CSSProperties = fill
      ? { position: "absolute", inset: 0, ...style }
      : { width: width ?? "100%", height: height ?? "100%", ...style };

    return (
      <div
        className={`bg-gray-200 flex items-center justify-center ${className ?? ""}`}
        style={emptyStyle}
        aria-label={alt}
      >
        <span className="text-gray-400 text-xs">{fallbackText}</span>
      </div>
    );
  }

  const isDataUri = normalized.startsWith("data:");
  const isExternal = /^https?:\/\//i.test(normalized);

  // ── Base64 → plain <img> (next/image unreliable with data URIs) ──
  if (isDataUri) {
    const imgStyle: React.CSSProperties = fill
      ? { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit, ...style }
      : { width: width ?? "auto", height: height ?? "auto", objectFit, ...style };

    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={normalized}
        alt={alt}
        width={!fill ? width : undefined}
        height={!fill ? height : undefined}
        className={className}
        style={imgStyle}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        onError={() => setErrored(true)}
      />
    );
  }

  // ── URL / local path → next/image with optimization ──
  const nextProps: any = {
    src: normalized,
    alt,
    className,
    style,
    priority,
    quality,
    sizes,
    onError: () => setErrored(true),
    // External URLs → skip optimization (Google pics, etc.)
    // Local /public images → full next/image optimization
    unoptimized: isExternal,
  };

  if (fill) {
    nextProps.fill = true;
    nextProps.style = { objectFit, ...style };
  } else {
    nextProps.width = width ?? 400;
    nextProps.height = height ?? 400;
    nextProps.style = { objectFit, ...style };
  }

  return <Image {...nextProps} />;
}