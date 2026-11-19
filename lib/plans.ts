// Plans named on the landing page. There are no payments: Pro is planned, and
// "Get early access" only records interest (supabase/migrations/add_plan_interest.sql).
import { AFTER_LOGIN } from "./auth";

export const PLANS = ["free", "pro"] as const;
export type Plan = (typeof PLANS)[number];

export const isPlan = (value: unknown): value is Plan => (PLANS as readonly unknown[]).includes(value);

/** The page that records interest in a plan and says "You're on the list". */
export const earlyAccessPath = (plan: Plan) => `/early-access?plan=${plan}`;

/**
 * Where to go after logging in or signing up from a pricing button
 * (/login?plan=pro, /signup?plan=pro): Pro leads to the early-access page;
 * anything else (no plan, an unknown one) to the usual place.
 */
export const afterLoginFor = (plan: string | null | undefined) => (plan === "pro" ? earlyAccessPath("pro") : AFTER_LOGIN);
