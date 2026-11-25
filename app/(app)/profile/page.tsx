import type { Metadata } from "next";
import ProfileView from "@/components/ProfileView";

export const metadata: Metadata = { title: "Profile · UniShare" };

export default function ProfilePage() {
  return (
    <div className="mx-auto max-w-3xl">
      <ProfileView />
    </div>
  );
}
