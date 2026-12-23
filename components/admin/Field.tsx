"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  inputMode,
}: BaseProps & {
  type?: "text" | "email" | "password" | "url" | "search" | "number";
  autoComplete?: string;
  placeholder?: string;
  inputMode?: "text" | "numeric" | "decimal" | "url" | "email";
}) {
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
        inputMode={inputMode}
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
  onValueChange,
}: BaseProps & { options: { value: string; label: string }[]; onValueChange?: (value: string) => void }) {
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
        onChange={onValueChange ? (e) => onValueChange(e.target.value) : undefined}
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

/** Plain <textarea> (rule A7), with an optional counter (rule A14). */
export function TextAreaField({
  label,
  name,
  error,
  hint,
  required,
  maxLength,
  defaultValue = "",
  rows = 3,
  placeholder,
}: BaseProps & { rows?: number; placeholder?: string }) {
  const [count, setCount] = useState(defaultValue.length);
  return (
    <div>
      <FieldLabel name={name} label={label} required={required} />
      <Textarea
        id={name}
        name={name}
        rows={rows}
        required={required}
        defaultValue={defaultValue}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, hint, error)}
        onChange={maxLength !== undefined ? (e) => setCount(e.target.value.length) : undefined}
        className="field-sizing-fixed bg-background"
      />
      <Help id={name} hint={hint} error={error} count={count} max={maxLength} />
    </div>
  );
}

/** Native checkbox with its label beside it. Sends "on" when ticked. */
export function CheckboxField({
  label,
  name,
  error,
  hint,
  defaultChecked = false,
}: Omit<BaseProps, "defaultValue" | "maxLength" | "required"> & { defaultChecked?: boolean }) {
  return (
    <div>
      <div className="flex items-start gap-2.5">
        <input
          id={name}
          name={name}
          type="checkbox"
          defaultChecked={defaultChecked}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(name, hint, error)}
          className="mt-0.5 size-4 shrink-0 rounded border-input accent-primary"
        />
        <Label htmlFor={name} className="leading-5 font-normal">
          {label}
        </Label>
      </div>
      {(hint || error) && (
        <div className="pl-6.5">
          <Help id={name} hint={hint} error={error} count={0} />
        </div>
      )}
    </div>
  );
}
