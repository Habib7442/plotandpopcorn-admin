import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatIST } from "@/lib/format";
import { originLabel } from "@/lib/media";
import { PageHeader } from "@/components/admin/PageHeader";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { MediaThumb } from "@/components/admin/MediaThumb";
import { MediaEditForm } from "../MediaForms";
import { deleteMediaAction } from "../actions";

type Props = PageProps<"/admin/media/[id]">;

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("media_library").select("*").eq("id", id).maybeSingle();
  return data;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const m = await load(id);
  return { title: m ? `Edit image: ${m.file_name}` : "Image not found" };
}

type Use = { kind: string; href: string; label: string; as: string };

async function usesOf(id: string): Promise<Use[]> {
  const supabase = await createClient();
  const [posts, movies, people] = await Promise.all([
    supabase.from("posts").select("id, title, cover_media_id, og_image_id").or(`cover_media_id.eq.${id},og_image_id.eq.${id}`).limit(50),
    supabase
      .from("movies")
      .select("id, title, year, poster_media_id, backdrop_media_id, og_image_id")
      .or(`poster_media_id.eq.${id},backdrop_media_id.eq.${id},og_image_id.eq.${id}`)
      .limit(50),
    supabase.from("people").select("id, name, image_media_id, og_image_id").or(`image_media_id.eq.${id},og_image_id.eq.${id}`).limit(50),
  ]);
  const out: Use[] = [];
  for (const p of posts.data ?? []) out.push({ kind: "Post", href: `/admin/posts/${p.id}`, label: p.title, as: p.cover_media_id === id ? "cover" : "OG image" });
  for (const m of movies.data ?? [])
    out.push({
      kind: "Movie",
      href: `/admin/movies/${m.id}`,
      label: `${m.title} (${m.year})`,
      as: m.poster_media_id === id ? "poster" : m.backdrop_media_id === id ? "backdrop" : "OG image",
    });
  for (const pe of people.data ?? []) out.push({ kind: "Person", href: `/admin/people/${pe.id}`, label: pe.name, as: pe.image_media_id === id ? "photo" : "OG image" });
  return out;
}

export default async function EditMediaPage({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const m = await load(id);
  if (!m) notFound();
  const uses = await usesOf(id);

  return (
    <div className="max-w-4xl space-y-8">
      <p className="text-sm">
        <Link href="/admin/media" className="text-muted-foreground hover:text-foreground">
          ← Media
        </Link>
      </p>
      <PageHeader
        title={`Edit image: ${m.file_name}`}
        description={
          <>
            Uploaded {formatIST(m.created_at)}
            {m.uploaded_by_name && ` by ${m.uploaded_by_name}`}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex items-center justify-center overflow-hidden rounded-xl border bg-muted">
          <MediaThumb src={m.sanity_url} alt={m.alt_text} width={m.width} height={m.height} sizes="(min-width: 1024px) 640px, 100vw" className="max-h-[28rem] w-auto object-contain" priority />
        </div>
        <dl className="grid h-fit grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border p-4 text-sm">
          <dt className="text-muted-foreground">Origin</dt>
          <dd>{originLabel(m.origin)}</dd>
          <dt className="text-muted-foreground">Dimensions</dt>
          <dd>
            {m.width} × {m.height}
          </dd>
          <dt className="text-muted-foreground">File size</dt>
          <dd>{formatBytes(m.bytes)}</dd>
          <dt className="text-muted-foreground">Type</dt>
          <dd>{m.mime_type}</dd>
          <dt className="text-muted-foreground">Used by</dt>
          <dd>{m.used_by}</dd>
          <dt className="text-muted-foreground">CDN</dt>
          <dd className="break-all">
            <a href={m.sanity_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
              Open original
            </a>
          </dd>
        </dl>
      </div>

      <section aria-labelledby="details-heading" className="space-y-4">
        <h2 id="details-heading" className="text-base font-semibold">
          Details
        </h2>
        <MediaEditForm
          id={m.id}
          uploaded={sp.uploaded === "1"}
          initial={{
            alt_text: m.alt_text,
            origin: m.origin,
            ai_generated: m.ai_generated,
            depicts_real_person: m.depicts_real_person,
            credit: m.credit ?? "",
            license_note: m.license_note ?? "",
            license_url: m.license_url ?? "",
            caption: m.caption ?? "",
          }}
        />
      </section>

      <section aria-labelledby="used-heading" className="space-y-3 border-t pt-6">
        <h2 id="used-heading" className="text-base font-semibold">
          Used by ({uses.length})
        </h2>
        {uses.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not used by any post, movie or person.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {uses.map((u) => (
              <li key={`${u.href}-${u.as}`}>
                {u.kind}:{" "}
                <Link href={u.href} className="font-medium underline-offset-4 hover:underline">
                  {u.label}
                </Link>{" "}
                <span className="text-muted-foreground">({u.as})</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {me.role === "admin" && (
        <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-5">
          <h2 id="danger-heading" className="text-base font-semibold text-destructive">
            Danger zone
          </h2>
          {m.used_by > 0 ? (
            <p className="text-sm text-muted-foreground">This image can&apos;t be deleted while it is in use.</p>
          ) : (
            <ConfirmDialog
              triggerLabel="Delete"
              triggerTestId="delete-media"
              title="Delete this image?"
              confirmLabel="Confirm delete"
              confirmTestId="confirm-delete"
              action={deleteMediaAction}
              hidden={{ id: m.id }}
            >
              <p>{m.alt_text}</p>
              <p>The record and the file in Sanity are both removed. This can&apos;t be undone.</p>
            </ConfirmDialog>
          )}
        </section>
      )}
    </div>
  );
}
