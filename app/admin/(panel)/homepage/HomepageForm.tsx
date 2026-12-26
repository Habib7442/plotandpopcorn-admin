"use client";

import { useActionState, useState } from "react";
import { CheckboxField, SelectField, TextField } from "@/components/admin/Field";
import { Picker } from "@/components/admin/editor/Picker";
import { Section } from "@/components/admin/editor/EditorBits";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { idle } from "@/lib/form";
import { searchMovies, searchPublishedPosts, type PickerItem } from "../pickers";
import { saveHomepage } from "./actions";

export type SlotPick = { item: PickerItem | null; title: string };
export type HomepageValues = {
  top: SlotPick;
  secondary: SlotPick[];
  mood: string;
  releasingManual: boolean;
  releasing: (PickerItem | null)[];
  igPinned: SlotPick[];
};

function PostSlot({ name, label, initial, error, withTitle = true }: { name: string; label: string; initial: SlotPick; error?: string; withTitle?: boolean }) {
  const [item, setItem] = useState<PickerItem | null>(initial.item);
  return (
    <div className="grid gap-3 sm:grid-cols-[3fr_2fr]">
      <Picker label={label} name={name} search={searchPublishedPosts} value={item} onSelect={setItem} error={error} hint="Published posts only." />
      {withTitle && <TextField label="Override title (optional)" name={`${name}_title`} maxLength={80} defaultValue={initial.title} hint="Shown instead of the post title." />}
    </div>
  );
}

function MovieSlot({ name, label, initial, error }: { name: string; label: string; initial: PickerItem | null; error?: string }) {
  const [item, setItem] = useState<PickerItem | null>(initial);
  return <Picker label={label} name={name} search={searchMovies} value={item} onSelect={setItem} error={error} />;
}

/** PRD 8.14: named slots, each a picker with an optional override title. */
export function HomepageForm({ initial, moods }: { initial: HomepageValues; moods: { value: string; label: string }[] }) {
  const [state, action] = useActionState(saveHomepage, idle);
  const [manual, setManual] = useState(initial.releasingManual);
  const e = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-6" noValidate>
      <StatusBanner state={state} labels={(n) => n.replace(/_/g, " ")} />

      <Section id="top" title="Top story" description="Empty: the latest featured post, else the latest post.">
        <PostSlot name="top_story" label="Top story" initial={initial.top} error={e.top_story} />
      </Section>

      <Section id="secondary" title="Secondary stories" description="Up to 4. Empty slots fill with the next latest posts.">
        <div className="space-y-5">
          {initial.secondary.map((s, i) => (
            <PostSlot key={i} name={`secondary_${i}`} label={`Story ${i + 1}`} initial={s} error={e[`secondary_${i}`]} />
          ))}
        </div>
      </Section>

      <Section id="mood" title="Mood pick of the day" description="Default: rotate through published moods by weekday.">
        <SelectField label="Mood" name="mood_of_day" defaultValue={initial.mood} error={e.mood_of_day} options={[{ value: "", label: "Rotate by weekday" }, ...moods]} />
      </Section>

      <Section id="releasing" title="Releasing this week" description="Default: films dated this Friday-to-Thursday week from the release calendar.">
        <div onChange={(ev) => { const t = ev.target as HTMLInputElement; if (t.name === "releasing_manual") setManual(t.checked); }}>
          <CheckboxField label="Use a manual list instead" name="releasing_manual" defaultChecked={initial.releasingManual} />
        </div>
        {manual && (
          <div className="grid gap-4 sm:grid-cols-2">
            {initial.releasing.map((m, i) => (
              <MovieSlot key={i} name={`releasing_${i}`} label={`Movie ${i + 1}`} initial={m} error={e[`releasing_${i}`]} />
            ))}
          </div>
        )}
      </Section>

      <Section id="ott" title="OTT this week">
        <p className="text-sm text-muted-foreground">Automatic: from the current weekly OTT edition and this week&apos;s live releases.</p>
      </Section>

      <Section id="ig" title="Instagram link page (/ig)" description="Automatic: today's published posts and the current mood picks. Pin up to 3 posts at the top.">
        <div className="space-y-5">
          {initial.igPinned.map((s, i) => (
            <PostSlot key={i} name={`ig_pinned_${i}`} label={`Pinned ${i + 1}`} initial={s} error={e[`ig_pinned_${i}`]} />
          ))}
        </div>
      </Section>

      <div className="sticky bottom-0 z-10 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <SubmitButton testId="save-homepage" pendingText="Saving…">Save homepage</SubmitButton>
      </div>
    </form>
  );
}
