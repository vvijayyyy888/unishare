"use client";

// Text size, font and logo style in the browser: the state is the data-text-size / data-font /
// data-logo-style attributes on <html> (set before the first paint by appearanceScript in
// lib/settings.ts), remembered in localStorage. React components read them with useTextSize() /
// useFont() / useLogoStyle(). The theme has its own store (components/ThemeProvider.tsx).

import { useSyncExternalStore } from "react";
import {
  DEFAULT_FONT,
  DEFAULT_LOGO_STYLE,
  DEFAULT_TEXT_SIZE,
  FONT_KEY,
  isFont,
  isLogoStyle,
  isTextSize,
  LOGO_STYLE_KEY,
  TEXT_SIZE_KEY,
  type FontId,
  type LogoStyle,
  type TextSize,
} from "./settings";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked (private mode, a strict setting): the choice lasts for this page only.
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function getTextSize(): TextSize {
  const value = document.documentElement.dataset.textSize;
  return isTextSize(value) ? value : DEFAULT_TEXT_SIZE;
}

export function getFont(): FontId {
  const value = document.documentElement.dataset.font;
  return isFont(value) ? value : DEFAULT_FONT;
}

export function getLogoStyle(): LogoStyle {
  const value = document.documentElement.dataset.logoStyle;
  return isLogoStyle(value) ? value : DEFAULT_LOGO_STYLE;
}

function applyTextSize(size: TextSize) {
  const root = document.documentElement;
  if (size === DEFAULT_TEXT_SIZE) delete root.dataset.textSize;
  else root.dataset.textSize = size;
}

function applyFont(font: FontId) {
  const root = document.documentElement;
  if (font === DEFAULT_FONT) delete root.dataset.font;
  else root.dataset.font = font;
}

function applyLogoStyle(style: LogoStyle) {
  const root = document.documentElement;
  if (style === DEFAULT_LOGO_STYLE) delete root.dataset.logoStyle;
  else root.dataset.logoStyle = style;
}

export function setTextSize(size: TextSize) {
  applyTextSize(size);
  write(TEXT_SIZE_KEY, size);
  notify();
}

export function setFont(font: FontId) {
  applyFont(font);
  write(FONT_KEY, font);
  notify();
}

export function setLogoStyle(style: LogoStyle) {
  applyLogoStyle(style);
  write(LOGO_STYLE_KEY, style);
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed them: follow.
  const onStorage = (e: StorageEvent) => {
    if (e.key === TEXT_SIZE_KEY) {
      const value = read(TEXT_SIZE_KEY);
      applyTextSize(isTextSize(value) ? value : DEFAULT_TEXT_SIZE);
      listener();
    } else if (e.key === FONT_KEY) {
      const value = read(FONT_KEY);
      applyFont(isFont(value) ? value : DEFAULT_FONT);
      listener();
    } else if (e.key === LOGO_STYLE_KEY) {
      const value = read(LOGO_STYLE_KEY);
      applyLogoStyle(isLogoStyle(value) ? value : DEFAULT_LOGO_STYLE);
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The server renders the defaults; the saved values are already on <html> before the first paint. */
export const useTextSize = () => useSyncExternalStore(subscribe, getTextSize, () => DEFAULT_TEXT_SIZE);
export const useFont = () => useSyncExternalStore(subscribe, getFont, () => DEFAULT_FONT);
export const useLogoStyle = () => useSyncExternalStore(subscribe, getLogoStyle, () => DEFAULT_LOGO_STYLE);

// ---- "Saved": where the last change was kept, for the small confirmation in Settings ----

export type SavedWhere = "device" | "account" | "error";
const savedListeners = new Set<(where: SavedWhere) => void>();

export function announceSaved(where: SavedWhere) {
  savedListeners.forEach((l) => l(where));
}

export function onSaved(listener: (where: SavedWhere) => void) {
  savedListeners.add(listener);
  return () => {
    savedListeners.delete(listener);
  };
}
