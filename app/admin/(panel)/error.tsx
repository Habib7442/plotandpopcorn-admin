"use client";

import { useEffect } from "react";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

// Shown when a page's data couldn't be loaded (for example a database or
// network error). Persistent text and named buttons (rules A2, A9).
export default function PanelError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("[admin] page failed to load:", error);
  }, [error]);

  return (
    <div className="flex flex-col items-center rounded-xl border px-6 py-14 text-center">
      <span className="inline-flex size-12 items-center justify-center rounded-full bg-destructive-soft">
        <CircleAlert className="size-5 text-destructive" aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-lg font-semibold">This page couldn&apos;t be loaded</h1>
      <p role="alert" className="mt-1 max-w-sm text-sm text-muted-foreground">
        The data couldn&apos;t be read just now. Nothing was changed. Try again in a moment.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button type="button" className="h-9 px-4" onClick={() => retry()} data-testid="retry">
          Try again
        </Button>
        <Button asChild variant="outline" className="h-9 px-4">
          <Link href="/admin">Back to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
