import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/cron";
import { createServiceClient } from "@/lib/supabase/service";
import { checkUrl, runPool } from "@/lib/admin/link-check";

// Admin PRD 8.10: daily link check of sources used by published items (Vercel cron, 03:00 IST).
export const maxDuration = 300;

const BUDGET_MS = 240_000;
const CONCURRENCY = 8;
const FLUSH_EVERY = 50;
const WRITE_ATTEMPTS = 3;

type Result = { id: string; status: number };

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

  // Results wait here until a write succeeds; a failed write keeps its rows for the next try.
  let pending: Result[] = [];
  let saved = 0;
  const write = async (rows: Result[], final: boolean): Promise<boolean> => {
    for (let attempt = 1; attempt <= WRITE_ATTEMPTS; attempt++) {
      const { error: e } = await supabase.rpc("record_link_checks", { p_results: rows, p_final: final });
      if (!e) return true;
      console.error(`[cron] record_link_checks failed (attempt ${attempt}/${WRITE_ATTEMPTS}):`, e);
      if (attempt < WRITE_ATTEMPTS) await new Promise((r) => setTimeout(r, 500 * attempt));
    }
    return false;
  };
  const flush = async () => {
    const rows = pending;
    pending = [];
    if (await write(rows, false)) saved += rows.length;
    else pending = [...rows, ...pending]; // keep them for the final write
  };

  const checked = await runPool(sources, CONCURRENCY, deadline, (s) => checkUrl(s.url), async (s, status) => {
    pending.push({ id: s.id, status });
    if (pending.length >= FLUSH_EVERY) await flush();
  });

  // Final write: whatever is left, plus the completion audit entry only when everything is saved.
  const rest = pending;
  if (!(await write(rest, true))) {
    return NextResponse.json({ error: "Couldn't save link check results", due: sources.length, checked, saved, unsaved: rest.length }, { status: 500 });
  }
  saved += rest.length;

  // Sources not reached before the deadline are first in line tomorrow.
  return NextResponse.json({ due: sources.length, checked, saved });
}
