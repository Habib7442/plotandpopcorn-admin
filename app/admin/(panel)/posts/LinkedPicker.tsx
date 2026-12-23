"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Picker } from "@/components/admin/editor/Picker";
import type { PickerItem } from "../pickers";

/**
 * Multi picker for linked movies / people (PRD 8.3 section 3). Each choice is
 * a hidden `${prefix}[i].${field}` input; for movies the first is primary.
 */
export function LinkedPicker({
  label,
  prefix,
  field,
  search,
  initial,
  error,
  primaryLabel,
  hint,
}: {
  label: string;
  prefix: string;
  field: string;
  search: (q: string) => Promise<PickerItem[]>;
  initial: PickerItem[];
  error?: string;
  /** Movies: "Primary movie" on the first item, with Make primary buttons. */
  primaryLabel?: string;
  hint?: string;
}) {
  const [items, setItems] = useState<PickerItem[]>(initial);

  function move(i: number, to: number) {
    setItems((list) => {
      const copy = [...list];
      const [it] = copy.splice(i, 1);
      copy.splice(to, 0, it);
      return copy;
    });
  }

  return (
    <div className="space-y-3">
      {items.length > 0 && (
        <ul aria-label={label} className="divide-y rounded-lg border">
          {items.map((item, i) => (
            <li key={item.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <input type="hidden" name={`${prefix}[${i}].${field}`} value={item.id} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-medium">{item.label}</span>
                {item.slug && <span className="ml-1.5 font-mono text-xs text-muted-foreground">{item.slug}</span>}
                {item.detail && <span className="ml-1.5 text-xs text-muted-foreground">({item.detail})</span>}
                {primaryLabel && i === 0 && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{primaryLabel}</span>}
              </span>
              {primaryLabel && i > 0 && (
                <Button type="button" variant="outline" className="h-8 px-3" onClick={() => move(i, 0)}>
                  Make primary<span className="sr-only"> {item.label}</span>
                </Button>
              )}
              <Button type="button" variant="ghost" className="h-8 px-3 text-destructive hover:text-destructive" onClick={() => setItems((l) => l.filter((x) => x.id !== item.id))}>
                Remove<span className="sr-only"> {item.label}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Picker
        label={`Add to ${label.toLowerCase()}`}
        search={search}
        value={null}
        showSearchWhenSelected
        error={error}
        hint={hint}
        onSelect={(item) => {
          if (item && !items.some((x) => x.id === item.id)) setItems((l) => [...l, item]);
        }}
      />
    </div>
  );
}
