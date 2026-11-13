import type { Metadata } from "next";
import MyUploadsView from "@/components/MyUploadsView";

export const metadata: Metadata = { title: "My uploads · UniShare" };

// Signed-out visitors are sent to /login?next=/my-uploads by proxy.ts.
export default function MyUploadsPage() {
  return <MyUploadsView />;
}
