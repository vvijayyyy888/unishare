// Who runs the site and where it lives, from NEXT_PUBLIC_ environment variables
// (.env.local, and the hosting settings in production). They are read at build
// time, so changing one needs a rebuild. Missing values show a visible TODO on
// the pages that use them instead of failing quietly.
import { COPYRIGHT_EMAIL } from "./moderation";

const trimmed = (value: string | undefined) => value?.trim() || "";

export const SITE_NAME = "UniShare";

/** The public address, for canonical URLs, the sitemap and share images. */
export const SITE_URL = (() => {
  try {
    return new URL(trimmed(process.env.NEXT_PUBLIC_SITE_URL) || "http://localhost:3000").origin;
  } catch {
    return "http://localhost:3000";
  }
})();

/** The person or organisation that operates UniShare (footer copyright line, legal pages). */
export const OPERATOR_NAME = trimmed(process.env.NEXT_PUBLIC_OPERATOR_NAME);

/** General contact: questions, feedback, privacy requests. */
export const CONTACT_EMAIL = trimmed(process.env.NEXT_PUBLIC_CONTACT_EMAIL);

/** Copyright notices (also shown on /copyright). */
export { COPYRIGHT_EMAIL };
