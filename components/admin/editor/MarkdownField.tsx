"use client";

import { useId, useRef, useState, useTransition } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { hasRawHtml, hostAllowed, wordCount } from "@/lib/admin/checks";
import { resolveRefs } from "@/app/admin/(panel)/pickers";
import { MarkdownToolbar } from "./MarkdownToolbar";

const REF_RE = /\[\[(movie|person|post):([a-z0-9-]+)\]\]/g;

/**
 * Markdown body (rule A7): a plain <textarea> with **Write** / **Preview**
 * buttons. The preview shows embeds (an allowed URL alone on a line),
 * [[movie:slug]] links with their titles, and warns about raw HTML.
 */
export function MarkdownField({
  label,
  name,
  defaultValue,
  error,
  hint,
  required,
  rows = 18,
  allowlist,
  minWords,
  onEdit,
}: {
  label: string;
  name: string;
  defaultValue: string;
  error?: string;
  hint?: string;
  required?: boolean;
  rows?: number;
  allowlist: string[];
  minWords?: number;
  onEdit?: () => void;
}) {
  const id = name;
  const panelId = useId();
  const [text, setText] = useState(defaultValue);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [refs, setRefs] = useState<Record<string, { title: string; path: string; status: string } | null>>({});
  const [loading, start] = useTransition();
  const words = wordCount(text);

  function showPreview() {
    setMode("preview");
    const found = [...new Set([...text.matchAll(REF_RE)].map((m) => `${m[1]}:${m[2]}`))];
    if (found.length) start(async () => setRefs(await resolveRefs(found)));
  }

  const warnings: string[] = [];
  if (hasRawHtml(text)) warnings.push("The body contains HTML tags. They are removed on the public page; use Markdown instead.");
  if (/^#\s/m.test(text) || /^#{4,}\s/m.test(text)) warnings.push("Use ## and ### headings only (the title is the # heading).");
  const missing = Object.entries(refs).filter(([, v]) => v === null).map(([k]) => k);
  if (missing.length) warnings.push(`These internal links don't exist: ${missing.join(", ")}`);

  // [[type:slug]] → a normal link (or a visible warning) before rendering.
  const source = text.replace(REF_RE, (all, type: string, slug: string) => {
    const hit = refs[`${type}:${slug}`];
    if (hit) return `[${hit.title.replace(/[[\]]/g, "")}](${hit.path})`;
    return hit === null ? `**⚠ ${type}:${slug} not found**` : `[${type}:${slug}](#)`;
  });

  const components: Components = {
    p({ node, children }) {
      const only = node?.children.length === 1 ? node.children[0] : null;
      if (only && only.type === "element" && only.tagName === "a") {
        const href = String(only.properties?.href ?? "");
        const textChild = only.children[0];
        const label = textChild && textChild.type === "text" ? textChild.value : "";
        if (/^https?:\/\//.test(href) && label === href) {
          const ok = hostAllowed(href, allowlist);
          return (
            <div className={`my-3 rounded-lg border px-3 py-2 text-sm ${ok ? "bg-muted" : "border-warning/40 bg-warning-soft text-warning"}`}>
              {ok ? "Embed: " : "Not an allowed embed domain, shown as a link: "}
              <span className="break-all">{href}</span>
            </div>
          );
        }
      }
      return <p>{children}</p>;
    },
    a({ href, children }) {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      );
    },
  };

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-end justify-between gap-2">
        <Label htmlFor={id}>
          {label}
          {required && (
            <span className="text-destructive" aria-hidden="true">
              *
            </span>
          )}
        </Label>
        <div className="flex gap-1" role="group" aria-label={`${label} view`}>
          <Button type="button" variant={mode === "write" ? "default" : "outline"} className="h-8 px-3" aria-pressed={mode === "write"} aria-controls={panelId} onClick={() => setMode("write")}>
            Write
          </Button>
          <Button type="button" variant={mode === "preview" ? "default" : "outline"} className="h-8 px-3" aria-pressed={mode === "preview"} aria-controls={panelId} onClick={showPreview}>
            Preview
          </Button>
        </div>
      </div>
      <div id={panelId}>
        {/* The textarea stays in the form (hidden in preview) so its value is always sent. */}
        {mode === "write" && <MarkdownToolbar textarea={textareaRef} label={label} />}
        <Textarea
          ref={textareaRef}
          id={id}
          name={name}
          rows={rows}
          value={text}
          hidden={mode === "preview"}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help`}
          onChange={(e) => {
            setText(e.target.value);
            onEdit?.();
          }}
          className="field-sizing-fixed rounded-t-none bg-background font-mono text-sm"
        />
        {mode === "preview" && (
          <div className="prose-admin min-h-40 rounded-lg border bg-background px-4 py-3" aria-live="polite">
            {loading && <p className="text-xs text-muted-foreground">Checking internal links…</p>}
            {text.trim() ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]} components={components}>
                {source}
              </ReactMarkdown>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing to preview yet.</p>
            )}
          </div>
        )}
      </div>
      <div id={`${id}-help`} className="mt-1.5 space-y-1 text-xs text-muted-foreground">
        <p className="flex flex-wrap justify-between gap-2">
          <span>{hint ?? "Markdown. A link alone on its own line becomes an embed. Link with [[movie:slug]], [[person:slug]] or [[post:slug]]."}</span>
          <span className={`tabular-nums ${minWords && words < minWords ? "text-warning" : ""}`} aria-live="polite">
            {words} words{minWords ? ` (minimum ${minWords})` : ""}
          </span>
        </p>
      </div>
      {warnings.length > 0 && (
        <ul role="status" className="mt-2 list-disc space-y-0.5 rounded-lg border border-warning/30 bg-warning-soft py-2 pr-3 pl-7 text-sm text-warning">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {error && <p className="mt-1.5 text-sm text-destructive">{error}</p>}
    </div>
  );
}
