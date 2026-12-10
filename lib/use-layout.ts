"use client";

import { useSyncExternalStore } from "react";
import { isApple, isFilePaneCollapsed, sidebarMode, subscribeLayout, type SidebarMode } from "./layout-prefs";

const noSubscribe = () => () => {};

/** The server renders the default (expanded); the real state is already on <html> before paint. */
export const useSidebarMode = () => useSyncExternalStore(subscribeLayout, sidebarMode, (): SidebarMode => "expanded");

export const useFilePaneCollapsed = () => useSyncExternalStore(subscribeLayout, isFilePaneCollapsed, () => false);

/** "⌘" or "Ctrl", for shortcut hints. */
export const useModKey = () => useSyncExternalStore(noSubscribe, () => (isApple() ? "⌘" : "Ctrl"), () => "Ctrl");
export const useAltKey = () => useSyncExternalStore(noSubscribe, () => (isApple() ? "⌥" : "Alt"), () => "Alt");
