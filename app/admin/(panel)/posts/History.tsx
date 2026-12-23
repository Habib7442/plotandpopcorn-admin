"use client";

import { useRef, useState } from "react";
import { diffLines, diffWords } from "diff";
import { Button } from "@/components/ui/button";
import { formatIST } from "@/lib/format";

export type Revision = {
  id: string;
  created_at: string;
  actor: string | null;
  status: string;
  title: string;
  answer_line: string | null;
  body_md: string;
  summary: string;
};

/** Sets a React-controlled or uncontrolled field and lets React see the change. */
function setField(form: HTMLFormElement, name: string, value: string) {
  const el = form.elements.namedItem(name);
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function fieldValue(form: HTMLFormElement | null, name: string): string {
  const el = form?.elements.namedItem(name);
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : "";
}

/**
 * PRD 8.3 section 11: last 20 revisions with **View** (diff against what is in
 * the editor now) and **Restore as draft** (copies the old title, answer line
 * and body into the editor; it never publishes).
 */
export function History({ revisions, live }: { revisions: Revision[]; live: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [restored, setRestored] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const getForm = () => root.current?.closest("form") ?? null;

  if (revisions.length === 0) return <p className="text-sm text-muted-foreground">No earlier versions yet. A version is kept each time the title, answer line or body changes.</p>;

  return (
    <div ref={root} className="space-y-3">
      {restored && (
        <p role="status" className="rounded-lg border border-success/30 bg-success-soft px-3.5 py-3 text-sm text-success">
          Copied the version from {restored} into the editor. Nothing is saved yet: press {live ? "Update" : "Save draft"} to keep it.
        </p>
      )}
      <ul className="divide-y rounded-lg border">
        {revisions.map((r) => (
          <li key={r.id} className="space-y-2 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-medium">{formatIST(r.created_at)}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {r.actor ?? "System"} · {r.summary} · was {r.status}
                </span>
              </span>
              <Button type="button" variant="outline" className="h-8 px-3" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                {open === r.id ? "Hide" : "View"}
                <span className="sr-only"> version from {formatIST(r.created_at)}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-8 px-3"
                onClick={() => {
                  const formEl = getForm();
                  if (!formEl) return;
                  setField(formEl, "title", r.title);
                  setField(formEl, "answer_line", r.answer_line ?? "");
                  setField(formEl, "body_md", r.body_md);
                  setRestored(formatIST(r.created_at));
                  formEl.querySelector<HTMLElement>("#title")?.focus();
                }}
              >
                Restore as draft<span className="sr-only"> version from {formatIST(r.created_at)}</span>
              </Button>
            </div>
            {open === r.id && <RevisionDiff revision={r} getForm={getForm} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function RevisionDiff({ revision, getForm }: { revision: Revision; getForm: () => HTMLFormElement | null }) {
  // Read once when opened: the comparison is with the editor at that moment.
  const [form] = useState(getForm);
  const nowTitle = fieldValue(form, "title");
  const nowAnswer = fieldValue(form, "answer_line");
  const nowBody = fieldValue(form, "body_md");
  const part = (old: string, now: string, words: boolean) =>
    (words ? diffWords(old, now) : diffLines(old, now)).map((c, i) => (
      <span key={i} className={c.added ? "bg-success-soft text-success" : c.removed ? "bg-destructive-soft text-destructive line-through" : ""}>
        {c.value}
      </span>
    ));
  return (
    <div className="space-y-2 rounded-md bg-muted/50 p-3 text-sm">
      <p className="text-xs text-muted-foreground">
        Old version compared with the editor now. <span className="text-destructive line-through">Removed</span> · <span className="text-success">added</span>
      </p>
      <p>
        <span className="font-medium">Title: </span>
        {part(revision.title, nowTitle, true)}
      </p>
      <p>
        <span className="font-medium">Answer line: </span>
        {part(revision.answer_line ?? "", nowAnswer, true)}
      </p>
      <pre className="max-h-96 overflow-auto font-mono text-xs whitespace-pre-wrap">{part(revision.body_md, nowBody, false)}</pre>
    </div>
  );
}
