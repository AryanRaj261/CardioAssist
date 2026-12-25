import Link from "next/link";

export default function UnauthorizedPage() {
  return (
    <main className="mx-auto max-w-lg px-4 py-20 text-center">
      <div className="studio-card animate-fade-up p-8">
        <span className="inline-flex rounded-full bg-rose-100 px-3 py-0.5 text-xs font-semibold text-rose-800">
          HTTP 403 · Access Denied
        </span>
        <h1 className="font-display mt-3 text-3xl font-bold text-[#101410]">
          Unauthorized Access
        </h1>
        <p className="mt-2 text-sm text-[#5E5E61]">
          Your current role does not have permission to view this page. Contact an administrator if you believe this is a mistake.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/dashboard" className="btn-forest rounded-full px-5 py-2 text-sm font-semibold">
            Go to Dashboard
          </Link>
          <Link
            href="/login"
            className="rounded-full border border-[#08482D]/20 bg-white px-5 py-2 text-sm font-medium text-[#08482D] hover:bg-[#DAE7C7]/40"
          >
            Switch Account
          </Link>
        </div>
      </div>
    </main>
  );
}
