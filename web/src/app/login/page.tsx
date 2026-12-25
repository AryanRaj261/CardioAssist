import { Suspense } from "react";
import { AuthOptionsPanel } from "@/components/AuthOptionsPanel";

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md px-4 py-14 text-sm text-[#5E5E61]">Loading…</main>}>
      <AuthOptionsPanel mode="login" />
    </Suspense>
  );
}
