import type { Metadata } from "next";
import GeneralSettings from "@/components/settings/GeneralSettings";

export const metadata: Metadata = { title: "General · Settings · UniShare" };

export default function GeneralSettingsPage() {
  return <GeneralSettings />;
}
