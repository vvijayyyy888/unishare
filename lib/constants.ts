// Shared option lists. Change them here only.

/**
 * Material types, in display order. Used by the upload form (options and
 * validation), the Browse filter, badges and the /books page.
 * Must match the materials_material_type_check constraint in the database
 * (see supabase/migrations/add_book_type.sql).
 */
export const MATERIAL_TYPES = ["Lecture", "Questions", "Projects", "Code", "Book", "Other"] as const;

export type MaterialType = (typeof MATERIAL_TYPES)[number];

export function isMaterialType(value: unknown): value is MaterialType {
  return typeof value === "string" && (MATERIAL_TYPES as readonly string[]).includes(value);
}
