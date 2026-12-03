import SettingsShell from "@/components/settings/SettingsShell";

/** Settings: the list of sections and the open one (components/settings/SettingsShell.tsx). */
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <SettingsShell>{children}</SettingsShell>;
}
