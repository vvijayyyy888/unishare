import type { Metadata } from "next";
import PolicyPage from "@/components/PolicyPage";
import { PRIVACY } from "@/lib/policy-text";

export const metadata: Metadata = { title: "Privacy policy · UniShare", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return <PolicyPage policy={PRIVACY} />;
}
