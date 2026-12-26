import { Suspense } from "react";
import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/format";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { MovieForm } from "../MovieForm";

export const metadata: Metadata = { title: "New movie or series" };

async function NewMovieBody() {
  const me = await requireStaff();
  const supabase = await createClient();
  const { data: platforms } = await supabase.from("platforms").select("id, name").eq("is_active", true).order("sort_order").order("name");
  return (
    <MovieForm
      platforms={platforms ?? []}
      today={todayIST()}
      isAdmin={me.role === "admin"}
      initial={{
        status: "draft",
        title: "",
        original_title: "",
        slug: "",
        kind: "film",
        year: String(new Date().getFullYear()),
        industry: "",
        original_language: "",
        languages: [],
        genres: [],
        synopsis_md: "",
        release_date_india: "",
        release_date_precision: "tba",
        release_status: "announced",
        runtime_minutes: "",
        certificate: "",
        season_count: "",
        production_houses: "",
        poster: null,
        backdrop: null,
        trailer_url: "",
        verdict_md: "",
        links: {},
        tracker_status: "draft",
        tracker_intro_md: "",
        roundup_status: "draft",
        roundup_intro_md: "",
        tracker_seo_title: "",
        tracker_meta_description: "",
        roundup_seo_title: "",
        roundup_meta_description: "",
        imdb_id: "",
        tmdb_id: "",
        seo: { seo_title: "", meta_description: "", og_image: null, canonical_url: "", schema_type: "Movie", noindex: false },
        credits: [],
        availability: [],
        sources: [],
      }}
    />
  );
}

export default function NewMoviePage() {
  return (
    <div className="max-w-4xl space-y-6">
      <EditorHeader back={{ href: "/admin/movies", label: "Movies & series" }} title="New movie or series" />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <NewMovieBody />
      </Suspense>
    </div>
  );
}
