"use client";

import Image from "next/image";
import { normalizeImageSrc } from "@/lib/image-utils";

interface Props {
  src: string | null | undefined;
  alt: string;
  width?: number;
  height?: number;
  className?: string;
  style?: React.CSSProperties;
  fill?: boolean;
  priority?: boolean;
  objectFit?: "contain" | "cover" | "fill" | "none" | "scale-down";
}

export default function Base64Image({
  src,
  alt,
  width,
  height,
  className,
  style,
  fill = false,
  priority = false,
  objectFit = "cover",
}: Props) {
  const normalized = normalizeImageSrc(src);

  // ── Empty / no image ──
  if (!normalized) {
    if (fill) {
      return (
        <div
          className={`bg-gray-200 flex items-center justify-center ${className ?? ""}`}
          style={{ position: "absolute", inset: 0, ...style }}
        >
          <span className="text-gray-400 text-xs">No image</span>
        </div>
      );
    }
    return (
      <div
        className={`bg-gray-200 flex items-center justify-center ${className ?? ""}`}
        style={{ width: width ?? "100%", height: height ?? "100%", ...style }}
      >
        <span className="text-gray-400 text-xs">No image</span>
      </div>
    );
  }

  // ── Base64 data URI: use plain <img> (next/image can't handle it) ──
  if (normalized.startsWith("data:")) {
    const imgStyle: React.CSSProperties = {
      objectFit,
      ...(fill
        ? { position: "absolute", inset: 0, width: "100%", height: "100%" }
        : { width: width ?? "auto", height: height ?? "auto" }),
      ...style,
    };
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={normalized}
        alt={alt}
        className={className}
        style={imgStyle}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
      />
    );
  }

  // ── External / local URL: use next/image with unoptimized ──
  // (external hosts must be in next.config.ts images.remotePatterns)
  const props: any = {
    src: normalized,
    alt,
    className,
    style,
    unoptimized: true,
    priority,
  };

  if (fill) {
    props.fill = true;
  } else {
    props.width  = width ?? 400;
    props.height = height ?? 400;
  }

  return <Image {...props} />;
}