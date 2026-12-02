"use client";

import "./auth-dialog.css";
import Link from "next/link";
import { Suspense, useEffect, useId, useRef } from "react";
import LoginForm from "@/components/auth/LoginForm";
import Icon from "./Icon";

/**
 * The landing page's log in pop-up: one card in two halves over the dimmed page. On the left the
 * logo, a line, the log in form (email and password, Google when it is switched on, a link to
 * create an account) and the terms line; on the right an empty gradient panel, kept free for an
 * animation. A native modal <dialog>: Esc closes it, and so do the X and a click on the dimmed
 * area. The page behind is inert but not locked: it still scrolls. On phones the right half is
 * hidden and the card fills the width. AuthDialogHost loads this (with its styles and the form)
 * on the first click.
 */
export default function AuthDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // The browser puts the focus on the first thing in the dialog, which is the close button (it comes first in
    // the markup, and sits in the corner): not a field, as on a phone the keyboard would cover the card. With a
    // mouse on a wide screen the email field is made ready to type in just after.
    if (!dialog.open) dialog.showModal();
    if (!matchMedia("(max-width: 767px), (pointer: coarse)").matches) dialog.querySelector<HTMLInputElement>("input")?.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      className="lp-auth"
      aria-labelledby={titleId}
      onClose={onClose}
      // A click on the dimmed area lands on the dialog itself: its box is filled by the two halves.
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <button type="button" className="lp-auth-close" aria-label="Close" onClick={() => ref.current?.close()}>
        <Icon name="close" />
      </button>
      <div className="lp-auth-main">
        <p className="lp-auth-logo">UniShare</p>
        <h2 id={titleId} className="lp-auth-title">
          Log in to pick up where you left off
        </h2>
        <Suspense>
          <LoginForm embedded />
        </Suspense>
        <p className="lp-auth-terms">
          By continuing, you agree to our{" "}
          <Link href="/terms" className="link">
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="link">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
      <div className="lp-auth-art" aria-hidden="true" />
    </dialog>
  );
}
