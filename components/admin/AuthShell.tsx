import Image from "next/image";

export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-100 px-4 py-12">
      <div className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <Image src="/brand/logo-128.png" alt="" width={40} height={40} className="rounded-lg" priority />
          <p className="text-sm font-semibold uppercase tracking-wide text-zinc-500">PlotandPopcorn admin</p>
        </div>
        <h1 className="mt-4 mb-6 text-xl font-semibold text-zinc-900">{title}</h1>
        <div className="space-y-4">{children}</div>
      </div>
    </main>
  );
}
