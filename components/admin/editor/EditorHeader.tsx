import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { formatIST } from "@/lib/format";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "./EditorBits";

/** Editor title row: back link, title, status badge and the live URL (rule A11). */
export function EditorHeader({
  back,
  title,
  status,
  liveUrl,
  createdAt,
  updatedAt,
  extra,
}: {
  back: { href: string; label: string };
  title: string;
  status?: string;
  liveUrl?: string | null;
  createdAt?: string;
  updatedAt?: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <p className="text-sm">
        <Link href={back.href} className="text-muted-foreground hover:text-foreground">
          ← {back.label}
        </Link>
      </p>
      <PageHeader
        title={title}
        description={
          status ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <StatusBadge status={status} />
              {status === "published" && liveUrl && (
                <a href={liveUrl} target="_blank" rel="noopener noreferrer" data-testid="live-url" className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4">
                  {liveUrl}
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              )}
              {updatedAt && <span>Last changed {formatIST(updatedAt)}</span>}
              {createdAt && !updatedAt && <span>Added {formatIST(createdAt)}</span>}
              {extra}
            </span>
          ) : undefined
        }
      />
    </div>
  );
}
