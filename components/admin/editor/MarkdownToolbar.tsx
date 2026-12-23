"use client";

import type { RefObject } from "react";
import { Bold, Clapperboard, Heading2, Heading3, Italic, Link, List, ListOrdered, Quote, Table, UserRound, type LucideIcon } from "lucide-react";

/**
 * Helper buttons above the Markdown textarea. They only insert Markdown into
 * the same plain <textarea> (rule A7 stays true: no rich editor). Each button
 * has a visible tooltip and an aria-label (rule A2).
 */
export function MarkdownToolbar({ textarea, label }: { textarea: RefObject<HTMLTextAreaElement | null>; label: string }) {
  /** Replaces the selection with `insert`, keeping the browser's undo history when it can. */
  function replace(start: number, end: number, insert: string, selStart: number, selEnd: number) {
    const el = textarea.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(start, end);
    // execCommand keeps Ctrl+Z working and fires a normal input event.
    const ok = typeof document.execCommand === "function" && document.execCommand("insertText", false, insert);
    if (!ok) {
      el.setRangeText(insert, start, end, "end");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    el.setSelectionRange(selStart, selEnd);
  }

  /** **bold**, *italic*: wraps the selection, or inserts a placeholder and selects it. */
  function wrap(before: string, after: string, placeholder: string) {
    const el = textarea.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e, value } = el;
    const selected = value.slice(s, e);
    if (selected && value.slice(s - before.length, s) === before && value.slice(e, e + after.length) === after) {
      // Already wrapped: unwrap.
      replace(s - before.length, e + after.length, selected, s - before.length, e - before.length);
      return;
    }
    const inner = selected || placeholder;
    replace(s, e, `${before}${inner}${after}`, s + before.length, s + before.length + inner.length);
  }

  /** ## headings, lists, quotes: adds (or removes) a prefix on every selected line. */
  function prefixLines(make: (i: number) => string, match: RegExp) {
    const el = textarea.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e, value } = el;
    const lineStart = value.lastIndexOf("\n", s - 1) + 1;
    const nextBreak = value.indexOf("\n", e > s && value[e - 1] === "\n" ? e - 1 : e);
    const lineEnd = nextBreak === -1 ? value.length : nextBreak;
    const lines = value.slice(lineStart, lineEnd).split("\n");
    const all = lines.every((l) => match.test(l));
    const out = lines.map((l, i) => (all ? l.replace(match, "") : `${make(i)}${l.replace(/^(#{1,6}\s|[-*]\s|\d+\.\s|>\s?)/, "")}`)).join("\n");
    replace(lineStart, lineEnd, out, lineStart, lineStart + out.length);
  }

  function link() {
    const el = textarea.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e, value } = el;
    const selected = value.slice(s, e);
    if (/^https?:\/\/\S+$/.test(selected)) {
      replace(s, e, `[link text](${selected})`, s + 1, s + 10);
    } else {
      const text = selected || "link text";
      const out = `[${text}](https://)`;
      replace(s, e, out, s + text.length + 3, s + out.length - 1);
    }
  }

  function internal(type: "movie" | "person") {
    const el = textarea.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e, value } = el;
    const selected = value.slice(s, e).trim().toLowerCase();
    const slug = /^[a-z0-9-]+$/.test(selected) ? selected : "slug";
    const out = `[[${type}:${slug}]]`;
    replace(s, e, out, s + type.length + 3, s + type.length + 3 + slug.length);
  }

  function table() {
    const el = textarea.current;
    if (!el) return;
    const { selectionStart: s, value } = el;
    const lead = s > 0 && value[s - 1] !== "\n" ? "\n\n" : "";
    const out = `${lead}| Day | India net (₹ crore) |\n| --- | --- |\n| 1 | 0.00 |\n`;
    replace(s, el.selectionEnd, out, s + lead.length + 2, s + lead.length + 5);
  }

  const tools: { label: string; text: string; Icon: LucideIcon; run: () => void; sep?: boolean }[] = [
    { label: "Heading", text: "H2", Icon: Heading2, run: () => prefixLines(() => "## ", /^##\s/) },
    { label: "Subheading", text: "H3", Icon: Heading3, run: () => prefixLines(() => "### ", /^###\s/) },
    { label: "Bold", text: "Bold", Icon: Bold, run: () => wrap("**", "**", "bold text"), sep: true },
    { label: "Italic", text: "Italic", Icon: Italic, run: () => wrap("*", "*", "italic text") },
    { label: "Link", text: "Link", Icon: Link, run: link },
    { label: "Bulleted list", text: "List", Icon: List, run: () => prefixLines(() => "- ", /^-\s/), sep: true },
    { label: "Numbered list", text: "1. List", Icon: ListOrdered, run: () => prefixLines((i) => `${i + 1}. `, /^\d+\.\s/) },
    { label: "Quote", text: "Quote", Icon: Quote, run: () => prefixLines(() => "> ", /^>\s?/) },
    { label: "Table", text: "Table", Icon: Table, run: table },
    { label: "Movie link", text: "Movie", Icon: Clapperboard, run: () => internal("movie"), sep: true },
    { label: "Person link", text: "Person", Icon: UserRound, run: () => internal("person") },
  ];

  return (
    <div role="toolbar" aria-label={`${label} formatting`} className="flex flex-wrap items-center gap-1 rounded-t-lg border border-b-0 bg-muted/40 px-1.5 py-1">
      {tools.map((t) => (
        <span key={t.label} className="contents">
          {t.sep && <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />}
          <button
            type="button"
            aria-label={t.label}
            title={t.label}
            // Keep the textarea's selection when the button is clicked.
            onMouseDown={(e) => e.preventDefault()}
            onClick={t.run}
            className="inline-flex h-7 items-center gap-1 rounded px-1.5 text-xs text-muted-foreground hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <t.Icon className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t.text}</span>
          </button>
        </span>
      ))}
    </div>
  );
}
