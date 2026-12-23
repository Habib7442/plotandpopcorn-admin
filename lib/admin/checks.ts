// Publish checklist (PRD 12.3). Each check is shown with ✓ / ✗ / ⚠ and plain text.

export type Check = { id: string; level: "pass" | "fail" | "warn"; text: string };

export function pass(id: string, text: string): Check {
  return { id, level: "pass", text };
}
export function fail(id: string, text: string): Check {
  return { id, level: "fail", text };
}
export function warn(id: string, text: string): Check {
  return { id, level: "warn", text };
}

export function hardFailures(checks: Check[]): Check[] {
  return checks.filter((c) => c.level === "fail");
}

/** True when Markdown contains something that looks like an HTML tag (PRD 5.2: no raw HTML). */
export function hasRawHtml(md: string | null | undefined): boolean {
  if (!md) return false;
  const withoutCode = md.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  return /<\/?[a-zA-Z][\w-]*(\s[^<>]*)?\/?>|<!--/.test(withoutCode);
}

/** URLs alone on their own line are embeds (PRD 5.2). */
export function embedUrls(md: string | null | undefined): string[] {
  if (!md) return [];
  return md
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^https?:\/\/\S+$/.test(l));
}

export function hostAllowed(url: string, allowlist: string[]): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return allowlist.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

export function wordCount(md: string | null | undefined): number {
  if (!md) return 0;
  const text = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[\[[^\]]*\]\]/g, " x ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, " $1 ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[#>*_`|~-]/g, " ");
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Common SEO soft checks S1 and S2. */
export function seoChecks(seoTitle: string | null, metaDescription: string | null): Check[] {
  const out: Check[] = [];
  if (!seoTitle) out.push(warn("S1", "SEO title is empty, so the title is used."));
  else if (seoTitle.length > 60) out.push(warn("S1", "SEO title is over 60 characters."));
  else out.push(pass("S1", "SEO title is within 60 characters."));
  if (!metaDescription) out.push(warn("S2", "Meta description is empty, so a fallback is used."));
  else if (metaDescription.length < 50 || metaDescription.length > 160) out.push(warn("S2", "Meta description should be 50 to 160 characters."));
  else out.push(pass("S2", "Meta description is 50 to 160 characters."));
  return out;
}

/** H11 for one Markdown field. */
export function markdownChecks(label: string, md: string | null, allowlist: string[]): Check[] {
  const out: Check[] = [];
  if (hasRawHtml(md)) out.push(fail("H11", `${label} contains HTML tags. Use Markdown only.`));
  const bad = embedUrls(md).filter((u) => !hostAllowed(u, allowlist));
  if (bad.length) out.push(fail("H11", `${label} has an embed from a domain that isn't allowed: ${bad[0]}`));
  return out;
}
