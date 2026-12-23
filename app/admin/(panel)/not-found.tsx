import Link from "next/link";

export default function NotFound() {
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-3 text-sm text-zinc-700">
        This page doesn&apos;t exist, or your account can&apos;t open it.{" "}
        <Link href="/admin" className="underline">
          Go to the dashboard
        </Link>
      </p>
    </div>
  );
}
