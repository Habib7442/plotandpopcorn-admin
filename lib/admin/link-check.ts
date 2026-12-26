// Admin PRD 8.10: the daily link checker. It asks for headers only and never
// reads or stores page content.
//
// Sources are typed in by staff, so the checker refuses anything that isn't a
// public HTTPS page: every DNS answer is checked against private and reserved
// ranges, and the connection is made to the address that passed (no second
// lookup to rebind). Redirects are followed one hop at a time, and each hop's
// destination goes through the same checks.

import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { BlockList, isIP } from "node:net";
import { Agent, fetch } from "undici";

const UA = "PlotandPopcornLinkCheck/1.0 (+https://plotandpopcorn.site)";
/** Whole check of one URL (HEAD, then GET, with every redirect hop). */
const TOTAL_TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 5;

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 128], ["::1", 128], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 23],
  ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) blocked.addSubnet(net, bits, "ipv6");

/** True for an address the checker may connect to. IPv4-mapped IPv6 is judged as IPv4. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) {
    const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
    if (mapped) return isPublicAddress(mapped[1]);
    return !blocked.check(address, "ipv6");
  }
  return false;
}

/** Sources must be public https pages on a named host. */
export function isCheckableUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  if (u.port && u.port !== "443") return false;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return false;
  if (isIP(host.replace(/^\[|\]$/g, ""))) return false; // raw IPs
  return host.includes(".");
}

class BlockedAddressError extends Error {}

/** DNS lookup that fails unless every answer is a public address; the socket connects to one of them. */
function safeLookup(
  hostname: string,
  options: { all?: boolean; family?: number | string },
  callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
): void {
  dnsLookup(hostname, { all: true, family: typeof options.family === "number" ? options.family : 0 }, (err, addresses) => {
    if (err) return callback(err, []);
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new BlockedAddressError(`${hostname} resolves to a non-public address`) as NodeJS.ErrnoException, []);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

const agent = new Agent({ connect: { lookup: safeLookup as never }, connections: 16 });

/** One method, redirects followed by hand. Returns the final status, or the 3xx when the next hop isn't allowed. */
async function request(url: string, method: "HEAD" | "GET", signal: AbortSignal): Promise<number> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(current, {
      method,
      redirect: "manual",
      signal,
      dispatcher: agent,
      headers: { "user-agent": UA, accept: "text/html,*/*;q=0.8" },
    });
    await res.body?.cancel().catch(() => {}); // headers only: drop the body unread
    const location = res.headers.get("location");
    if (res.status < 300 || res.status > 399 || !location) return res.status;
    let next: string;
    try {
      next = new URL(location, current).toString();
    } catch {
      return res.status;
    }
    // A redirect to a non-public or non-https address ends the check at the redirect.
    if (!isCheckableUrl(next)) return res.status;
    current = next;
  }
  return 0; // too many redirects
}

/** HTTP status of a URL: HEAD first, then GET when HEAD isn't a 2xx (some servers mishandle HEAD). 0 = no response. */
export async function checkUrl(url: string): Promise<number> {
  if (!isCheckableUrl(url)) return 0;
  const signal = AbortSignal.timeout(TOTAL_TIMEOUT_MS);
  let head = 0;
  try {
    head = await request(url, "HEAD", signal);
    if (head >= 200 && head <= 299) return head;
  } catch {
    // fall through to GET
  }
  if (signal.aborted) return head;
  try {
    return await request(url, "GET", signal);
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
  if (status >= 300 && status <= 399) return `Redirects somewhere we don't follow (${status})`;
  return `Broken (${status})`;
}

export function isLinkOk(status: number | null): boolean {
  return status !== null && status >= 200 && status <= 299;
}
