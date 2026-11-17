"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "./supabase/client";

// The signed-in user's moderation flags (admin, uploads blocked, strikes), read
// once per page session through the my_account_status() function. The flags
// themselves live in columns clients can't read or write; only the server
// (service role) or the SQL Editor changes them.

export interface AccountStatus {
  isAdmin: boolean;
  uploadsBlocked: boolean;
  strikes: number;
}

const NONE: AccountStatus = { isAdmin: false, uploadsBlocked: false, strikes: 0 };

let status: AccountStatus | null = null;
let forUser: string | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

async function load(userId: string) {
  const { data, error } = await createClient().rpc("my_account_status");
  // Before add_moderation.sql the function doesn't exist: treat as a normal account.
  const row = error ? null : data?.[0];
  status = row ? { isAdmin: !!row.is_admin, uploadsBlocked: !!row.uploads_blocked, strikes: row.upload_strikes ?? 0 } : NONE;
  forUser = userId;
  listeners.forEach((l) => l());
}

export function refreshAccountStatus(userId: string) {
  loading = load(userId);
  return loading;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The signed-in user's flags; null while loading or when signed out. */
export function useAccountStatus(userId: string | null): AccountStatus | null {
  useEffect(() => {
    if (!userId) return;
    if (forUser !== userId || !loading) void refreshAccountStatus(userId);
  }, [userId]);
  return useSyncExternalStore(
    subscribe,
    () => (userId && forUser === userId ? status : null),
    () => null,
  );
}
