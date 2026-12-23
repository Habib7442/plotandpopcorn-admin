"use client";

import { idle } from "@/lib/form";
import { TextAreaField, TextField } from "@/components/admin/Field";
import { Section } from "@/components/admin/editor/EditorBits";
import { useEditorForm } from "@/components/admin/editor/useEditorForm";
import { ChecklistDialog } from "@/components/admin/editor/ChecklistDialog";
import { EditorActions, EditorBanner } from "@/components/admin/editor/EditorActions";
import { MediaPicker } from "@/components/admin/editor/MediaPicker";
import { SEO_LABELS, SeoFields, type SeoValues } from "@/components/admin/editor/SeoFields";
import { OfficialLinkFields } from "@/components/admin/editor/OfficialLinkFields";
import { labelsWithRows } from "@/lib/admin/picker-items";
import { linkLabels, PERSON_LINKS } from "@/lib/admin/links";
import type { PickerItem } from "../pickers";
import { savePerson } from "./actions";

export type PersonValues = {
  id?: string;
  status: string;
  name: string;
  slug: string;
  also_known_as: string;
  short_bio_md: string;
  image: PickerItem | null;
  links: Record<string, string>;
  seo: SeoValues;
};

const LABELS = {
  name: "Name",
  slug: "Slug",
  also_known_as: "Also known as",
  short_bio_md: "Short bio",
  image_media_id: "Photo",
  ...linkLabels(PERSON_LINKS),
  ...SEO_LABELS,
};

export function PersonForm({ initial, saved }: { initial: PersonValues; saved?: boolean }) {
  const { state, onSubmit, onKeyDown, pending } = useEditorForm(savePerson, saved ? { status: "success", message: "Draft saved." } : idle);
  const e = state.fieldErrors ?? {};
  const live = initial.status === "published";

  return (
    <form onSubmit={onSubmit} onKeyDown={onKeyDown} className="space-y-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <EditorBanner state={state} labels={labelsWithRows(LABELS)} />

      <Section id="basics" title="Basics">
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField label={LABELS.name} name="name" required maxLength={120} defaultValue={initial.name} error={e.name} />
          <TextField
            label={LABELS.slug}
            name="slug"
            defaultValue={initial.slug}
            error={e.slug}
            hint={live ? "This page is live. Changing the slug creates a 301 redirect from the old URL." : "Leave empty to make one from the name."}
          />
          <div className="sm:col-span-2">
            <TextField label={LABELS.also_known_as} name="also_known_as" defaultValue={initial.also_known_as} error={e.also_known_as} hint="Separate names with commas, for example SRK, King Khan." />
          </div>
          <div className="sm:col-span-2">
            <TextAreaField
              label={LABELS.short_bio_md}
              name="short_bio_md"
              rows={4}
              maxLength={600}
              defaultValue={initial.short_bio_md}
              error={e.short_bio_md}
              hint="Own words, Markdown. Work only: no relationships, family or addresses."
            />
          </div>
        </div>
      </Section>

      <Section id="photo" title="Photo">
        <MediaPicker
          label={LABELS.image_media_id}
          name="image_media_id"
          initial={initial.image}
          error={e.image_media_id}
          hint="Licensed or press-kit images only. Never an AI image of a real person."
        />
      </Section>

      <Section id="links" title="Official links" description="https only. Verified accounts only.">
        <OfficialLinkFields keys={PERSON_LINKS} values={initial.links} errors={e} />
      </Section>

      <Section id="seo" title="SEO" description="The public page can also add Person markup.">
        <SeoFields values={initial.seo} errors={e} schemaOptions={["WebPage"]} />
      </Section>

      <EditorActions status={initial.status} isNew={!initial.id} pending={pending} />
      <ChecklistDialog state={state} pending={pending} />
    </form>
  );
}
