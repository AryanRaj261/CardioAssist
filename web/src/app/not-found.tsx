import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center">
      <span className="rounded-full bg-[#DAE7C7] px-3 py-1 text-xs font-semibold text-[#08482D]">
        404 · Not Found
      </span>
      <h1 className="font-display mt-4 text-4xl font-bold text-[#101410]">
        Page not found
      </h1>
      <p className="mt-2 text-sm text-[#5E5E61]">
        The page you requested does not exist or may have been moved.
      </p>
      <div className="mt-6 flex gap-3">
        <Link href="/" className="btn-forest rounded-full px-5 py-2.5 text-sm font-semibold">
          Go Home
        </Link>
        <Link
          href="/assess"
          className="rounded-full border border-[#08482D]/20 bg-white px-5 py-2.5 text-sm font-medium text-[#101410]"
        >
          Risk Check
        </Link>
      </div>
    </main>
  );
}
