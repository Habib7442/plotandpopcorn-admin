import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createPreviewLink, publicPath } from "@/lib/admin/editor";

/**
 * "Preview" links in lists and on the dashboard (PRD 8.1, 8.2): makes a fresh
 * 7-day preview token and sends the browser to the public preview URL.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/admin/posts/[id]/preview">) {
  const { id } = await ctx.params;
  const back = new URL(`/admin/posts/${id}`, request.url);
  if (!(await getStaff())) return NextResponse.redirect(new URL("/admin/login", request.url));
  if (!z.uuid().safeParse(id).success) return NextResponse.redirect(new URL("/admin/posts", request.url));
  const supabase = await createClient();
  const { data: post } = await supabase.from("posts").select("slug, status").eq("id", id).maybeSingle();
  if (!post) return NextResponse.redirect(new URL("/admin/posts", request.url));
  const url = await createPreviewLink(supabase, "post", id, publicPath("posts", post.slug));
  if (!url) return NextResponse.redirect(back);
  const res = NextResponse.redirect(url);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
