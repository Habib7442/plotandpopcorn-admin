"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import type { FormState } from "@/lib/form";
import { logEvent } from "@/lib/admin/release-db";
import { queueRevalidate } from "@/lib/admin/editor";
import { SLOT_MAX } from "@/lib/admin/homepage";

// PRD 8.14 Homepage curation. Save replaces every slot row, then refreshes / and /ig.

const MAX = SLOT_MAX;

type Slot = { slot: string; post_id?: string; mood_id?: string; movie_id?: string; override_title: string | null; position: number };

const uuid = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return z.uuid().safeParse(s).success ? s : null;
};
const title = (v: FormDataEntryValue | null) => String(v ?? "").trim().slice(0, 80) || null;

export async function saveHomepage(_prev: FormState, formData: FormData): Promise<FormState> {
  const at = Date.now();
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again.", at };
  const slots: Slot[] = [];
  const errors: Record<string, string> = {};

  const top = uuid(formData.get("top_story"));
  if (top) slots.push({ slot: "top_story", post_id: top, override_title: title(formData.get("top_story_title")), position: 0 });
  for (let i = 0; i < MAX.secondary; i++) {
    const id = uuid(formData.get(`secondary_${i}`));
    if (id) slots.push({ slot: "secondary", post_id: id, override_title: title(formData.get(`secondary_${i}_title`)), position: i });
  }
  const mood = uuid(formData.get("mood_of_day"));
  if (mood) slots.push({ slot: "mood_of_day", mood_id: mood, override_title: null, position: 0 });
  if (formData.get("releasing_manual") === "on") {
    for (let i = 0; i < MAX.releasing_override; i++) {
      const id = uuid(formData.get(`releasing_${i}`));
      if (id) slots.push({ slot: "releasing_override", movie_id: id, override_title: null, position: i });
    }
    if (!slots.some((s) => s.slot === "releasing_override")) errors.releasing_0 = "Choose at least one movie, or untick the manual list";
  }
  for (let i = 0; i < MAX.ig_pinned; i++) {
    const id = uuid(formData.get(`ig_pinned_${i}`));
    if (id) slots.push({ slot: "ig_pinned", post_id: id, override_title: title(formData.get(`ig_pinned_${i}_title`)), position: i });
  }

  // No post twice in the story slots.
  const storyIds = slots.filter((s) => s.slot === "top_story" || s.slot === "secondary").map((s) => s.post_id);
  if (new Set(storyIds).size !== storyIds.length) errors.top_story = "A post can fill only one story slot";

  const supabase = await createClient();
  // Slots point only at published items (PRD 8.14).
  const postIds = [...new Set(slots.flatMap((s) => (s.post_id ? [s.post_id] : [])))];
  const movieIds = [...new Set(slots.flatMap((s) => (s.movie_id ? [s.movie_id] : [])))];
  const [posts, moods, movies] = await Promise.all([
    postIds.length ? supabase.from("posts").select("id").in("id", postIds).eq("status", "published") : { data: [] },
    mood ? supabase.from("moods").select("id").eq("id", mood).eq("status", "published") : { data: [] },
    movieIds.length ? supabase.from("movies").select("id").in("id", movieIds).eq("status", "published") : { data: [] },
  ]);
  const ok = new Set([...(posts.data ?? []), ...(moods.data ?? []), ...(movies.data ?? [])].map((r) => r.id as string));
  const field = (s: Slot) => (s.slot === "top_story" || s.slot === "mood_of_day" ? s.slot : `${s.slot === "releasing_override" ? "releasing" : s.slot}_${s.position}`);
  for (const s of slots) {
    const target = s.post_id ?? s.mood_id ?? s.movie_id!;
    if (!ok.has(target)) errors[field(s)] = "This item isn't published any more. Choose another";
  }
  if (Object.keys(errors).length) return { status: "error", message: "Please fix the errors below.", fieldErrors: errors, at };

  const { error: delError } = await supabase.from("homepage_slots").delete().not("id", "is", null);
  if (delError) return { status: "error", message: userMessage(delError), at };
  if (slots.length) {
    const { error } = await supabase.from("homepage_slots").insert(slots);
    if (error) return { status: "error", message: `The old slots were cleared but the new ones couldn't be saved: ${userMessage(error)} Save again.`, at };
  }
  await logEvent(supabase, "update", "homepage_slots", null, `Saved the homepage: ${slots.length} slot ${slots.length === 1 ? "item" : "items"}`);
  await queueRevalidate(supabase, ["/", "/ig"]);
  revalidatePath("/admin/homepage");
  return { status: "success", message: "Homepage saved. The home page and /ig refresh within a minute.", at };
}
