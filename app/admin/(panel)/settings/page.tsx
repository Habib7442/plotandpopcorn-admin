import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { SiteSettingsForm } from "./SettingsForms";

export const metadata: Metadata = { title: "Site settings" };

async function SiteSettingsBody() {
  await requireAdminPage();
  const supabase = await createClient();
  const s = must(await supabase.from("site_settings").select("*").maybeSingle(), "the site settings");
  if (!s) throw new Error("Couldn't load the site settings");
  const social = (s.social_links ?? {}) as Record<string, string>;
  return (
    <SiteSettingsForm
      initial={{
        site_name: s.site_name,
        tagline: s.tagline ?? "",
        site_url: s.site_url ?? "",
        default_author_name: s.default_author_name,
        default_ai_note: s.default_ai_note,
        enabled_languages: s.enabled_languages ?? ["en"],
        embed_allowlist: (s.embed_allowlist ?? []).join(", "),
        require_cover_or_embed: s.require_cover_or_embed,
        takedown_email: s.takedown_email ?? "",
        social_instagram: social.instagram ?? "",
        social_youtube: social.youtube ?? "",
        social_x: social.x ?? "",
        social_facebook: social.facebook ?? "",
      }}
    />
  );
}

export default function SiteSettingsPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Site settings" description="Admin only. Changes apply to new saves and the public site." />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <SiteSettingsBody />
      </Suspense>
    </div>
  );
}
