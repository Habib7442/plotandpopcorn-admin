import "server-only";
import { createClient, type SanityClient } from "@sanity/client";
import { publicEnv } from "@/lib/env";

/**
 * Sanity client with the write token. Server only (PRD 11.2): used inside
 * upload/delete server actions after the Supabase session has been checked.
 * Sanity is used purely as image storage + CDN; no documents are written.
 */
let client: SanityClient | null = null;

export function getSanityWriteClient(): SanityClient {
  const token = process.env.SANITY_API_WRITE_TOKEN;
  if (!token) {
    throw new Error("Missing environment variable SANITY_API_WRITE_TOKEN.");
  }
  client ??= createClient({
    projectId: publicEnv.sanityProjectId,
    dataset: publicEnv.sanityDataset,
    apiVersion: "2025-02-19",
    token,
    useCdn: false,
  });
  return client;
}
