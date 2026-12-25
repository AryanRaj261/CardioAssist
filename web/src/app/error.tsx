"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center">
      <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-800">
        Something went wrong
      </span>
      <h1 className="font-display mt-4 text-3xl font-bold text-[#101410]">
        Unexpected error
      </h1>
      <p className="mt-2 text-sm text-[#5E5E61]">
        Please try again. For urgent chest pain or trouble breathing, call <strong>112</strong> (India) immediately.
      </p>
      <button
        type="button"
        onClick={reset}
        className="btn-forest mt-6 rounded-full px-6 py-2.5 text-sm font-semibold"
      >
        Try Again
      </button>
    </main>
  );
}
