import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findNavItem } from "@/lib/nav";
import { requireAdminPage, requireStaff } from "@/lib/auth";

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

export default async function ComingSoonPage({ params }: Props) {
  const { section } = await params;
  const item = findNavItem(pathFrom(section));
  if (!item || item.phase === 0) notFound();

  if (item.adminOnly) await requireAdminPage();
  else await requireStaff();

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold">{item.label}</h1>
      <p role="status" className="mt-3 rounded-md border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-700">
        Coming in Phase {item.phase}.
      </p>
    </div>
  );
}
