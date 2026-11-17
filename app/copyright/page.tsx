import type { Metadata } from "next";
import PolicyPage from "@/components/PolicyPage";
import { COPYRIGHT } from "@/lib/policy-text";

export const metadata: Metadata = { title: "Copyright and takedown policy · UniShare" };

export default function CopyrightPage() {
  return <PolicyPage policy={COPYRIGHT} showContact />;
}
