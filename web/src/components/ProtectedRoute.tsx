"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth, type AppRole } from "./AuthProvider";

/**
 * Reusable client-side RBAC guard (defense-in-depth UX; backend always enforces RBAC).
 */
export function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: AppRole[];
}) {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      router.replace("/unauthorized");
    }
  }, [allowedRoles, loading, router, user]);

  if (loading || !user || (allowedRoles && !allowedRoles.includes(user.role))) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-20 text-center text-sm text-[#5E5E61]">
        Verifying access permissions…
      </main>
    );
  }

  return <>{children}</>;
}
