"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MediaThumb } from "@/components/admin/MediaThumb";
import type { PickerItem } from "@/app/admin/(panel)/pickers";

/**
 * Movie / person / media / source picker (rule A4): a text search box, a
 * visible results list with a **Select** button on each result. Typing an
 * exact slug and pressing Enter (or Search) selects that item directly.
 *
 * Single mode keeps the choice in a hidden input called `name`. Without
 * `name`, it only calls onSelect (for lists that add a row per choice).
 */
export function Picker({
  label,
  name,
  search,
  value,
  onSelect,
  error,
  hint,
  placeholder,
  required,
  emptyText = "Nothing found. Try another word.",
  showSearchWhenSelected = false,
  autoSearch = true,
}: {
  label: string;
  name?: string;
  search: (q: string) => Promise<PickerItem[]>;
  value?: PickerItem | null;
  onSelect: (item: PickerItem | null) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  required?: boolean;
  emptyText?: string;
  /** Keep the search box open after a choice (multi lists). */
  showSearchWhenSelected?: boolean;
  /** Search while typing (media lists recent images on open). */
  autoSearch?: boolean;
}) {
  const inputId = useId();
  const resultsId = useId();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PickerItem[] | null>(null);
  const [searching, startSearch] = useTransition();
  const [editing, setEditing] = useState(!value);
  const [failed, setFailed] = useState(false);
  // Each search gets a number; typing, choosing, removing or cancelling bumps
  // it, so an older (or abandoned) search can't show results or pick an item.
  const generation = useRef(0);
  const invalidate = () => {
    generation.current += 1;
  };

  function run(query: string, pickExact: boolean) {
    const gen = ++generation.current;
    setFailed(false);
    startSearch(async () => {
      let items: PickerItem[];
      try {
        items = await search(query);
      } catch {
        // A failed lookup must not reach the error boundary and replace the editor.
        if (gen === generation.current) setFailed(true);
        return;
      }
      if (gen !== generation.current) return;
      const exact = pickExact ? items.find((i) => i.slug && i.slug === query.trim().toLowerCase()) : undefined;
      if (exact) {
        choose(exact);
        return;
      }
      setResults(items);
    });
  }

  useEffect(() => {
    if (!autoSearch || !editing) return;
    const query = q.trim();
    if (!query) return;
    const t = setTimeout(() => run(query, false), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, editing, autoSearch]);

  function choose(item: PickerItem) {
    invalidate();
    onSelect(item);
    setResults(null);
    setQ("");
    if (!showSearchWhenSelected) setEditing(false);
  }

  const selected = value ?? null;
  const showSearch = editing || !selected || showSearchWhenSelected;

  return (
    <div className="space-y-2">
      {name && <input type="hidden" name={name} value={selected?.id ?? ""} />}

      {selected && !showSearchWhenSelected && (
        <div>
          <p className="mb-1.5 text-sm font-medium">
            {label}
            {required && (
              <span className="text-destructive" aria-hidden="true">
                *
              </span>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
            {selected.image && (
              <MediaThumb src={selected.image.src} alt={selected.image.alt} width={64} height={Math.round((64 * selected.image.height) / selected.image.width)} sizes="64px" className="h-12 w-auto rounded" />
            )}
            <span className="min-w-0 flex-1 text-sm">
              <span className="font-medium" data-testid="picker-selected">
                {selected.label}
              </span>
              {selected.slug && <span className="ml-1.5 font-mono text-xs text-muted-foreground">{selected.slug}</span>}
              {selected.detail && <span className="ml-1.5 text-xs text-muted-foreground">({selected.detail})</span>}
            </span>
            {!editing && (
              <Button type="button" variant="outline" className="h-8 px-3" onClick={() => setEditing(true)}>
                Change<span className="sr-only"> {label}</span>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              className="h-8 px-3"
              onClick={() => {
                invalidate();
                onSelect(null);
                setEditing(true);
              }}
            >
              Remove<span className="sr-only"> {label}</span>
            </Button>
          </div>
        </div>
      )}

      {showSearch && (
        <div>
          <Label htmlFor={inputId} className="mb-1.5">
            {selected && !showSearchWhenSelected ? `Search for another: ${label}` : label}
            {required && !selected && (
              <span className="text-destructive" aria-hidden="true">
                *
              </span>
            )}
          </Label>
          <div className="flex gap-2">
            <Input
              id={inputId}
              type="search"
              value={q}
              autoComplete="off"
              placeholder={placeholder ?? "Type a name or an exact slug"}
              aria-invalid={error ? true : undefined}
              aria-controls={resultsId}
              aria-describedby={hint ? `${inputId}-hint` : undefined}
              onChange={(e) => {
                invalidate();
                setFailed(false);
                setQ(e.target.value);
                if (!e.target.value.trim()) setResults(null);
              }}
              onKeyDown={(e) => {
                // Enter searches here; it must not submit the whole editor.
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (q.trim() || !autoSearch) run(q.trim(), true);
                }
              }}
              className="h-9 bg-background"
            />
            <Button type="button" variant="outline" className="h-9 px-4" onClick={() => run(q.trim(), true)}>
              Search
            </Button>
            {selected && editing && !showSearchWhenSelected && (
              <Button type="button" variant="ghost" className="h-9 px-3" onClick={() => {
                  invalidate();
                  setResults(null);
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            )}
          </div>
          {hint && (
            <p id={`${inputId}-hint`} className="mt-1.5 text-xs text-muted-foreground">
              {hint}
            </p>
          )}
          {error && <p className="mt-1.5 text-sm text-destructive">{error}</p>}

          <div id={resultsId} aria-live="polite" className="mt-2">
            {searching && <p className="text-xs text-muted-foreground">Searching…</p>}
            {!searching && failed && <p className="text-sm text-destructive">The search didn&apos;t work. Check your connection and press Search again.</p>}
            {!searching && results && results.length === 0 && <p className="text-sm text-muted-foreground">{emptyText}</p>}
            {results && results.length > 0 && (
              <ul aria-label={`Results for ${label}`} className="divide-y rounded-lg border">
                {results.map((item) => (
                  <li key={item.id} className="flex items-center gap-3 px-3 py-2">
                    {item.image && (
                      <MediaThumb src={item.image.src} alt="" width={64} height={Math.round((64 * item.image.height) / item.image.width)} sizes="64px" className="h-12 w-auto shrink-0 rounded" />
                    )}
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="font-medium">{item.label}</span>
                      {item.slug && <span className="ml-1.5 font-mono text-xs text-muted-foreground">{item.slug}</span>}
                      {item.detail && <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>}
                    </span>
                    <Button type="button" variant="outline" className="h-8 shrink-0 px-3" onClick={() => choose(item)}>
                      Select<span className="sr-only"> {item.label}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
