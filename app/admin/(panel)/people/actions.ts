"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { zodFieldErrors, type FormState } from "@/lib/form";
import { readTags } from "@/lib/admin/rows";
import { optionalSlug } from "@/lib/admin/slug";
import { PERSON_LINKS, readOfficialLinks } from "@/lib/admin/links";
import { checklistFor, nextStatus, readIntent, SUCCESS_TEXT, type Status } from "@/lib/admin/intent";
import { fail, hardFailures, markdownChecks, pass, seoChecks, type Check } from "@/lib/admin/checks";
import {
  createPreviewLink,
  liveUrl,
  optionalUuid,
  publicPath,
  queueRevalidate,
  revokePreviewLinks,
  seoSchema,
  slugTaken,
  uniqueSlug,
} from "@/lib/admin/editor";

const schema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(120, "Use at most 120 characters"),
  slug: optionalSlug,
  short_bio_md: z.string().trim().max(600, "Use at most 600 characters").transform((v) => v || null),
  image_media_id: optionalUuid("Choose an image from the list"),
  og_image_id: optionalUuid("Choose an image from the list"),
  schema_type: z.enum(["WebPage"], { message: "Choose a schema type" }),
  ...seoSchema,
});

const NOT_STAFF: FormState = { status: "error", message: "Your session has ended. Sign in again." };

async function allowlist(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string[]> {
  const { data } = await supabase.from("site_settings").select("embed_allowlist").maybeSingle();
  return (data?.embed_allowlist as string[] | undefined) ?? [];
}

/** PRD 8.6: create or edit a person. One action for every action-bar button. */
export async function savePerson(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const intent = readIntent(formData);
  const id = String(formData.get("id") ?? "");
  if (id && !z.uuid().safeParse(id).success) return { status: "error", message: "Unknown person." };
  const supabase = await createClient();
  const at = Date.now();

  if (intent === "revoke_previews") {
    if (!id) return { status: "error", message: "Save the person first." };
    try {
      const n = await revokePreviewLinks(supabase, "person", id);
      return { status: "success", message: n ? `Revoked ${n} preview link(s).` : "There were no active preview links.", at };
    } catch (e) {
      return { status: "error", message: userMessage(e), at };
    }
  }

  const parsed = schema.safeParse({
    name: formData.get("name") ?? "",
    slug: formData.get("slug") ?? "",
    short_bio_md: formData.get("short_bio_md") ?? "",
    image_media_id: formData.get("image_media_id") ?? "",
    og_image_id: formData.get("og_image_id") ?? "",
    schema_type: formData.get("schema_type") ?? "WebPage",
    seo_title: formData.get("seo_title") ?? "",
    meta_description: formData.get("meta_description") ?? "",
    canonical_url: formData.get("canonical_url") ?? "",
    noindex: formData.get("noindex") === "on",
  });
  const links = readOfficialLinks(formData, PERSON_LINKS);
  const errors = { ...(parsed.success ? {} : zodFieldErrors(parsed.error)), ...links.errors };
  if (!parsed.success || Object.keys(errors).length) {
    return { status: "error", message: "Please fix the errors below.", fieldErrors: errors, at };
  }
  const data = parsed.data;
  const also_known_as = readTags(formData.get("also_known_as"), 20, 120);

  // Current row (status and slug) for edits.
  let current: { status: Status; slug: string } | null = null;
  if (id) {
    const { data: row, error } = await supabase.from("people").select("status, slug").eq("id", id).maybeSingle();
    if (error) return { status: "error", message: userMessage(error), at };
    if (!row) return { status: "error", message: "This person no longer exists.", at };
    current = row as { status: Status; slug: string };
  }

  // Slug: typed one must be free; empty makes one from the name.
  let slug = data.slug;
  if (slug) {
    if (await slugTaken(supabase, "people", slug, id || undefined)) {
      return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another person already uses this slug" }, at };
    }
  } else {
    const made = await uniqueSlug(supabase, "people", data.name, id || undefined);
    if (!made) return { status: "error", message: "Couldn't make a slug from the name. Type one.", fieldErrors: { slug: "Type a slug" }, at };
    slug = made;
  }

  // Publish checklist (PRD 12.3).
  const which = checklistFor(intent);
  if (which) {
    const checks: Check[] = [
      data.name ? pass("H1", "Name is present.") : fail("H1", "Add a name."),
      pass("H2", `Slug ${slug} is valid and free.`),
      ...markdownChecks("Short bio", data.short_bio_md, await allowlist(supabase)),
      ...seoChecks(data.seo_title, data.meta_description),
    ];
    if (intent.startsWith("check_")) return { status: "idle", checks, confirm: which, at };
    if (hardFailures(checks).length) return { status: "error", message: "The checklist has failed checks.", checks, confirm: which, at };
  }

  const next = nextStatus(intent, current?.status ?? null);
  if ("error" in next) return { status: "error", message: next.error, at };
  if (!id && next.status !== "draft") return { status: "error", message: "Save the draft first.", at };

  const row = {
    name: data.name,
    slug,
    also_known_as,
    short_bio_md: data.short_bio_md,
    image_media_id: data.image_media_id,
    official_links: links.links,
    seo_title: data.seo_title,
    meta_description: data.meta_description,
    og_image_id: data.og_image_id,
    canonical_url: data.canonical_url,
    schema_type: data.schema_type,
    noindex: data.noindex,
    status: next.status,
  };

  if (!id) {
    const { data: created, error } = await supabase.from("people").insert(row).select("id").single();
    if (error) {
      if (error.code === "23505") return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another person already uses this slug" }, at };
      return { status: "error", message: userMessage(error), at };
    }
    revalidatePath("/admin/people");
    redirect(`/admin/people/${created.id}?saved=1`);
  }

  const { data: updated, error } = await supabase.from("people").update(row).eq("id", id).select("id").maybeSingle();
  if (error) {
    if (error.code === "23505") return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another person already uses this slug" }, at };
    return { status: "error", message: userMessage(error), at };
  }
  if (!updated) return { status: "error", message: "This person no longer exists, or you can't edit it.", at };

  const wasLive = current?.status === "published";
  const isLive = next.status === "published";
  // Archive refreshes even when already archived, so pressing it again retries
  // a refresh whose queueing failed the first time.
  if (wasLive || isLive || intent === "archive") {
    const paths = [publicPath("people", slug)];
    if (current && current.slug !== slug) paths.push(publicPath("people", current.slug));
    await queueRevalidate(supabase, [...paths, "/sitemap.xml"]);
  }

  revalidatePath("/admin/people");
  revalidatePath(`/admin/people/${id}`);

  if (intent === "preview") {
    const url = await createPreviewLink(supabase, "person", id, publicPath("people", slug));
    if (!url) return { status: "error", message: "Saved, but the preview link couldn't be created. Try again.", at };
    return { status: "success", message: SUCCESS_TEXT.preview, previewUrl: url, at };
  }
  const message = SUCCESS_TEXT[intent] ?? "Saved.";
  return { status: "success", message, liveUrl: isLive ? await liveUrl(supabase, "people", slug) : undefined, at };
}

/** Admin only; the slug must be typed to go ahead (PRD 8.3 section 12 pattern). */
export async function deletePerson(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete people." };
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown person." };
  const supabase = await createClient();
  const { data: person } = await supabase.from("people").select("slug, status").eq("id", id).maybeSingle();
  if (!person) return { status: "error", message: "This person no longer exists." };
  if (String(formData.get("confirm_text") ?? "").trim() !== person.slug) {
    return { status: "error", message: "Type the slug exactly to confirm." };
  }
  const [{ count: credits }, { count: posts }] = await Promise.all([
    supabase.from("movie_credits").select("id", { count: "exact", head: true }).eq("person_id", id),
    supabase.from("post_people").select("id", { count: "exact", head: true }).eq("person_id", id),
  ]);
  if ((credits ?? 0) + (posts ?? 0) > 0) {
    return { status: "error", message: `This person has ${credits ?? 0} credit(s) and ${posts ?? 0} linked post(s). Remove those first.` };
  }
  const { data: gone, error } = await supabase.from("people").delete().eq("id", id).select("id").maybeSingle();
  if (error) {
    if (error.code === "23503") return { status: "error", message: "This person is now linked to a movie or post. Remove those links first." };
    return { status: "error", message: userMessage(error) };
  }
  if (!gone) return { status: "error", message: "This person no longer exists, or you can't delete it." };
  // Archived pages were public once (410 now); refresh those too.
  if (person.status === "published" || person.status === "archived") await queueRevalidate(supabase, [publicPath("people", person.slug), "/sitemap.xml"]);
  revalidatePath("/admin/people");
  redirect("/admin/people?deleted=1");
}
