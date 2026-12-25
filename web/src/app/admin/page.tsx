import { redirect } from "next/navigation";
import { AdminConsole } from "@/components/AdminConsole";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  // Strict server-side RBAC: customers can never see the admin side.
  if (user.role !== "admin") {
    redirect("/dashboard");
  }
  return <AdminConsole currentAdminId={user.id} currentAdminEmail={user.email} />;
}
