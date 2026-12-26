"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CheckboxField, TextAreaField, TextField } from "@/components/admin/Field";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { CheckboxGroup } from "@/components/admin/editor/EditorBits";
import { MediaPicker } from "@/components/admin/editor/MediaPicker";
import { idle, type FormState } from "@/lib/form";
import type { PickerItem } from "../pickers";
import { saveCategory, savePlatform, saveSiteSettings } from "./actions";

const saved = (message: string): FormState => ({ status: "success", message });

const SITE_LABELS = {
  site_name: "Site name",
  tagline: "Tagline",
  site_url: "Site URL",
  default_author_name: "Default author name",
  default_ai_note: "Default AI disclosure line",
  enabled_languages: "Enabled languages",
  embed_allowlist: "Embed domain allowlist",
  require_cover_or_embed: "Require a cover image or top embed to publish",
  takedown_email: "Contact email for takedowns",
  social_instagram: "Instagram",
  social_youtube: "YouTube",
  social_x: "X (Twitter)",
  social_facebook: "Facebook",
};

export type SiteValues = {
  site_name: string;
  tagline: string;
  site_url: string;
  default_author_name: string;
  default_ai_note: string;
  enabled_languages: string[];
  embed_allowlist: string;
  require_cover_or_embed: boolean;
  takedown_email: string;
  social_instagram: string;
  social_youtube: string;
  social_x: string;
  social_facebook: string;
};

export function SiteSettingsForm({ initial }: { initial: SiteValues }) {
  const [state, action] = useActionState(saveSiteSettings, idle);
  const v = { ...initial, ...state.values };
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-6" noValidate>
      <StatusBanner state={state} labels={SITE_LABELS} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label={SITE_LABELS.site_name} name="site_name" required maxLength={80} defaultValue={v.site_name} error={e.site_name} />
        <TextField label={SITE_LABELS.tagline} name="tagline" maxLength={160} defaultValue={v.tagline} error={e.tagline} />
        <TextField label={SITE_LABELS.site_url} name="site_url" type="url" inputMode="url" required defaultValue={v.site_url} error={e.site_url} hint="Used for live links, preview links and revalidation." />
        <TextField label={SITE_LABELS.takedown_email} name="takedown_email" type="email" defaultValue={v.takedown_email} error={e.takedown_email} hint="Shown on public pages." />
        <TextField label={SITE_LABELS.default_author_name} name="default_author_name" required maxLength={80} defaultValue={v.default_author_name} error={e.default_author_name} />
        <TextField label={SITE_LABELS.default_ai_note} name="default_ai_note" required maxLength={160} defaultValue={v.default_ai_note} error={e.default_ai_note} />
        <div className="sm:col-span-2">
          <CheckboxGroup
            legend={SITE_LABELS.enabled_languages}
            name="enabled_languages"
            options={[
              { value: "en", label: "English (en)" },
              { value: "hi", label: "Hindi (hi)" },
            ]}
            defaultValues={initial.enabled_languages}
            error={e.enabled_languages}
          />
        </div>
        <div className="sm:col-span-2">
          <TextAreaField
            label={SITE_LABELS.embed_allowlist}
            name="embed_allowlist"
            rows={2}
            defaultValue={v.embed_allowlist}
            error={e.embed_allowlist}
            hint="Domains separated by commas. A link alone on its own line becomes an embed only for these."
          />
        </div>
        <div className="sm:col-span-2">
          <CheckboxField label={SITE_LABELS.require_cover_or_embed} name="require_cover_or_embed" defaultChecked={initial.require_cover_or_embed} error={e.require_cover_or_embed} />
        </div>
        <fieldset className="grid gap-5 sm:col-span-2 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-medium">Social profiles</legend>
          <p className="-mt-3 text-xs text-muted-foreground sm:col-span-2">Shown in the public footer and given to Google. Leave a field empty to hide it.</p>
          <TextField label={SITE_LABELS.social_instagram} name="social_instagram" type="url" inputMode="url" placeholder="https://www.instagram.com/…" defaultValue={v.social_instagram} error={e.social_instagram} />
          <TextField label={SITE_LABELS.social_youtube} name="social_youtube" type="url" inputMode="url" placeholder="https://www.youtube.com/@…" defaultValue={v.social_youtube} error={e.social_youtube} />
          <TextField label={SITE_LABELS.social_x} name="social_x" type="url" inputMode="url" placeholder="https://x.com/…" defaultValue={v.social_x} error={e.social_x} />
          <TextField label={SITE_LABELS.social_facebook} name="social_facebook" type="url" inputMode="url" placeholder="https://www.facebook.com/…" defaultValue={v.social_facebook} error={e.social_facebook} />
        </fieldset>
        <div className="text-sm text-muted-foreground sm:col-span-2">
          <p>Timezone: Asia/Kolkata (IST), fixed.</p>
          <p>
            Minimum word counts are set per category in{" "}
            <Link href="/admin/settings/categories" className="underline underline-offset-4">
              Categories
            </Link>
            .
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t pt-5">
        <SubmitButton testId="save-settings" pendingText="Saving…">
          Update
        </SubmitButton>
      </div>
    </form>
  );
}

const CATEGORY_LABELS = { name: "Name", slug: "Slug", description: "Description", requires_movie: "Posts need a linked movie", min_words: "Minimum words", sort_order: "Sort order" };

export function CategoryForm({
  initial,
  justSaved,
}: {
  initial: { id?: string; name: string; slug: string; description: string; requires_movie: boolean; min_words: string; sort_order: string };
  justSaved?: boolean;
}) {
  const [state, action] = useActionState(saveCategory, justSaved ? saved("Category saved.") : idle);
  const v = { ...initial, ...state.values };
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <StatusBanner state={state} labels={CATEGORY_LABELS} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label={CATEGORY_LABELS.name} name="name" required maxLength={60} defaultValue={v.name} error={e.name} />
        <TextField label={CATEGORY_LABELS.slug} name="slug" defaultValue={v.slug} error={e.slug} hint="Leave empty to make one from the name." />
        <div className="sm:col-span-2">
          <TextAreaField label={CATEGORY_LABELS.description} name="description" rows={2} maxLength={300} defaultValue={v.description} error={e.description} />
        </div>
        <TextField label={CATEGORY_LABELS.min_words} name="min_words" inputMode="numeric" required defaultValue={v.min_words} error={e.min_words} hint="Body words needed to publish." />
        <TextField label={CATEGORY_LABELS.sort_order} name="sort_order" inputMode="numeric" required defaultValue={v.sort_order} error={e.sort_order} hint="Lower numbers show first." />
        <div className="sm:col-span-2">
          <CheckboxField label={CATEGORY_LABELS.requires_movie} name="requires_movie" defaultChecked={initial.requires_movie} error={e.requires_movie} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t pt-5">
        <SubmitButton testId="save-category" pendingText="Saving…">
          {initial.id ? "Update" : "Save category"}
        </SubmitButton>
      </div>
    </form>
  );
}

const PLATFORM_LABELS = { name: "Name", slug: "Slug", website_domain: "Website domain", logo_media_id: "Logo", sort_order: "Sort order", is_active: "Active" };

export function PlatformForm({
  initial,
  justSaved,
}: {
  initial: { id?: string; name: string; slug: string; website_domain: string; logo: PickerItem | null; sort_order: string; is_active: boolean };
  justSaved?: boolean;
}) {
  const [state, action] = useActionState(savePlatform, justSaved ? saved("Platform saved.") : idle);
  const v = { ...initial, ...state.values };
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <StatusBanner state={state} labels={PLATFORM_LABELS} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label={PLATFORM_LABELS.name} name="name" required maxLength={60} defaultValue={v.name} error={e.name} />
        <TextField label={PLATFORM_LABELS.slug} name="slug" defaultValue={v.slug} error={e.slug} hint="Leave empty to make one from the name." />
        <TextField label={PLATFORM_LABELS.website_domain} name="website_domain" defaultValue={v.website_domain} error={e.website_domain} hint="For example netflix.com. Title links must be on this domain." />
        <TextField label={PLATFORM_LABELS.sort_order} name="sort_order" inputMode="numeric" required defaultValue={v.sort_order} error={e.sort_order} />
        <div className="sm:col-span-2">
          <MediaPicker label={PLATFORM_LABELS.logo_media_id} name="logo_media_id" initial={initial.logo} error={e.logo_media_id} hint="Optional. Licensed or press-kit images only." />
        </div>
        <div className="sm:col-span-2">
          <CheckboxField label={PLATFORM_LABELS.is_active} name="is_active" defaultChecked={initial.is_active} error={e.is_active} hint="Inactive platforms can't be chosen for new where-to-watch rows." />
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t pt-5">
        <SubmitButton testId="save-platform" pendingText="Saving…">
          {initial.id ? "Update" : "Save platform"}
        </SubmitButton>
      </div>
    </form>
  );
}
