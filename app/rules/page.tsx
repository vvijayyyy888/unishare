import type { Metadata } from "next";
import PolicyPage from "@/components/PolicyPage";
import { RULES } from "@/lib/policy-text";

export const metadata: Metadata = { title: "Community rules · UniShare" };

export default function RulesPage() {
  return <PolicyPage policy={RULES} />;
}
