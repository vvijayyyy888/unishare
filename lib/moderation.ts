// Reporting and moderation: shared by the report dialog, the admin page and
// the server routes. No secrets here.

import type { AppealStatus, ModerationStatus, ReportReason, ReportStatus } from "./supabase/database.types";

export type { AppealStatus, ModerationStatus, ReportReason, ReportStatus };

/** Reports from this many different logged-in people hide a material automatically, pending review. */
export const AUTO_HIDE_REPORTS = 3;
/** Strikes at which an uploader's account is flagged for an admin to review. */
export const STRIKES_FOR_REVIEW = 3;
/** Reports one person (or one IP address) may send per hour. */
export const REPORTS_PER_HOUR = 10;
export const MAX_REPORT_DETAILS = 1000;
export const MAX_APPEAL_MESSAGE = 1000;
export const MAX_ADMIN_NOTE = 2000;

export const REPORT_REASONS: { id: ReportReason; label: string; hint: string }[] = [
  { id: "copyright", label: "Copyright infringement", hint: "It copies work you (or someone you represent) own the rights to." },
  { id: "wrong", label: "Wrong or misleading content", hint: "Incorrect answers, a wrong course, or a misleading title." },
  { id: "inappropriate", label: "Inappropriate content", hint: "Personal data, offensive or harmful content, or an unauthorised exam leak." },
  { id: "spam", label: "Spam", hint: "Advertising, junk files or repeated uploads." },
  { id: "other", label: "Other", hint: "Something else that breaks the rules." },
];

export const reasonLabel = (reason: ReportReason) => REPORT_REASONS.find((r) => r.id === reason)?.label ?? reason;

/** Only copyright reports can be sent without logging in (rights holders often have no account). */
export const ANONYMOUS_REASONS: ReportReason[] = ["copyright"];

/**
 * What uploaders are told about their own hidden or removed material. Generic
 * on purpose: it never says who reported it.
 */
export const MODERATION_NOTICE: Record<Exclude<ModerationStatus, "active">, { badge: string; title: string; text: string }> = {
  hidden: {
    badge: "Hidden",
    title: "Hidden while it's reviewed",
    text: "Only you can see this material for now. It was reported, and it's hidden from everyone else until a moderator reviews it.",
  },
  removed: {
    badge: "Removed",
    title: "Removed for breaking the rules",
    text: "Only you can see this material. A moderator removed it because it doesn't follow the community rules.",
  },
};

/** Reasons shown to the uploader (moderation_reason). Never the reporter's identity or words. */
export const MODERATION_REASONS = {
  autoHidden: "Several people reported this material. It's hidden until a moderator reviews it.",
  copyright: "A copyright notice was received for this material. It's hidden until a moderator reviews it.",
} as const;

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  open: "Open",
  reviewing: "Reviewing",
  actioned: "Actioned",
  dismissed: "Dismissed",
};

export const APPEAL_STATUS_LABEL: Record<AppealStatus, string> = {
  open: "Open",
  approved: "Approved",
  rejected: "Rejected",
};

/** Admin actions on a report / material / uploader, as sent to /api/admin/moderate. */
export const ADMIN_ACTIONS = [
  "dismiss",
  "hide",
  "remove",
  "restore",
  "strike",
  "block_uploads",
  "unblock_uploads",
  "mark_abusive",
  "unmark_abusive",
] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

/** A plausible email address (the server checks the same). */
export const looksLikeEmail = (s: string) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(s.trim());

/** The copyright contact shown on /copyright (set NEXT_PUBLIC_COPYRIGHT_EMAIL). */
export const COPYRIGHT_EMAIL = process.env.NEXT_PUBLIC_COPYRIGHT_EMAIL?.trim() || "";
