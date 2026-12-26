// Admin PRD 8.10: the daily link checker. It asks for headers only and never
// reads or stores page content.

const UA = "PlotandPopcornLinkCheck/1.0 (+https://plotandpopcorn.site)";
const TIMEOUT_MS = 10_000;

/** Sources must be public https pages; skip anything that points at a private address. */
export function isCheckableUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) return false; // raw IPs
  return host.includes(".");
}

async function request(url: string, method: "HEAD" | "GET"): Promise<number> {
  const res = await fetch(url, {
    method,
    redirect: "follow",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "user-agent": UA, accept: "text/html,*/*;q=0.8" },
  });
  await res.body?.cancel().catch(() => {}); // headers only: drop the body unread
  return res.status;
}

/** HTTP status of a URL: HEAD first, then GET when HEAD isn't a 2xx (some servers mishandle HEAD). 0 = no response. */
export async function checkUrl(url: string): Promise<number> {
  if (!isCheckableUrl(url)) return 0;
  let head = 0;
  try {
    head = await request(url, "HEAD");
    if (head >= 200 && head <= 299) return head;
  } catch {
    // fall through to GET
  }
  try {
    return await request(url, "GET");
  } catch {
    return head;
  }
}

/** Runs `work` over `items` with at most `limit` in flight, stopping new work after `deadline` (ms epoch). */
export async function runPool<T, R>(items: T[], limit: number, deadline: number, work: (item: T) => Promise<R>, onResult: (item: T, result: R) => void | Promise<void>): Promise<number> {
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < items.length && Date.now() < deadline) {
      const item = items[next++];
      const result = await work(item);
      await onResult(item, result);
      done++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return done;
}

/** Labels for the dashboard and sources list. */
export function linkStatusText(status: number | null): string {
  if (status === null) return "Not checked yet";
  if (status === 0) return "No response";
  if (status >= 200 && status <= 299) return `OK (${status})`;
  if (status === 401 || status === 403 || status === 429) return `Blocked the checker (${status})`;
  return `Broken (${status})`;
}

export function isLinkOk(status: number | null): boolean {
  return status !== null && status >= 200 && status <= 299;
}
