import Image from "next/image";

interface Props {
  src: string;
  alt: string;
  width: number;
  height: number;
  className?: string;
}

export default function Base64Image({ src, alt, width, height, className }: Props) {
  if (!src) {
    return (
      <div
        className={`bg-gray-200 flex items-center justify-center ${className ?? ""}`}
        style={{ width, height }}
      >
        <span className="text-gray-400 text-xs">No image</span>
      </div>
    );
  }

  const isDataUri = src.startsWith("data:");
  const isRemote  = /^https?:\/\//.test(src);

  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      className={className}
      unoptimized={isDataUri || isRemote}
    />
  );
}