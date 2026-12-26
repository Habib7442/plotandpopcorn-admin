import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/cron";
import { createServiceClient } from "@/lib/supabase/service";
import { checkUrl, runPool } from "@/lib/admin/link-check";

// Admin PRD 8.10: daily link check of sources used by published items (Vercel cron, 03:00 IST).
export const maxDuration = 300;

const BUDGET_MS = 240_000;
const CONCURRENCY = 8;
const FLUSH_EVERY = 50;

export async function GET(request: Request) {
  if (!isCronRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createServiceClient();
  if (!supabase) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 500 });

  const deadline = Date.now() + BUDGET_MS;
  const { data, error } = await supabase.rpc("sources_due_for_check", { p_limit: 1500 });
  if (error) {
    console.error("[cron] sources_due_for_check failed:", error);
    return NextResponse.json({ error: "Couldn't read sources" }, { status: 500 });
  }
  const sources = (data ?? []) as { id: string; url: string }[];

  let batch: { id: string; status: number }[] = [];
  let saved = 0;
  const flush = async (final: boolean) => {
    const rows = batch;
    batch = [];
    if (!rows.length && !final) return;
    const { error: e } = await supabase.rpc("record_link_checks", { p_results: rows, p_final: final });
    if (e) console.error("[cron] record_link_checks failed:", e);
    else saved += rows.length;
  };

  const checked = await runPool(sources, CONCURRENCY, deadline, (s) => checkUrl(s.url), async (s, status) => {
    batch.push({ id: s.id, status });
    if (batch.length >= FLUSH_EVERY) await flush(false);
  });
  await flush(true);

  // Sources not reached before the deadline are first in line tomorrow.
  return NextResponse.json({ due: sources.length, checked, saved });
}
