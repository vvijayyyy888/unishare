import type { Metadata } from "next";
import AccountSettings from "@/components/settings/AccountSettings";

export const metadata: Metadata = { title: "Account · Settings · UniShare" };

/** Signed-in users only (proxy.ts sends others to log in). */
export default function AccountSettingsPage() {
  return <AccountSettings />;
}
