// Repeating rows in editor forms are named like `sources[0].url` (PRD 8.3).
// The client numbers rows 0..n-1 in display order, so the index is the position.

const ROW_KEY = /^(\w+)\[(\d+)\]\.(\w+)$/;

/** Reads every `prefix[i].field` value into an array ordered by i (gaps dropped). */
export function readRows(formData: FormData, prefix: string): Record<string, string>[] {
  const rows = new Map<number, Record<string, string>>();
  for (const [key, value] of formData.entries()) {
    if (typeof value !== "string") continue;
    const m = ROW_KEY.exec(key);
    if (!m || m[1] !== prefix) continue;
    const i = Number(m[2]);
    if (i > 500) continue;
    const row = rows.get(i) ?? {};
    row[m[3]] = value;
    rows.set(i, row);
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}

export function rowName(prefix: string, index: number, field: string): string {
  return `${prefix}[${index}].${field}`;
}

/** "sources[2].claim" → { prefix: "sources", index: 2, field: "claim" } */
export function parseRowName(name: string): { prefix: string; index: number; field: string } | null {
  const m = ROW_KEY.exec(name);
  return m ? { prefix: m[1], index: Number(m[2]), field: m[3] } : null;
}

/** Comma-separated tag input → trimmed, de-duplicated array. */
export function readTags(value: FormDataEntryValue | null, max = 20, maxLen = 120): string[] {
  if (typeof value !== "string") return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value.split(",")) {
    const tag = raw.trim().replace(/\s+/g, " ").slice(0, maxLen);
    const key = tag.toLowerCase();
    if (tag && !seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out.slice(0, max);
}
