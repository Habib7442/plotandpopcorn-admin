import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { normalizeSourceUrl, SOURCE_TYPE_VALUES, type SourceType } from "@/lib/sources";
import { todayIST } from "@/lib/format";
import { userMessage } from "@/lib/errors";
import { parseCsv, toCsvLine } from "./csv";
import { chosenSourceTypes, type PasteRowResult, type PasteState } from "./paste";
import { queueRevalidate, resolveSources } from "./editor";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type MovieRef = { id: string; slug: string; title: string; year: number; status: string; release_date_india: string | null; tracker_status: string; roundup_status: string };

export async function loadMovieRef(supabase: Supabase, id: string): Promise<MovieRef | null> {
  const { data } = await supabase
    .from("movies")
    .select("id, slug, title, year, status, release_date_india, tracker_status, roundup_status")
    .eq("id", id)
    .maybeSingle();
  return (data as MovieRef | null) ?? null;
}

/** Finds a source by URL or adds it to the library. */
export async function sourceIdFor(supabase: Supabase, url: string, publisher: string, type: SourceType): Promise<string> {
  const map = await resolveSources(supabase, [{ id: null, url, publisher, source_type: type, claim: "", checked_on: todayIST() }]);
  return map.get(url)!;
}

export async function sourceTypeOf(supabase: Supabase, id: string): Promise<string | null> {
  const { data } = await supabase.from("sources").select("source_type").eq("id", id).maybeSingle();
  return (data?.source_type as string | undefined) ?? null;
}

/** Box office: which source types fit a figure type (PRD 8.8; the database checks too). */
export function boSourceError(kind: string, type: string | null): string | null {
  if (kind === "makers_claim" && type !== "official") return "A makers' claim needs an Official source";
  if (kind === "estimate" && type !== "independent_tracker" && type !== "news_outlet") return "An estimate needs an Independent tracker or News outlet source";
  return null;
}

/** OTT: a confirmed release needs a Platform announcement or Official source (PRD 8.10). */
export function ottSourceError(confirmed: boolean, type: string | null): string | null {
  if (confirmed && type !== "platform_announcement" && type !== "official") return "A confirmed release needs a Platform announcement or Official source";
  return null;
}

export async function refreshTracker(supabase: Supabase, slug: string) {
  await queueRevalidate(supabase, [`/box-office/${slug}`, `/movie/${slug}`, "/box-office", "/"]);
}

export async function refreshRoundup(supabase: Supabase, slug: string) {
  await queueRevalidate(supabase, [`/reviews/${slug}`, `/movie/${slug}`, "/reviews", "/"]);
}

export async function logEvent(supabase: Supabase, action: string, entityType: string, entityId: string | null, summary: string) {
  const { error } = await supabase.rpc("log_event", { p_action: action, p_entity_type: entityType, p_entity_id: entityId, p_summary: summary });
  if (error) console.error("[admin] log_event failed:", error);
}

/** Inline "New source" fields under a source picker. Returns an id, or a field error. */
export async function pickedOrNewSource(
  supabase: Supabase,
  formData: FormData,
): Promise<{ id: string | null; type: string | null; errors: Record<string, string> }> {
  const picked = String(formData.get("source_id") ?? "").trim();
  if (picked) {
    const type = await sourceTypeOf(supabase, picked);
    if (!type) return { id: null, type: null, errors: { source_id: "That source no longer exists. Choose another." } };
    return { id: picked, type, errors: {} };
  }
  const rawUrl = String(formData.get("new_source_url") ?? "").trim();
  const publisher = String(formData.get("new_source_publisher") ?? "").trim();
  const type = String(formData.get("new_source_type") ?? "");
  if (!rawUrl && !publisher) return { id: null, type: null, errors: {} };
  const errors: Record<string, string> = {};
  const url = normalizeSourceUrl(rawUrl);
  if (!url) errors.new_source_url = "Enter a full https:// address";
  if (publisher.length < 2 || publisher.length > 80) errors.new_source_publisher = "Use 2 to 80 characters";
  if (!SOURCE_TYPE_VALUES.includes(type as SourceType)) errors.new_source_type = "Choose a source type";
  if (Object.keys(errors).length) return { id: null, type: null, errors };
  const { data: existing } = await supabase.from("sources").select("id, source_type").eq("url", url!).maybeSingle();
  if (existing) return { id: existing.id as string, type: existing.source_type as string, errors: {} };
  return { id: await sourceIdFor(supabase, url!, publisher, type as SourceType), type, errors: {} };
}

// ---------------------------------------------------------------------------
// Paste rows (rule A16), shared by box office, reviews and OTT
// ---------------------------------------------------------------------------

export type PasteCheck<T> = { error: string } | { value: T; source?: { url: string; publisher: string } };

export async function runPaste<T>(opts: {
  supabase: Supabase;
  formData: FormData;
  header: readonly string[];
  check: (row: Record<string, string>, index: number) => PasteCheck<T> | Promise<PasteCheck<T>>;
  /** Error when a source of this type can't back this row. */
  sourceFits?: (value: T, type: string) => string | null;
  insert: (value: T, sourceId: string | null) => Promise<{ error: { code?: string; message: string } | null }>;
  duplicateText: string;
  /** Run after rows were added. */
  afterAdd?: (added: number) => Promise<void>;
}): Promise<PasteState> {
  const at = Date.now();
  const intent = formData_(opts.formData, "intent") === "add" ? "add" : "check";
  const text = formData_(opts.formData, "csv");
  const parsed = parseCsv(text, opts.header);
  if (parsed.error) return { status: "error", message: parsed.error, text, at };

  const columns = [...opts.header];
  const results: (PasteRowResult & { value?: T; source?: { url: string; publisher: string } })[] = [];
  for (let i = 0; i < parsed.rows.length; i++) {
    const row = parsed.rows[i];
    const cells = columns.map((h) => row[h] ?? "");
    const checked = await opts.check(row, i);
    if ("error" in checked) results.push({ line: i + 2, cells, error: checked.error });
    else results.push({ line: i + 2, cells, value: checked.value, source: checked.source });
  }

  // Sources: known ones must fit the row; new ones need a type.
  const urls = [...new Set(results.flatMap((r) => (r.source && !r.error ? [r.source.url] : [])))];
  const known = new Map<string, { id: string; type: string }>();
  if (urls.length) {
    const { data, error } = await opts.supabase.from("sources").select("id, url, source_type").in("url", urls);
    if (error) return { status: "error", message: userMessage(error), text, at };
    for (const s of data ?? []) known.set(s.url as string, { id: s.id as string, type: s.source_type as string });
  }
  const chosen = chosenSourceTypes(opts.formData);
  const newSources = new Map<string, string>();
  for (const r of results) {
    if (r.error || !r.source) continue;
    const k = known.get(r.source.url);
    if (k) {
      const e = opts.sourceFits?.(r.value as T, k.type);
      if (e) r.error = e;
      continue;
    }
    if (!newSources.has(r.source.url)) newSources.set(r.source.url, r.source.publisher);
    if (r.source.publisher.length < 2) {
      r.error = "Add source_publisher for a new source";
      continue;
    }
    const type = chosen.get(r.source.url);
    if (intent === "add") {
      if (!type || !SOURCE_TYPE_VALUES.includes(type as SourceType)) r.error = "Choose a type for this new source below";
      else {
        const e = opts.sourceFits?.(r.value as T, type);
        if (e) r.error = e;
      }
    }
  }

  const strip = () => results.map(({ line, cells, error, added }) => ({ line, cells, error, added }));
  const newList = [...newSources].map(([url, publisher]) => ({ url, publisher }));
  const validCount = results.filter((r) => !r.error).length;

  if (intent === "check") {
    return {
      status: validCount ? "success" : "error",
      message: validCount
        ? `${validCount} of ${results.length} rows can be added.${newList.length ? " Choose a type for each new source, then add." : ""}`
        : "None of these rows can be added. Fix the errors and check again.",
      columns,
      rows: strip(),
      newSources: newList,
      canAdd: validCount > 0,
      text,
      at,
    };
  }

  // Add: create the new sources that valid rows use, then insert row by row so
  // each row gets its own result.
  const createdIds = new Map<string, string>();
  let added = 0;
  for (const r of results) {
    if (r.error) continue;
    let sourceId: string | null = null;
    if (r.source) {
      const k = known.get(r.source.url);
      if (k) sourceId = k.id;
      else {
        sourceId = createdIds.get(r.source.url) ?? null;
        if (!sourceId) {
          try {
            sourceId = await sourceIdFor(opts.supabase, r.source.url, r.source.publisher, chosen.get(r.source.url) as SourceType);
            createdIds.set(r.source.url, sourceId);
          } catch (e) {
            r.error = `The source couldn't be added: ${userMessage(e)}`;
            continue;
          }
        }
      }
    }
    const { error } = await opts.insert(r.value as T, sourceId);
    if (error) r.error = error.code === "23505" ? opts.duplicateText : userMessage(error);
    else {
      r.added = true;
      added++;
    }
  }
  // Rows are committed by now: a failing callback must not turn this into an
  // error that invites a resubmit (and duplicate rows).
  if (added && opts.afterAdd) {
    try {
      await opts.afterAdd(added);
    } catch (e) {
      console.error("[admin] paste afterAdd failed:", e);
    }
  }
  const failed = results.filter((r) => r.error);
  return {
    status: added ? "success" : "error",
    message: added
      ? `Added ${added} ${added === 1 ? "row" : "rows"} as pending.${failed.length ? ` ${failed.length} not added: they are left in the box to fix.` : ""}`
      : "No rows were added. Fix the errors and check again.",
    columns,
    rows: strip(),
    newSources: [],
    canAdd: false,
    text: failed.length ? [toCsvLine(columns), ...failed.map((r) => toCsvLine(r.cells))].join("\n") : "",
    at,
  };
}

function formData_(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}
