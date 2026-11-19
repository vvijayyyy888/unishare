import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import AdminReports from "@/components/admin/AdminReports";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Reports · UniShare" };

/** The moderation queue. Admins only: everyone else gets the normal 404 page. */
export default function AdminReportsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
      <Gate />
    </Suspense>
  );
}

async function Gate() {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) notFound();
  // is_admin() reads the caller's own profile with the database's rights; the client can't fake it.
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (isAdmin !== true) notFound();
  return <AdminReports />;
}
