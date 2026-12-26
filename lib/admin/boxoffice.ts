// Box office tracker maths (PRD 8.8). Figures are grouped by kind, source,
// region, metric, language version and unit; groups are never added together,
// so an estimate and a makers' claim are always shown side by side, not summed.

export type BoRow = {
  id: string;
  date: string;
  day_number: number;
  region: string;
  metric: string;
  language_version: string;
  amount: number;
  unit: string;
  kind: string;
  is_cumulative: boolean;
  is_live: boolean;
  source_id: string;
  source_publisher: string;
  source_url: string;
};

export type BoDay = { date: string; day_number: number; daily: number | null; cumulative: number | null; pending: boolean };

export type BoGroup = {
  key: string;
  kind: string;
  region: string;
  metric: string;
  language_version: string;
  unit: string;
  source_publisher: string;
  source_url: string;
  days: BoDay[];
  /** Running total to the last date: the latest cumulative figure plus any day figures after it. */
  total: number;
  totalDate: string;
};

export function groupKey(r: Pick<BoRow, "kind" | "source_id" | "region" | "metric" | "language_version" | "unit">): string {
  return [r.kind, r.source_id, r.region, r.metric, r.language_version, r.unit].join("|");
}

export function computeTracker(rows: BoRow[]): BoGroup[] {
  const groups = new Map<string, BoGroup>();
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = groupKey(r);
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        kind: r.kind,
        region: r.region,
        metric: r.metric,
        language_version: r.language_version,
        unit: r.unit,
        source_publisher: r.source_publisher,
        source_url: r.source_url,
        days: [],
        total: 0,
        totalDate: r.date,
      };
      groups.set(key, g);
    }
    let day = g.days.find((d) => d.date === r.date);
    if (!day) {
      day = { date: r.date, day_number: r.day_number, daily: null, cumulative: null, pending: false };
      g.days.push(day);
    }
    if (r.is_cumulative) day.cumulative = Number(r.amount);
    else day.daily = Number(r.amount);
    if (!r.is_live) day.pending = true;
  }
  for (const g of groups.values()) {
    let total = 0;
    for (const d of g.days) {
      if (d.cumulative !== null) total = d.cumulative;
      else if (d.daily !== null) total += d.daily;
    }
    g.total = Math.round(total * 100) / 100;
    g.totalDate = g.days[g.days.length - 1]?.date ?? g.totalDate;
  }
  // Estimates first, then makers' claims; within a kind, India before overseas before worldwide.
  const order = (v: string, list: string[]) => (list.indexOf(v) + 1 || 99);
  return [...groups.values()].sort(
    (a, b) =>
      order(a.kind, ["estimate", "makers_claim"]) - order(b.kind, ["estimate", "makers_claim"]) ||
      order(a.region, ["india", "overseas", "worldwide"]) - order(b.region, ["india", "overseas", "worldwide"]) ||
      a.metric.localeCompare(b.metric) ||
      a.source_publisher.localeCompare(b.source_publisher),
  );
}

export function formatAmount(amount: number | null, unit: string): string {
  if (amount === null) return "—";
  const n = amount.toLocaleString("en-IN", { minimumFractionDigits: amount % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return unit === "usd_million" ? `US$${n} M` : `₹${n} cr`;
}
