// Phase 0 check: a server-side upload reaches Sanity and the image is served
// from cdn.sanity.io. Uploads a tiny generated PNG, fetches it, then deletes it.
//
//   npm run check:sanity        (reads .env.local)

import { createClient } from "@sanity/client";

const { NEXT_PUBLIC_SANITY_PROJECT_ID: projectId, NEXT_PUBLIC_SANITY_DATASET: dataset, SANITY_API_WRITE_TOKEN: token } =
  process.env;

if (!projectId || !dataset || !token) {
  console.error("Missing NEXT_PUBLIC_SANITY_PROJECT_ID, NEXT_PUBLIC_SANITY_DATASET or SANITY_API_WRITE_TOKEN in .env.local");
  process.exit(1);
}

const client = createClient({ projectId, dataset, token, apiVersion: "2025-02-19", useCdn: false });

// 1x1 transparent PNG. Sanity deduplicates identical files, so repeat runs reuse one asset.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const asset = await client.assets.upload("image", png, {
  filename: `phase0-check-${Date.now()}.png`,
  contentType: "image/png",
});
console.log("Uploaded:", asset._id);
console.log("CDN URL: ", asset.url);

const res = await fetch(asset.url);
console.log("CDN fetch:", res.status, res.headers.get("content-type"));

await client.delete(asset._id);
console.log("Deleted the test asset.");

if (!res.ok || !asset.url.startsWith("https://cdn.sanity.io/")) {
  console.error("FAILED: the image was not served from cdn.sanity.io");
  process.exit(1);
}
console.log("OK: Sanity upload and CDN delivery work.");
