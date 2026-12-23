"use client";

import Image from "next/image";
import { sanityLoader } from "@/lib/sanity/image";

/** Sanity CDN image at the right size (PRD 11.4). */
export function MediaThumb({
  src,
  alt,
  width,
  height,
  sizes = "300px",
  className,
  priority,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  sizes?: string;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      loader={sanityLoader}
      src={src}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes}
      className={className}
      priority={priority}
    />
  );
}
