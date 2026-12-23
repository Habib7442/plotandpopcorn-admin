"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Picker } from "@/components/admin/editor/Picker";
import { CREDIT_ROLES } from "@/lib/movies";
import { createPersonQuick, searchPeople, type PickerItem } from "../pickers";

export type CreditValue = { id?: string; person: PickerItem | null; role: string; character_name: string; billing_order: string };
type Row = CreditValue & { key: number };

let nextKey = 1;

/** PRD 8.5 section 4: cast and crew rows with Add person, Remove and Create new person. */
export function CreditRows({ initial, errors }: { initial: CreditValue[]; errors: Record<string, string> }) {
  const [rows, setRows] = useState<Row[]>(() => initial.map((r) => ({ ...r, key: nextKey++ })));
  const [creating, setCreating] = useState(false);

  const update = (key: number, patch: Partial<CreditValue>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = (person: PickerItem | null = null) =>
    setRows((rs) => [...rs, { key: nextKey++, person, role: "actor", character_name: "", billing_order: String((rs.length + 1) * 10) }]);

  return (
    <div className="space-y-4">
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No cast or crew yet.</p>}
      {rows.map((row, i) => {
        const n = (f: string) => `credits[${i}].${f}`;
        const id = (f: string) => `credit-${row.key}-${f}`;
        const err = (f: string) => errors[n(f)];
        return (
          <fieldset key={row.key} className="space-y-4 rounded-lg border p-4">
            <legend className="px-1 text-sm font-semibold">Credit {i + 1}</legend>
            {row.id && <input type="hidden" name={n("id")} value={row.id} />}
            <Picker
              label="Person"
              name={n("person_id")}
              search={searchPeople}
              value={row.person}
              onSelect={(person) => update(row.key, { person })}
              error={err("person_id")}
              required
            />
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor={id("role")} className="mb-1.5">
                  Role<span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <NativeSelect
                  id={id("role")}
                  name={n("role")}
                  value={row.role}
                  onChange={(e) => update(row.key, { role: e.target.value })}
                  className="w-full [&>select]:h-9 [&>select]:bg-background"
                >
                  {CREDIT_ROLES.map((r) => (
                    <NativeSelectOption key={r.value} value={r.value}>
                      {r.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                {err("role") && <p className="mt-1.5 text-sm text-destructive">{err("role")}</p>}
              </div>
              {row.role === "actor" && (
                <div>
                  <Label htmlFor={id("character_name")} className="mb-1.5">
                    Character name
                  </Label>
                  <Input
                    id={id("character_name")}
                    name={n("character_name")}
                    value={row.character_name}
                    maxLength={120}
                    onChange={(e) => update(row.key, { character_name: e.target.value })}
                    className="h-9 bg-background"
                  />
                  {err("character_name") && <p className="mt-1.5 text-sm text-destructive">{err("character_name")}</p>}
                </div>
              )}
              <div>
                <Label htmlFor={id("billing_order")} className="mb-1.5">
                  Billing order
                </Label>
                <Input
                  id={id("billing_order")}
                  name={n("billing_order")}
                  inputMode="numeric"
                  value={row.billing_order}
                  onChange={(e) => update(row.key, { billing_order: e.target.value })}
                  className="h-9 bg-background"
                />
                <p className="mt-1.5 text-xs text-muted-foreground">Lower numbers show first.</p>
                {err("billing_order") && <p className="text-sm text-destructive">{err("billing_order")}</p>}
              </div>
            </div>
            <Button type="button" variant="ghost" className="h-8 px-3 text-destructive hover:text-destructive" onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}>
              Remove<span className="sr-only"> credit {i + 1}</span>
            </Button>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="h-9 px-4" onClick={() => add()} data-testid="add-person">
          Add person
        </Button>
        {!creating && (
          <Button type="button" variant="outline" className="h-9 px-4" onClick={() => setCreating(true)}>
            Create new person
          </Button>
        )}
      </div>
      {creating && <QuickPerson onCreated={(p) => { add(p); setCreating(false); }} onCancel={() => setCreating(false)} />}
    </div>
  );
}

/** Small inline form (no nested <form>): name and slug → a draft person. */
function QuickPerson({ onCreated, onCancel }: { onCreated: (p: PickerItem) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function create() {
    setError(null);
    start(async () => {
      const res = await createPersonQuick(name, slug);
      if (res.ok) onCreated(res.item);
      else setError(res.message);
    });
  }

  return (
    <div role="group" aria-labelledby="quick-person-title" className="space-y-4 rounded-lg border border-dashed p-4">
      <h3 id="quick-person-title" className="text-sm font-semibold">
        Create new person
      </h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="quick-person-name" className="mb-1.5">
            Name<span className="text-destructive" aria-hidden="true">*</span>
          </Label>
          <Input
            id="quick-person-name"
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                create();
              }
            }}
            className="h-9 bg-background"
          />
        </div>
        <div>
          <Label htmlFor="quick-person-slug" className="mb-1.5">
            Slug
          </Label>
          <Input
            id="quick-person-slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                create();
              }
            }}
            className="h-9 bg-background"
          />
          <p className="mt-1.5 text-xs text-muted-foreground">Leave empty to make one from the name.</p>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-9 px-4" disabled={pending} onClick={create}>
          {pending ? "Creating…" : "Create person"}
        </Button>
        <Button type="button" variant="ghost" className="h-9 px-4" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">The person is saved as a draft and added as a new credit below. Fill in their bio later in People.</p>
    </div>
  );
}
