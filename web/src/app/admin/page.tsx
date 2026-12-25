import { redirect } from "next/navigation";
import { AdminConsole } from "@/components/AdminConsole";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  // Strict server-side RBAC: non-admins are redirected to the dedicated 403 page.
  if (user.role !== "admin") {
    redirect("/unauthorized");
  }
  return <AdminConsole currentAdminId={user.id} currentAdminEmail={user.email} />;
}
