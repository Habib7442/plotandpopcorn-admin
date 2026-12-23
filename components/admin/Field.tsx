"use client";

import { useState } from "react";

const inputClass =
  "block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 " +
  "focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/20 " +
  "aria-[invalid=true]:border-red-500";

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

function Help({ id, hint, error, count, max }: { id: string; hint?: string; error?: string; count: number; max?: number }) {
  return (
    <>
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-zinc-600">
          {hint}
        </p>
      )}
      {max !== undefined && (
        <p className="mt-1 text-xs text-zinc-600" aria-live="polite">
          {count} / {max}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </>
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
      <label htmlFor={name} className="mb-1 block text-sm font-medium text-zinc-900">
        {label}
        {required && <span className="text-red-700"> *</span>}
      </label>
      <input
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
        className={inputClass}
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
      <label htmlFor={name} className="mb-1 block text-sm font-medium text-zinc-900">
        {label}
        {required && <span className="text-red-700"> *</span>}
      </label>
      <select
        id={name}
        name={name}
        required={required}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(name, hint, error)}
        className={inputClass}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <Help id={name} hint={hint} error={error} count={0} />
    </div>
  );
}
