import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        This page doesn&apos;t exist, or your account can&apos;t open it.
      </p>
      <Button asChild variant="outline" className="mt-6 h-9 px-4">
        <Link href="/admin">Go to the dashboard</Link>
      </Button>
    </div>
  );
}
