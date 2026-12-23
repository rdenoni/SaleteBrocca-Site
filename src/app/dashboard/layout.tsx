import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { DASHBOARD_HOME } from "@/lib/admin/admin-paths";
import { requireAdmin } from "@/lib/admin/auth";
import { DASHBOARD_AREA } from "@/lib/dashboard/nav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Biblioteca do projeto",
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await requireAdmin(DASHBOARD_HOME);

  return (
    <AdminShell adminName={session.name} adminEmail={session.email} mode={session.mode} area={DASHBOARD_AREA}>
      {children}
    </AdminShell>
  );
}
