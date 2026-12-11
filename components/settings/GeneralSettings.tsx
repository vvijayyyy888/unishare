"use client";

import { announceSaved, setFont, setLogoStyle, setTextSize, useFont, useLogoStyle, useTextSize } from "@/lib/appearance";
import { FONTS, isFont, isLogoStyle, LOGO_STYLES, type FontId, type TextSize } from "@/lib/settings";
import type { Theme } from "@/lib/theme";
import { useAuth } from "../AuthProvider";
import Logo from "../Logo";
import { useTheme } from "../ThemeProvider";
import { SavedNote, SectionHeader, SettingsGroup, SettingsRow } from "./SettingsParts";
import TextSizeSlider from "./TextSizeSlider";

const THEMES: { id: Theme; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "Device" },
];

/** Light, Dark or Device: three options in a row (radio buttons, so arrow keys move between them). */
function ThemeChoice({ value, onChange, labelId }: { value: Theme; onChange: (theme: Theme) => void; labelId: string }) {
  return (
    <div role="radiogroup" aria-labelledby={labelId} className="inline-flex flex-wrap gap-1 rounded-full border border-border p-1">
      {THEMES.map((t) => (
        <label key={t.id} className="relative">
          <input type="radio" name="theme" value={t.id} checked={value === t.id} onChange={() => onChange(t.id)} className="peer sr-only" />
          <span className="block min-h-9 cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground peer-checked:bg-primary peer-checked:text-on-primary peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background">
            {t.label}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Settings → General: theme, text size, font and logo style. Every change applies at once. */
export default function GeneralSettings() {
  const { theme, setTheme } = useTheme();
  const { auth } = useAuth();
  const textSize = useTextSize();
  const font = useFont();
  const logoStyle = useLogoStyle();
  const signedIn = auth.status === "signedIn";
  // Signed in, SettingsSync saves to the account and says so; signed out, it's this device only.
  const kept = () => {
    if (!signedIn) announceSaved("device");
  };

  return (
    <section aria-labelledby="general-title">
      <SectionHeader id="general-title" title="General">
        <SavedNote />
      </SectionHeader>
      <p className="mt-1 text-sm text-muted">
        {signedIn ? "Changes apply right away and are saved to your account, so they follow you to your other devices." : "Changes apply right away and are saved on this device. Log in to keep them on all your devices."}
      </p>

      <SettingsGroup title="Appearance">
        <SettingsRow label="Theme" labelId="theme-label" help="Device follows your phone's or computer's setting.">
          <ThemeChoice
            labelId="theme-label"
            value={theme}
            onChange={(t) => {
              setTheme(t);
              kept();
            }}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="Text">
        <SettingsRow label="Text size" labelId="text-size-label" help="Makes all the text in the app smaller or larger.">
          <TextSizeSlider
            labelId="text-size-label"
            value={textSize}
            onChange={(s: TextSize) => {
              setTextSize(s);
              kept();
            }}
          />
        </SettingsRow>
        <SettingsRow label="Font" htmlFor="font-select" help="Korean text uses your device's Korean font wherever a font has none.">
          <select
            id="font-select"
            className="field"
            value={font}
            onChange={(e) => {
              const next = e.target.value;
              if (!isFont(next)) return;
              setFont(next as FontId);
              kept();
            }}
          >
            {FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </SettingsRow>
        <SettingsRow label="Logo style" htmlFor="logo-style-select" help="Changes the UniShare logo only. Saved on this device.">
          <div className="space-y-3">
            <select
              id="logo-style-select"
              className="field"
              value={logoStyle}
              onChange={(e) => {
                const next = e.target.value;
                if (!isLogoStyle(next)) return;
                setLogoStyle(next);
                // Not part of the account's settings, signed in or not.
                announceSaved("device");
              }}
            >
              {LOGO_STYLES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
            {/* On a phone the top bar has only the cap, so the choice is shown here. */}
            <Logo animate={false} />
          </div>
        </SettingsRow>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Preview</p>
          <p className="mt-2 leading-relaxed">Supply and demand: when demand rises and supply stays the same, the price goes up.</p>
          <p lang="ko" className="mt-1 leading-relaxed">
            수요와 공급: 수요가 늘고 공급이 그대로면 가격이 오릅니다.
          </p>
        </div>
      </SettingsGroup>
    </section>
  );
}
