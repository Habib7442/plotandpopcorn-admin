import { Suspense } from "react";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BUILT_PHASE, findNavItem } from "@/lib/nav";
import { requireAdminPage, requireStaff } from "@/lib/auth";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";

// Placeholder for sections listed in the sidebar but not built yet
// (PRD 15, Phase 0: "unbuilt ones may show 'Coming in Phase N'").

type Props = PageProps<"/admin/[...section]">;

function pathFrom(section: string[]) {
  return `/admin/${section.join("/")}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params;
  const item = findNavItem(pathFrom(section));
  return { title: item?.label ?? "Not found" };
}

async function ComingSoonPageBody({ params }: Props) {
  const { section } = await params;
  const item = findNavItem(pathFrom(section));
  if (!item || item.phase <= BUILT_PHASE) notFound();

  if (item.adminOnly) await requireAdminPage();
  else await requireStaff();

  const Icon = item.icon;
  return (
    <div className="space-y-8">
      <PageHeader title={item.label} />
      <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center">
        <span className="inline-flex size-12 items-center justify-center rounded-full bg-muted">
          <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
        <p role="status" className="mt-4 text-base font-medium">
          Coming in Phase {item.phase}.
        </p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          This section is planned in the admin PRD and will be built in Phase {item.phase}.
        </p>
        <Button asChild variant="outline" className="mt-6 h-9 px-4">
          <Link href="/admin">Back to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}

// Static frame first; the session and database reads stream in inside
// <Suspense> (Next 16 instant navigations: no uncached data outside a boundary).
export default function ComingSoonPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ComingSoonPageBody {...props} />
    </Suspense>
  );
}
