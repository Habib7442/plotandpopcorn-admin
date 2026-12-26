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

export type BoDay = {
  date: string;
  day_number: number;
  daily: number | null;
  /** A to-date figure as entered. */
  cumulative: number | null;
  /** The to-date total: entered, or computed from day figures while no day is missing (public prd 11.2). */
  running: number | null;
  runningComputed: boolean;
  pending: boolean;
};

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
  /** The last day's running total; null when a missing day stops it. */
  total: number | null;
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
        total: null,
        totalDate: r.date,
      };
      groups.set(key, g);
    }
    let day = g.days.find((d) => d.date === r.date);
    if (!day) {
      day = { date: r.date, day_number: r.day_number, daily: null, cumulative: null, running: null, runningComputed: false, pending: false };
      g.days.push(day);
    }
    if (r.is_cumulative) day.cumulative = Number(r.amount);
    else day.daily = Number(r.amount);
    if (!r.is_live) day.pending = true;
  }
  for (const g of groups.values()) {
    // Same rule as the public tracker: an entered total wins; otherwise add the
    // day's figure to the previous day's total, but only with no gap, and a run
    // that starts after Day 1 has no computed total.
    let prev: BoDay | null = null;
    for (const d of g.days) {
      if (d.cumulative !== null) {
        d.running = d.cumulative;
      } else if (d.daily !== null) {
        const startsRun = prev === null && d.day_number <= 1;
        const continues = prev !== null && prev.running !== null && d.day_number === prev.day_number + 1;
        if (startsRun || continues) {
          d.running = Math.round(((continues ? prev!.running! : 0) + d.daily) * 100) / 100;
          d.runningComputed = true;
        }
      }
      prev = d;
    }
    const last = g.days[g.days.length - 1];
    g.total = last?.running ?? null;
    g.totalDate = last?.date ?? g.totalDate;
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
