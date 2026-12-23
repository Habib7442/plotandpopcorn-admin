import { createImageUrlBuilder } from "@sanity/image-url";
import type { ImageLoaderProps } from "next/image";

/**
 * Builds Sanity CDN URLs from a media row's sanity_asset_id (PRD 11.4).
 * Safe to use on the client: it needs no token.
 */
const builder = createImageUrlBuilder({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ?? "",
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET ?? "production",
});

export function sanityImage(assetId: string) {
  return builder.image(assetId).auto("format");
}

/** next/image loader for Sanity CDN URLs: <Image loader={sanityLoader} src={media.sanity_url} ... /> */
export function sanityLoader({ src, width, quality }: ImageLoaderProps): string {
  const url = new URL(src);
  url.searchParams.set("w", String(width));
  url.searchParams.set("auto", "format");
  url.searchParams.set("fit", "max");
  if (quality) url.searchParams.set("q", String(quality));
  return url.toString();
}

/** 1200 x 630 crop for Open Graph images when og_image_id is not set. */
export function ogImageUrl(assetId: string): string {
  return sanityImage(assetId).width(1200).height(630).fit("crop").url();
}
