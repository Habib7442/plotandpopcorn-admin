import { z } from "zod";

// PRD 8: lowercase letters, digits and hyphens, 3 to 80 characters.
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

/** Empty is allowed (the server then makes one from the title). */
export const optionalSlug = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => v === "" || (v.length >= 3 && v.length <= 80 && SLUG_RE.test(v)), "Use 3 to 80 lowercase letters, digits and hyphens, for example king-2026");
