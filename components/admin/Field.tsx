"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

type BaseProps = {
  /** Visible label text (rule A1). */
  label: string;
  /** Must equal the database column (rule A1). Also used as the id. */
  name: string;
  error?: string;
  hint?: string;
  required?: boolean;
  /** Shows "54 / 60" under the field (rule A14). */
  maxLength?: number;
  defaultValue?: string;
};

function FieldLabel({ name, label, required }: { name: string; label: string; required?: boolean }) {
  return (
    <Label htmlFor={name} className="mb-1.5">
      {label}
      {required && (
        <span className="text-destructive" aria-hidden="true">
          *
        </span>
      )}
    </Label>
  );
}

function Help({ id, hint, error, count, max }: { id: string; hint?: string; error?: string; count: number; max?: number }) {
  if (!hint && !error && max === undefined) return null;
  return (
    <div className="mt-1.5 space-y-1">
      {(hint || max !== undefined) && (
        <div className="flex items-start justify-between gap-3 text-xs text-muted-foreground">
          {hint ? <p id={`${id}-hint`}>{hint}</p> : <span />}
          {max !== undefined && (
            <p className={`shrink-0 tabular-nums ${count > max ? "text-destructive" : ""}`} aria-live="polite">
              {count} / {max}
            </p>
          )}
        </div>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function describedBy(id: string, hint?: string, error?: string) {
  return [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
}

export function TextField({
  label,
  name,
  error,
  hint,
  required,
  maxLength,
  defaultValue = "",
  type = "text",
  autoComplete,
  placeholder,
}: BaseProps & { type?: "text" | "email" | "password" | "url" | "search" | "number"; autoComplete?: string; placeholder?: string }) {
  const [count, setCount] = useState(defaultValue.length);
  return (
    <div>
      <FieldLabel name={name} label={label} required={required} />
      <Input
        id={name}
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, hint, error)}
        onChange={maxLength !== undefined ? (e) => setCount(e.target.value.length) : undefined}
        className="h-9 bg-background"
      />
      <Help id={name} hint={hint} error={error} count={count} max={maxLength} />
    </div>
  );
}

/** Native <select> only (rule A4). */
export function SelectField({
  label,
  name,
  error,
  hint,
  required,
  defaultValue,
  options,
}: BaseProps & { options: { value: string; label: string }[] }) {
  return (
    <div>
      <FieldLabel name={name} label={label} required={required} />
      <NativeSelect
        id={name}
        name={name}
        required={required}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, hint, error)}
        className="w-full [&>select]:h-9 [&>select]:bg-background"
      >
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Help id={name} hint={hint} error={error} count={0} />
    </div>
  );
}
