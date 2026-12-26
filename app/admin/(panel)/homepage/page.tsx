import { Suspense } from "react";
import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { SLOT_MAX } from "@/lib/admin/homepage";
import { siteOrigin } from "@/lib/admin/editor";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import type { PickerItem } from "../pickers";
import { HomepageForm, type SlotPick } from "./HomepageForm";

export const metadata: Metadata = { title: "Homepage" };

type SlotRow = {
  slot: string;
  position: number;
  override_title: string | null;
  posts: { id: string; title: string; slug: string } | null;
  moods: { id: string } | null;
  movies: { id: string; title: string; year: number; slug: string } | null;
};

// PRD 8.14 Homepage curation
async function HomepageBody() {
  await requireStaff();
  const supabase = await createClient();
  const [slotsRes, moodsRes, origin] = await Promise.all([
    supabase.from("homepage_slots").select("slot, position, override_title, posts(id, title, slug), moods(id), movies(id, title, year, slug)").order("position"),
    supabase.from("moods").select("id, name").eq("status", "published").order("sort_order"),
    siteOrigin(supabase),
  ]);
  const slots = (must(slotsRes, "homepage slots") ?? []) as unknown as SlotRow[];
  const of = (slot: string) => slots.filter((s) => s.slot === slot);
  const postPick = (s: SlotRow | undefined): SlotPick => ({
    item: s?.posts ? ({ id: s.posts.id, label: s.posts.title, slug: s.posts.slug } as PickerItem) : null,
    title: s?.override_title ?? "",
  });
  const fill = <T,>(rows: T[], n: number, empty: () => T) => Array.from({ length: n }, (_, i) => rows[i] ?? empty());

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Homepage"
        description={
          <>
            Curate the home page and the{" "}
            <a href={`${origin}/ig`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">/ig</a> link page. Unpublishing a post or mood takes it out of its slot automatically.
          </>
        }
      />
      <HomepageForm
        moods={((moodsRes.data ?? []) as { id: string; name: string }[]).map((m) => ({ value: m.id, label: m.name }))}
        initial={{
          top: postPick(of("top_story")[0]),
          secondary: fill(of("secondary").map(postPick), SLOT_MAX.secondary, () => ({ item: null, title: "" })),
          mood: of("mood_of_day")[0]?.moods?.id ?? "",
          releasingManual: of("releasing_override").length > 0,
          releasing: fill(
            of("releasing_override").map((s) => (s.movies ? ({ id: s.movies.id, label: `${s.movies.title} (${s.movies.year})`, slug: s.movies.slug } as PickerItem) : null)),
            SLOT_MAX.releasing_override,
            () => null,
          ),
          igPinned: fill(of("ig_pinned").map(postPick), SLOT_MAX.ig_pinned, () => ({ item: null, title: "" })),
        }}
      />
    </div>
  );
}

export default function HomepagePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HomepageBody />
    </Suspense>
  );
}
