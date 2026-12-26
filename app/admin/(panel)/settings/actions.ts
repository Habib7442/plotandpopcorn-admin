"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import { slugify, SLUG_RE } from "@/lib/admin/slug";
import { optionalUuid } from "@/lib/admin/editor";
import { queueRevalidate } from "@/lib/admin/editor";

const NOT_ADMIN: FormState = { status: "error", message: "Only admins can change settings." };

const DOMAIN_RE = /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

// ---------------------------------------------------------------------------
// Site settings (PRD 8.21)
// ---------------------------------------------------------------------------

// Social profile links (public footer and Organization sameAs). Each must be an
// https link on that network's own domain; empty removes it from the site.
const SOCIAL = {
  instagram: ["instagram.com"],
  youtube: ["youtube.com"],
  x: ["x.com", "twitter.com"],
  facebook: ["facebook.com"],
} as const;
type SocialKey = keyof typeof SOCIAL;
const SOCIAL_KEYS = Object.keys(SOCIAL) as SocialKey[];
const socialField = (k: SocialKey) => `social_${k}`;

function readSocial(formData: FormData, errors: Record<string, string>): Record<SocialKey, string> {
  const out = {} as Record<SocialKey, string>;
  for (const k of SOCIAL_KEYS) {
    const raw = String(formData.get(socialField(k)) ?? "").trim();
    out[k] = raw;
    if (!raw) continue;
    let host = "";
    try {
      const u = new URL(raw);
      if (u.protocol === "https:") host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
    } catch {}
    if (!host || !SOCIAL[k].some((d) => host === d)) errors[socialField(k)] = `Use an https link on ${SOCIAL[k][0]}`;
  }
  return out;
}

const SITE_FIELDS = ["site_name", "tagline", "site_url", "default_author_name", "default_ai_note", "embed_allowlist", "takedown_email", ...SOCIAL_KEYS.map(socialField)];

const siteSchema = z.object({
  site_name: z.string().trim().min(2, "Use at least 2 characters").max(80, "Use at most 80 characters"),
  tagline: z.string().trim().max(160, "Use at most 160 characters").transform((v) => v || null),
  site_url: z
    .string()
    .trim()
    .refine((v) => /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i.test(v.replace(/\/+$/, "")), "Use the site's https address with no path, for example https://plotandpopcorn.site")
    .transform((v) => v.replace(/\/+$/, "").toLowerCase()),
  default_author_name: z.string().trim().min(2, "Use at least 2 characters").max(80, "Use at most 80 characters"),
  default_ai_note: z.string().trim().min(10, "Use at least 10 characters").max(160, "Use at most 160 characters"),
  takedown_email: z
    .string()
    .trim()
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter an email address, or leave it empty")
    .transform((v) => v || null),
});

export async function saveSiteSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return NOT_ADMIN;
  const values = formValues(formData, SITE_FIELDS);
  const parsed = siteSchema.safeParse(values);
  const errors: Record<string, string> = parsed.success ? {} : zodFieldErrors(parsed.error);

  const domains = [...new Set(String(formData.get("embed_allowlist") ?? "").split(/[\s,]+/).map((d) => d.trim().toLowerCase().replace(/^www\./, "")).filter(Boolean))];
  const badDomain = domains.find((d) => !DOMAIN_RE.test(d));
  if (badDomain) errors.embed_allowlist = `"${badDomain}" isn't a domain like youtube.com`;
  const languages = formData.getAll("enabled_languages").map(String).filter((l) => ["en", "hi"].includes(l));
  if (!languages.includes("en")) errors.enabled_languages = "English must stay enabled";
  const social_links = readSocial(formData, errors);
  if (!parsed.success || Object.keys(errors).length) return { status: "error", message: "Please fix the errors below.", fieldErrors: errors, values };

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("site_settings")
    .update({ ...parsed.data, social_links, embed_allowlist: domains, enabled_languages: languages, require_cover_or_embed: formData.get("require_cover_or_embed") === "on" })
    .eq("id", true)
    .select("id")
    .maybeSingle();
  if (error) return { status: "error", message: userMessage(error), values };
  if (!updated) return { status: "error", message: "Settings couldn't be saved. Is your account still an admin?", values };
  await queueRevalidate(supabase, ["/"]);
  revalidatePath("/admin/settings");
  return { status: "success", message: "Site settings saved." };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

const CATEGORY_FIELDS = ["name", "slug", "description", "min_words", "sort_order"];

const intIn = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => /^-?\d+$/.test(v) && Number(v) >= min && Number(v) <= max, message)
    .transform(Number);

const categorySchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(60, "Use at most 60 characters"),
  slug: z.string().trim().toLowerCase(),
  description: z.string().trim().max(300, "Use at most 300 characters").transform((v) => v || null),
  min_words: intIn(0, 5000, "Enter 0 to 5,000"),
  sort_order: intIn(-1000, 1000, "Enter a whole number"),
});

function slugOrError(raw: string, name: string): { slug: string } | { error: string } {
  const slug = raw || slugify(name);
  if (slug.length < 2 || slug.length > 60 || !SLUG_RE.test(slug)) return { error: "Use lowercase letters, digits and hyphens" };
  return { slug };
}

export async function saveCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return NOT_ADMIN;
  const values = formValues(formData, CATEGORY_FIELDS);
  const id = String(formData.get("id") ?? "");
  if (id && !z.uuid().safeParse(id).success) return { status: "error", message: "Unknown category." };
  const parsed = categorySchema.safeParse(values);
  if (!parsed.success) return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), values };
  const s = slugOrError(parsed.data.slug, parsed.data.name);
  if ("error" in s) return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: s.error }, values };
  const row = { ...parsed.data, slug: s.slug, requires_movie: formData.get("requires_movie") === "on" };

  const supabase = await createClient();
  const dup = (e: { code?: string }) =>
    e.code === "23505" ? ({ status: "error", message: "Another category already has this name or slug.", fieldErrors: { name: "Must be unique", slug: "Must be unique" }, values } as FormState) : null;
  if (!id) {
    const { data, error } = await supabase.from("categories").insert(row).select("id").single();
    if (error) return dup(error) ?? { status: "error", message: userMessage(error), values };
    revalidatePath("/admin/settings/categories");
    redirect(`/admin/settings/categories/${data.id}?saved=1`);
  }
  const { data: updated, error } = await supabase.from("categories").update(row).eq("id", id).select("id").maybeSingle();
  if (error) return dup(error) ?? { status: "error", message: userMessage(error), values };
  if (!updated) return { status: "error", message: "This category no longer exists.", values };
  revalidatePath("/admin/settings/categories");
  revalidatePath(`/admin/settings/categories/${id}`);
  return { status: "success", message: "Category saved." };
}

export async function deleteCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return NOT_ADMIN;
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown category." };
  const supabase = await createClient();
  // Also refused by the database (posts.category_id is ON DELETE RESTRICT, 23503 below).
  const { count, error: countError } = await supabase.from("posts").select("id", { count: "exact", head: true }).eq("category_id", id);
  if (countError) return { status: "error", message: `Couldn't check which posts use this category: ${userMessage(countError)}` };
  if ((count ?? 0) > 0) return { status: "error", message: `${count} post(s) use this category. Move them to another category first.` };
  const { data: gone, error } = await supabase.from("categories").delete().eq("id", id).select("id").maybeSingle();
  if (error) return { status: "error", message: error.code === "23503" ? "Posts now use this category." : userMessage(error) };
  if (!gone) return { status: "error", message: "This category no longer exists." };
  revalidatePath("/admin/settings/categories");
  redirect("/admin/settings/categories?deleted=1");
}

// ---------------------------------------------------------------------------
// Platforms
// ---------------------------------------------------------------------------

const PLATFORM_FIELDS = ["name", "slug", "website_domain", "sort_order"];
const RESERVED_PLATFORM_SLUGS = ["this-week", "week"];

const platformSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(60, "Use at most 60 characters"),
  slug: z.string().trim().toLowerCase(),
  website_domain: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => v.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, ""))
    .refine((v) => v === "" || DOMAIN_RE.test(v), "Use a domain like netflix.com")
    .transform((v) => v || null),
  sort_order: intIn(-1000, 1000, "Enter a whole number"),
  logo_media_id: optionalUuid("Choose an image from the list"),
});

export async function savePlatform(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return NOT_ADMIN;
  const values = formValues(formData, PLATFORM_FIELDS);
  const id = String(formData.get("id") ?? "");
  if (id && !z.uuid().safeParse(id).success) return { status: "error", message: "Unknown platform." };
  const parsed = platformSchema.safeParse({ ...values, logo_media_id: String(formData.get("logo_media_id") ?? "") });
  if (!parsed.success) return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), values };
  const s = slugOrError(parsed.data.slug, parsed.data.name);
  if ("error" in s) return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: s.error }, values };
  // The platform page lives at /ott/{slug}; these are taken by the OTT week pages.
  if (RESERVED_PLATFORM_SLUGS.includes(s.slug)) {
    return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "This slug is used by another page. Choose a different one." }, values };
  }

  const supabase = await createClient();
  if (parsed.data.logo_media_id) {
    const { data: logo } = await supabase.from("media").select("origin").eq("id", parsed.data.logo_media_id).maybeSingle();
    if (!logo || !["licensed", "press_kit"].includes(logo.origin as string)) {
      return { status: "error", message: "Please fix the errors below.", fieldErrors: { logo_media_id: "Use a licensed or press-kit image" }, values };
    }
  }
  const row = { ...parsed.data, slug: s.slug, is_active: formData.get("is_active") === "on" };
  const dup = (e: { code?: string }) =>
    e.code === "23505" ? ({ status: "error", message: "Another platform already has this name or slug.", fieldErrors: { name: "Must be unique", slug: "Must be unique" }, values } as FormState) : null;
  if (!id) {
    const { data, error } = await supabase.from("platforms").insert(row).select("id").single();
    if (error) return dup(error) ?? { status: "error", message: userMessage(error), values };
    await queueRevalidate(supabase, [`/ott/${s.slug}`, "/sitemap.xml"]);
    revalidatePath("/admin/settings/platforms");
    redirect(`/admin/settings/platforms/${data.id}?saved=1`);
  }
  const { data: before } = await supabase.from("platforms").select("slug").eq("id", id).maybeSingle();
  const { data: updated, error } = await supabase.from("platforms").update(row).eq("id", id).select("id").maybeSingle();
  if (error) return dup(error) ?? { status: "error", message: userMessage(error), values };
  if (!updated) return { status: "error", message: "This platform no longer exists.", values };
  // Name and logo show on its page and in the OTT lists.
  await queueRevalidate(supabase, [`/ott/${s.slug}`, ...(before && before.slug !== s.slug ? [`/ott/${before.slug}`] : []), "/ott/this-week", "/sitemap.xml"]);
  revalidatePath("/admin/settings/platforms");
  revalidatePath(`/admin/settings/platforms/${id}`);
  return { status: "success", message: "Platform saved." };
}

export async function deletePlatform(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return NOT_ADMIN;
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown platform." };
  const supabase = await createClient();
  // Also refused by the database (availability.platform_id is ON DELETE RESTRICT, 23503 below).
  const { count, error: countError } = await supabase.from("availability").select("id", { count: "exact", head: true }).eq("platform_id", id);
  if (countError) return { status: "error", message: `Couldn't check which rows use this platform: ${userMessage(countError)}` };
  if ((count ?? 0) > 0) return { status: "error", message: `${count} where-to-watch row(s) use this platform. Untick Active instead.` };
  const { data: gone, error } = await supabase.from("platforms").delete().eq("id", id).select("id").maybeSingle();
  if (error) return { status: "error", message: error.code === "23503" ? "Something still uses this platform. Untick Active instead." : userMessage(error) };
  if (!gone) return { status: "error", message: "This platform no longer exists." };
  revalidatePath("/admin/settings/platforms");
  redirect("/admin/settings/platforms?deleted=1");
}
