import Image from "next/image";

/**
 * Sign-in pages: dark brand panel on the left (large screens), form on the
 * right. On small screens only the form shows, with the logo above it.
 */
export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-sidebar p-12 text-sidebar-foreground lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3 text-sidebar-accent-foreground">
          <Image src="/brand/logo-128.png" alt="" width={36} height={36} className="rounded-lg" priority />
          <span className="text-lg font-semibold">PlotandPopcorn</span>
        </div>
        <div className="max-w-md">
          <p className="text-3xl leading-tight font-semibold tracking-tight text-sidebar-accent-foreground">
            What should I watch tonight, and is the new release worth it?
          </p>
          <p className="mt-4 text-sm text-sidebar-muted">
            The back office: every story checked, every figure sourced, nothing public without a yes.
          </p>
        </div>
        <p className="text-xs text-sidebar-muted">Admin · private</p>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-24 size-80 rounded-full bg-brand/15 blur-3xl"
        />
      </aside>

      <main className="flex items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Image src="/brand/logo-128.png" alt="" width={36} height={36} className="rounded-lg" priority />
            <span className="text-base font-semibold">PlotandPopcorn admin</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <div className="mt-6 space-y-5">{children}</div>
        </div>
      </main>
    </div>
  );
}
