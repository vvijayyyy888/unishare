import { Atkinson_Hyperlegible, DM_Sans, Inter, JetBrains_Mono, Lora, Plus_Jakarta_Sans } from "next/font/google";

// The fonts Settings → General offers besides the default (Geist, from the root layout) and the
// system font. Self-hosted: downloaded at build time and served by this app, never by Google. None is
// preloaded, so a browser fetches a font only when someone has chosen it. (Noto Sans KR is not offered:
// its 124 @font-face rules made every app page's CSS about 28 KB heavier.) Each one only defines a CSS
// variable here; globals.css applies the chosen one inside the app ([data-app]) from data-font.

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap", preload: false });
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap", preload: false });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap", preload: false });
const atkinson = Atkinson_Hyperlegible({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-atkinson", display: "swap", preload: false });
const lora = Lora({ subsets: ["latin"], variable: "--font-lora", display: "swap", preload: false });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap", preload: false });

/** The classes that define the fonts' CSS variables, for the app's root element. */
export const appFontVariables = [inter, dmSans, jakarta, atkinson, lora, jetbrains].map((f) => f.variable).join(" ");
