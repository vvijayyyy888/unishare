import type { Metadata } from "next";
import GeneralSettings from "@/components/settings/GeneralSettings";

export const metadata: Metadata = { title: "Settings · UniShare" };

/** /settings: the list of sections on a phone; on wide screens the list beside General. */
export default function SettingsPage() {
  return <GeneralSettings />;
}
