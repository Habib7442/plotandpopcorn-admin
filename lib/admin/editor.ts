import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import type { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { isIsoDate, todayIST } from "@/lib/format";
import { normalizeSourceUrl, SOURCE_TYPE_VALUES } from "@/lib/sources";
import { slugify } from "./slug";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type PublicTable = "posts" | "movies" | "people" | "moods";
export type EntityType = "post" | "movie" | "person" | "edition" | "mood";

// Same mapping as public.public_path() in the database.
const PREFIX: Record<PublicTable, string> = { posts: "/news/", movies: "/movie/", people: "/people/", moods: "/mood/" };

export function publicPath(table: PublicTable, slug: string): string {
  return `${PREFIX[table]}${slug}`;
}

/** The public site's origin: site settings first, then NEXT_PUBLIC_SITE_URL. */
export async function siteOrigin(supabase: Supabase): Promise<string> {
  const { data } = await supabase.from("site_settings").select("site_url").maybeSingle();
  const url = (data?.site_url as string | null) || publicEnv.siteUrl;
  return url.replace(/\/+$/, "");
}

export async function liveUrl(supabase: Supabase, table: PublicTable, slug: string): Promise<string> {
  return `${await siteOrigin(supabase)}${publicPath(table, slug)}`;
}

/** Makes `base` unique in `table` by adding -2, -3… Returns null if it can't. */
/** Tables with a unique slug column. */
export type SlugTable = PublicTable | "songs";

export async function uniqueSlug(supabase: Supabase, table: SlugTable, base: string, excludeId?: string): Promise<string | null> {
  const root = slugify(base).slice(0, 74).replace(/-+$/, "") || "item";
  const padded = root.length < 3 ? `${root}-item` : root;
  const { data, error } = await supabase.from(table).select("id, slug").like("slug", `${padded}%`).limit(200);
  if (error) return null;
  const taken = new Set((data ?? []).filter((r) => r.id !== excludeId).map((r) => r.slug as string));
  if (!taken.has(padded)) return padded;
  for (let n = 2; n < 200; n++) {
    const candidate = `${padded}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  return null;
}

/** True when another row in `table` already uses `slug`. */
export async function slugTaken(supabase: Supabase, table: SlugTable, slug: string, excludeId?: string): Promise<boolean> {
  let q = supabase.from(table).select("id").eq("slug", slug);
  if (excludeId) q = q.neq("id", excludeId);
  const { data } = await q.limit(1);
  return (data ?? []).length > 0;
}

// ---------------------------------------------------------------------------
// Source rows (PRD 8.3 section 6): url, publisher, source_type, claim, checked_on
// ---------------------------------------------------------------------------

export type SourceRowInput = Record<string, string>;
export type SourceRow = {
  id: string | null;
  url: string;
  publisher: string;
  source_type: (typeof SOURCE_TYPE_VALUES)[number];
  claim: string;
  checked_on: string;
  field?: string;
};

const sourceRowSchema = z.object({
  id: z.string().optional(),
  url: z.string().trim().min(1, "Enter the source URL").max(2000, "Use at most 2,000 characters"),
  publisher: z.string().trim().min(2, "Use at least 2 characters").max(80, "Use at most 80 characters"),
  source_type: z.enum(SOURCE_TYPE_VALUES, { message: "Choose a source type" }),
  claim: z.string().trim().min(3, "Say what it supports (at least 3 characters)").max(200, "Use at most 200 characters"),
  checked_on: z.string().trim().refine(isIsoDate, "Use YYYY-MM-DD"),
  field: z.string().optional(),
});

/** Validates source rows; errors are keyed `${prefix}[i].field`. Blank rows are skipped. */
export function parseSourceRows(
  rows: SourceRowInput[],
  prefix: string,
  fields?: readonly string[],
): { rows: SourceRow[]; errors: Record<string, string> } {
  const out: SourceRow[] = [];
  const errors: Record<string, string> = {};
  rows.forEach((raw, i) => {
    const blank = !raw.url?.trim() && !raw.publisher?.trim() && !raw.claim?.trim() && !raw.id;
    if (blank) return;
    const parsed = sourceRowSchema.safeParse({ ...raw, checked_on: raw.checked_on?.trim() || todayIST() });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = `${prefix}[${i}].${issue.path.join(".")}`;
        if (!errors[key]) errors[key] = issue.message;
      }
      return;
    }
    const url = normalizeSourceUrl(parsed.data.url);
    if (!url) {
      errors[`${prefix}[${i}].url`] = "Enter a full https:// address";
      return;
    }
    if (fields && !fields.includes(parsed.data.field ?? "")) {
      errors[`${prefix}[${i}].field`] = "Choose what this source is for";
      return;
    }
    out.push({ ...parsed.data, id: parsed.data.id && z.uuid().safeParse(parsed.data.id).success ? parsed.data.id : null, url });
  });
  return { rows: out, errors };
}

/** Finds each source URL in the library, adding the missing ones. Returns url → source id. */
export async function resolveSources(supabase: Supabase, rows: SourceRow[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const urls = [...new Set(rows.map((r) => r.url))];
  if (urls.length === 0) return map;
  const { data, error } = await supabase.from("sources").select("id, url").in("url", urls);
  if (error) throw error;
  for (const s of data ?? []) map.set(s.url as string, s.id as string);
  for (const r of rows) {
    if (map.has(r.url)) continue;
    const { data: created, error: insertError } = await supabase
      .from("sources")
      .insert({ url: r.url, publisher: r.publisher, source_type: r.source_type })
      .select("id")
      .single();
    if (insertError) {
      // Someone else added it a moment ago.
      const { data: again } = await supabase.from("sources").select("id").eq("url", r.url).maybeSingle();
      if (!again) throw insertError;
      map.set(r.url, again.id as string);
    } else {
      map.set(r.url, created.id as string);
    }
  }
  return map;
}

// ---------------------------------------------------------------------------
// Child rows: update the ones that have an id, insert the new ones, then delete
// the ones that were removed. Inserting before deleting keeps a published
// post's last-source guard happy when a source is swapped.
// ---------------------------------------------------------------------------

export async function syncChildren(
  supabase: Supabase,
  table: string,
  parentColumn: string,
  parentId: string,
  rows: (Record<string, unknown> & { id: string | null })[],
  options: { canDelete?: boolean; matchKey?: (row: Record<string, unknown>) => string } = {},
): Promise<{ error: string | null }> {
  const { data: current, error: readError } = await supabase.from(table).select("*").eq(parentColumn, parentId);
  if (readError) return { error: readError.message };
  const currentIds = new Set((current ?? []).map((r) => r.id as string));

  // A row without a known id (the form still shows a row added before the last
  // save, or a retry after a partial save) takes the id of a saved row with the
  // same natural key, so it is updated instead of inserted twice or deleted.
  if (options.matchKey) {
    const claimed = new Set(rows.map((r) => r.id).filter((id): id is string => Boolean(id && currentIds.has(id))));
    const free = new Map<string, string>();
    for (const r of current ?? []) {
      const key = options.matchKey(r);
      if (!claimed.has(r.id as string) && !free.has(key)) free.set(key, r.id as string);
    }
    rows = rows.map((r) => {
      if (r.id && currentIds.has(r.id)) return r;
      const key = options.matchKey!(r);
      const id = free.get(key);
      if (!id) return r;
      free.delete(key);
      return { ...r, id };
    });
  }

  const keep = rows.filter((r) => r.id && currentIds.has(r.id));
  const add = rows.filter((r) => !r.id || !currentIds.has(r.id));
  const keptIds = new Set(keep.map((r) => r.id));
  const remove = [...currentIds].filter((id) => !keptIds.has(id));

  if (remove.length && options.canDelete === false) {
    return { error: "CANT_DELETE" };
  }

  for (const row of keep) {
    const { id, ...fields } = row;
    const { error } = await supabase.from(table).update(fields).eq("id", id!).eq(parentColumn, parentId);
    if (error) return { error: error.code === "23505" ? "DUPLICATE" : error.message };
  }
  if (add.length) {
    const { error } = await supabase.from(table).insert(
      add.map((row) => {
        const fields: Record<string, unknown> = { ...row, [parentColumn]: parentId };
        delete fields.id;
        return fields;
      }),
    );
    if (error) return { error: error.code === "23505" ? "DUPLICATE" : error.message };
  }
  if (remove.length) {
    const { error } = await supabase.from(table).delete().in("id", remove).eq(parentColumn, parentId);
    if (error) return { error: error.message };
  }
  return { error: null };
}

// ---------------------------------------------------------------------------
// Preview links (PRD 12.4) and revalidation (PRD 12.6)
// ---------------------------------------------------------------------------

/**
 * What preview_tokens stores: HMAC-SHA256 of the token with PREVIEW_TOKEN_PEPPER,
 * as hex. The public site's preview check must hash the same way.
 */
export function previewTokenHash(token: string): string | null {
  const pepper = process.env.PREVIEW_TOKEN_PEPPER;
  if (!pepper || pepper.length < 16) return null;
  return createHmac("sha256", pepper).update(token).digest("hex");
}

export async function createPreviewLink(supabase: Supabase, entity: EntityType, id: string, path: string): Promise<string | null> {
  const token = randomBytes(32).toString("base64url");
  const token_hash = previewTokenHash(token);
  if (!token_hash) {
    console.error("[admin] PREVIEW_TOKEN_PEPPER is not set; preview links are off.");
    return null;
  }
  const expires_at = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from("preview_tokens").insert({ token_hash, entity_type: entity, entity_id: id, expires_at });
  if (error) {
    console.error("[admin] preview token insert failed:", error);
    return null;
  }
  return `${await siteOrigin(supabase)}${path}?preview=${token}`;
}

export async function revokePreviewLinks(supabase: Supabase, entity: EntityType, id: string): Promise<number> {
  const { data, error } = await supabase
    .from("preview_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("entity_type", entity)
    .eq("entity_id", id)
    .is("revoked_at", null)
    .select("id");
  if (error) throw error;
  return (data ?? []).length;
}

/** Asks the public site to rebuild these pages (sent by the database queue; never throws). */
export async function queueRevalidate(supabase: Supabase, paths: string[]): Promise<void> {
  const unique = [...new Set(paths.filter((p) => p.startsWith("/")))].slice(0, 50);
  if (unique.length === 0) return;
  const { error } = await supabase.rpc("queue_revalidate", { p_paths: unique });
  if (error) console.error("[admin] queue_revalidate failed:", error);
}

/** Common SEO block (PRD 8). */
export const seoSchema = {
  seo_title: z.string().trim().max(60, "Use at most 60 characters").transform((v) => v || null),
  meta_description: z.string().trim().max(160, "Use at most 160 characters").transform((v) => v || null),
  canonical_url: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => v === "" || /^https:\/\/[^\s/]+\.[^\s]+$/.test(v), "Enter a full https:// address, or leave it empty")
    .transform((v) => v || null),
  noindex: z.boolean(),
};

export function optionalUuid(message = "Choose an item from the list") {
  return z
    .string()
    .trim()
    .refine((v) => v === "" || z.uuid().safeParse(v).success, message)
    .transform((v) => v || null);
}
