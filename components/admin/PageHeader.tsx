/** Page title row: big title on the left, actions on the right (wraps on small screens). */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Small uppercase section label, like "ORDERS STATUS" in the reference design. */
export function SectionLabel({ children, as: As = "h2" }: { children: React.ReactNode; as?: "h2" | "h3" }) {
  return <As className="text-xs font-semibold tracking-[0.08em] text-foreground uppercase">{children}</As>;
}
