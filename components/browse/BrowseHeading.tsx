"use client";

import { sessionHintScript } from "@/lib/session-hint";
import { useAuth } from "../AuthProvider";
import InlineScript from "../InlineScript";

/**
 * The top of Browse: the introduction for visitors; once signed in only the page's name and one line,
 * so the search is right there. While the session loads, the cookie decides (read before the first paint).
 */
export default function BrowseHeading({ intro }: { intro: React.ReactNode }) {
  const { auth } = useAuth();
  // Sized like the titles of Library, My uploads and Books.
  const title = (
    <section className="pb-8 pt-2 sm:pb-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Browse</h1>
      <p className="mt-3 max-w-xl text-muted sm:text-lg">See what others are studying.</p>
    </section>
  );
  if (auth.status === "signedIn") return title;
  if (auth.status === "signedOut") return intro;
  return (
    <>
      <InlineScript html={sessionHintScript} />
      <div className="[html[data-session]_&]:hidden">{intro}</div>
      <div className="hidden [html[data-session]_&]:block">{title}</div>
    </>
  );
}
