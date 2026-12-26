import { NextResponse, type NextRequest } from "next/server";
import { isDate, songsWeekStart } from "@/lib/admin/release";
import { isChart } from "@/lib/admin/songs";

/** "Open week" form: any day → that chart week's editor (Monday start). */
export function GET(request: NextRequest) {
  const chart = request.nextUrl.searchParams.get("chart") ?? "";
  const date = request.nextUrl.searchParams.get("date") ?? "";
  const target = isChart(chart) && isDate(date) ? `/admin/charts/${chart}/${songsWeekStart(date)}` : "/admin/songs";
  return NextResponse.redirect(new URL(target, request.url));
}
