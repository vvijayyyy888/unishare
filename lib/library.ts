"use client";

import { useEffect, useSyncExternalStore } from "react";
import { reportActivity } from "./activity-client";
import { createClient } from "./supabase/client";

// The signed-in user's Library: their folders and saved materials (references,
// not copies), kept in one store so every Save button, the Library page and My
// uploads stay in step. Loaded once per page session; changes update the store
// straight away and are written to the database (add_library.sql), where Row
// Level Security keeps everything private to its owner.

export interface LibraryFolder {
  id: string;
  name: string;
  /** Null for a top-level folder; folders go one level deep. */
  parentId: string | null;
  createdAt: string;
}

export interface LibraryItem {
  id: string;
  materialId: string;
  /** Null: saved, but not in a folder. */
  folderId: string | null;
  createdAt: string;
}

export interface LibraryState {
  userId: string | null;
  status: "idle" | "loading" | "ready" | "missing" | "error";
  folders: LibraryFolder[];
  items: LibraryItem[];
  error?: string;
}

const EMPTY: LibraryState = { userId: null, status: "idle", folders: [], items: [] };
let state: LibraryState = EMPTY;
let loadingFor: string | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<LibraryState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

const MIGRATION = "The Library needs a database update. Run supabase/migrations/add_library.sql in the Supabase SQL Editor.";

/** A database error in words the student can act on. */
function problem(error: { code?: string; message: string }): string {
  if (/library_|schema cache|does not exist|could not find/i.test(error.message) && error.code !== "23514") return MIGRATION;
  if (error.code === "23505") return "You already have a folder with that name here.";
  // Messages raised by the database's own checks (folder depth, limits) are written for people.
  if (error.code === "23514" && !/violates check constraint/i.test(error.message)) return error.message;
  if (error.code === "23514") return "That name is too long (80 characters at most).";
  if (/row-level security|permission/i.test(error.message)) return "That isn't allowed. Try reloading the page.";
  return "Something went wrong. Please try again.";
}

export async function loadLibrary(userId: string) {
  loadingFor = userId;
  if (state.userId !== userId) set({ ...EMPTY, userId, status: "loading" });
  const supabase = createClient();
  const [folders, items] = await Promise.all([
    supabase.from("library_folders").select("id, name, parent_id, created_at").order("name"),
    supabase.from("library_items").select("id, material_id, folder_id, created_at").order("created_at", { ascending: false }),
  ]);
  if (loadingFor !== userId) return; // signed out or switched account meanwhile
  const error = folders.error ?? items.error;
  if (error) {
    const missing = problem(error) === MIGRATION;
    if (!missing) console.error("[library] couldn't load", error);
    set({ status: missing ? "missing" : "error", error: missing ? MIGRATION : "Couldn't load your Library. Please reload the page." });
    return;
  }
  set({
    status: "ready",
    error: undefined,
    folders: (folders.data ?? []).map((f) => ({ id: f.id, name: f.name, parentId: f.parent_id, createdAt: f.created_at })),
    items: (items.data ?? []).map((i) => ({ id: i.id, materialId: i.material_id, folderId: i.folder_id, createdAt: i.created_at })),
  });
}

/** The signed-in user's Library (empty and idle when signed out). */
export function useLibrary(userId: string | null): LibraryState {
  useEffect(() => {
    if (userId && (state.userId !== userId || state.status === "idle")) void loadLibrary(userId);
  }, [userId]);
  const snapshot = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => state,
    () => EMPTY,
  );
  return userId && snapshot.userId === userId ? snapshot : EMPTY;
}

export const savedItem = (s: LibraryState, materialId: string) => s.items.find((i) => i.materialId === materialId);

/** Folders in display order: each top-level folder (A–Z) followed by its subfolders (A–Z). */
export function folderTree(folders: LibraryFolder[]): { folder: LibraryFolder; depth: 0 | 1 }[] {
  const byName = (a: LibraryFolder, b: LibraryFolder) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  const out: { folder: LibraryFolder; depth: 0 | 1 }[] = [];
  for (const top of folders.filter((f) => !f.parentId).sort(byName)) {
    out.push({ folder: top, depth: 0 });
    for (const sub of folders.filter((f) => f.parentId === top.id).sort(byName)) out.push({ folder: sub, depth: 1 });
  }
  return out;
}

/** "Semester 1 › Week 2" */
export function folderPath(folders: LibraryFolder[], folderId: string | null): string {
  const folder = folders.find((f) => f.id === folderId);
  if (!folder) return "";
  const parent = folders.find((f) => f.id === folder.parentId);
  return parent ? `${parent.name} › ${folder.name}` : folder.name;
}

// ---- Changes (each returns an error message, or null when it worked) ----

/** Save a material, or move it if it's already saved. `folderId` null: no folder. */
export async function saveToLibrary(materialId: string, folderId: string | null): Promise<string | null> {
  const supabase = createClient();
  const existing = savedItem(state, materialId);
  if (existing) {
    const { error } = await supabase.from("library_items").update({ folder_id: folderId }).eq("id", existing.id);
    if (error) return problem(error);
    set({ items: state.items.map((i) => (i.id === existing.id ? { ...i, folderId } : i)) });
    return null;
  }
  const { data, error } = await supabase
    .from("library_items")
    .insert({ material_id: materialId, folder_id: folderId })
    .select("id, material_id, folder_id, created_at")
    .single();
  if (error) {
    // Saved meanwhile (another tab): reload and move it instead.
    if (error.code === "23505" && state.userId) {
      await loadLibrary(state.userId);
      return savedItem(state, materialId) ? saveToLibrary(materialId, folderId) : problem(error);
    }
    return problem(error);
  }
  set({ items: [{ id: data.id, materialId: data.material_id, folderId: data.folder_id, createdAt: data.created_at }, ...state.items] });
  reportActivity("save", materialId);
  return null;
}

export async function removeFromLibrary(materialId: string): Promise<string | null> {
  const existing = savedItem(state, materialId);
  if (!existing) return null;
  const { error } = await createClient().from("library_items").delete().eq("id", existing.id);
  if (error) return problem(error);
  set({ items: state.items.filter((i) => i.id !== existing.id) });
  return null;
}

export async function createFolder(name: string, parentId: string | null): Promise<{ folder?: LibraryFolder; error?: string }> {
  const { data, error } = await createClient()
    .from("library_folders")
    .insert({ name: name.trim(), parent_id: parentId })
    .select("id, name, parent_id, created_at")
    .single();
  if (error) return { error: problem(error) };
  const folder = { id: data.id, name: data.name, parentId: data.parent_id, createdAt: data.created_at };
  set({ folders: [...state.folders, folder] });
  return { folder };
}

export async function renameFolder(id: string, name: string): Promise<string | null> {
  const { data, error } = await createClient().from("library_folders").update({ name: name.trim() }).eq("id", id).select("name").single();
  if (error) return problem(error);
  set({ folders: state.folders.map((f) => (f.id === id ? { ...f, name: data.name } : f)) });
  return null;
}

/** Delete a folder and its subfolders; their materials stay saved, outside any folder. */
export async function deleteFolder(id: string): Promise<string | null> {
  const { error } = await createClient().from("library_folders").delete().eq("id", id);
  if (error) return problem(error);
  const gone = new Set([id, ...state.folders.filter((f) => f.parentId === id).map((f) => f.id)]);
  set({
    folders: state.folders.filter((f) => !gone.has(f.id)),
    items: state.items.map((i) => (i.folderId && gone.has(i.folderId) ? { ...i, folderId: null } : i)),
  });
  return null;
}
