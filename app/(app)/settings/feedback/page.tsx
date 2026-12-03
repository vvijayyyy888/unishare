import type { Metadata } from "next";
import FeedbackSettings from "@/components/settings/FeedbackSettings";

export const metadata: Metadata = { title: "Feedback · Settings · UniShare" };

/** Signed-in users only (proxy.ts sends others to log in). */
export default function FeedbackSettingsPage() {
  return <FeedbackSettings />;
}
