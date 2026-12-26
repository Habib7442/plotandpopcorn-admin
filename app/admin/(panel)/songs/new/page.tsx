import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/admin/StaffGate";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { SongForm } from "../SongForm";

export const metadata: Metadata = { title: "New song" };

export default function NewSongPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <EditorHeader back={{ href: "/admin/songs", label: "Songs & charts" }} title="New song" />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <StaffGate>
          <SongForm
            initial={{ title: "", slug: "", movie: null, album_title: "", singers: "", composer: "", lyricist: "", language: "hi", youtube_url: "", spotify_url: "", about_md: "" }}
          />
        </StaffGate>
      </Suspense>
    </div>
  );
}
