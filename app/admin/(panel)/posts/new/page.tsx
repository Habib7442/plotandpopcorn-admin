import { Suspense } from "react";
import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { PostForm } from "../PostForm";
import { loadPostContext } from "../load";

export const metadata: Metadata = { title: "New post" };

async function NewPostBody() {
  await requireStaff();
  const ctx = await loadPostContext();
  return (
    <PostForm
      categories={ctx.categories}
      languages={ctx.languages}
      allowlist={ctx.allowlist}
      moods={ctx.moods}
      revisions={[]}
      previewCount={0}
      today={todayIST()}
      initial={{
        status: "draft",
        ready_for_review: false,
        publish_at: null,
        title: "",
        slug: "",
        category_id: "",
        answer_line: "",
        excerpt: "",
        language: ctx.languages[0] ?? "en",
        featured: false,
        author_name: ctx.authorName,
        body_md: "",
        top_embed_url: "",
        movies: [],
        people: [],
        mood_ids: [],
        verdict_md: "",
        where_to_watch_note: "",
        cover: null,
        sources: [],
        ai_assisted: true,
        ai_note: ctx.aiNote,
        ig_caption: "",
        reel_outline: "",
        seo: { seo_title: "", meta_description: "", og_image: null, canonical_url: "", schema_type: "NewsArticle", noindex: false },
        publish_date: "",
        publish_time: "",
      }}
    />
  );
}

export default function NewPostPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <EditorHeader back={{ href: "/admin/posts", label: "Posts" }} title="New post" />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <NewPostBody />
      </Suspense>
    </div>
  );
}
