"use client";

import { useSyncExternalStore } from "react";
import { isApple, isFilePaneCollapsed, isSidebarOpen, subscribeLayout } from "./layout-prefs";

const noSubscribe = () => () => {};

/** The server renders the default (open); the real state is already on <html> before paint. */
export const useSidebarOpen = () => useSyncExternalStore(subscribeLayout, isSidebarOpen, () => true);

export const useFilePaneCollapsed = () => useSyncExternalStore(subscribeLayout, isFilePaneCollapsed, () => false);

/** "⌘" or "Ctrl", for shortcut hints. */
export const useModKey = () => useSyncExternalStore(noSubscribe, () => (isApple() ? "⌘" : "Ctrl"), () => "Ctrl");
export const useAltKey = () => useSyncExternalStore(noSubscribe, () => (isApple() ? "⌥" : "Alt"), () => "Alt");
