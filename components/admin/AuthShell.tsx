export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-100 px-4 py-12">
      <div className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-zinc-500">PlotandPopcorn admin</p>
        <h1 className="mt-1 mb-6 text-xl font-semibold text-zinc-900">{title}</h1>
        <div className="space-y-4">{children}</div>
      </div>
    </main>
  );
}
