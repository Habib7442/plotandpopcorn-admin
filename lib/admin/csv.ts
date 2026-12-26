// "Paste rows" (rule A16): a small CSV reader. Handles quoted fields, "" escapes,
// commas and line breaks inside quotes, CRLF, and tab-separated text pasted
// from a spreadsheet.

export type CsvResult = { header: string[]; rows: Record<string, string>[]; error?: string };

export const MAX_PASTE_ROWS = 200;

function splitRecords(text: string, delimiter: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === "") quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      out.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    out.push(row);
  }
  return out.filter((r) => r.some((f) => f.trim() !== ""));
}

/** Parses pasted rows. The first line must be the expected header (in any column order). */
export function parseCsv(text: string, expected: readonly string[]): CsvResult {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) return { header: [], rows: [], error: "Paste the header line and at least one row." };
  const firstLine = trimmed.split(/\r?\n/, 1)[0];
  const delimiter = firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";
  const records = splitRecords(trimmed, delimiter);
  const header = records[0].map((h) => h.trim().toLowerCase());
  const missing = expected.filter((h) => !header.includes(h));
  if (missing.length) return { header, rows: [], error: `The first line must be the header: ${expected.join(",")}. Missing: ${missing.join(", ")}.` };
  const body = records.slice(1);
  if (body.length === 0) return { header, rows: [], error: "Add at least one row under the header." };
  if (body.length > MAX_PASTE_ROWS) return { header, rows: [], error: `Paste at most ${MAX_PASTE_ROWS} rows at a time.` };
  const rows = body.map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
  return { header, rows };
}

/** "yes", "true", "1", "y" → true. */
export function truthy(value: string | undefined): boolean {
  return /^(1|y|yes|true)$/i.test((value ?? "").trim());
}

/** One CSV line, quoting fields that need it. */
export function toCsvLine(cells: string[]): string {
  return cells.map((c) => (/[",\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",");
}
