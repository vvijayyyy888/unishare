import { createClient } from "../supabase/client";
import type { Json } from "../supabase/database.types";
import { isMindMapDoc, type MindMapDoc } from "./model";

/** The signed-in user's saved map for a material, if any (null also when the table isn't set up yet). */
export async function loadSavedMap(materialId: string, userId: string): Promise<{ doc: MindMapDoc; updatedAt: string } | null> {
  const { data, error } = await createClient()
    .from("mind_maps")
    .select("data, updated_at")
    .eq("material_id", materialId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data || !isMindMapDoc(data.data)) return null;
  return { doc: data.data, updatedAt: data.updated_at };
}

export async function saveMap(materialId: string, userId: string, doc: MindMapDoc): Promise<string> {
  const updatedAt = new Date().toISOString();
  const { error } = await createClient()
    .from("mind_maps")
    .upsert({ material_id: materialId, user_id: userId, data: doc as unknown as Json, updated_at: updatedAt });
  if (error) {
    throw new Error(
      error.code === "PGRST205" || /mind_maps/.test(error.message)
        ? "Saving needs a database update. Run supabase/migrations/harden_mind_maps.sql."
        : `Couldn't save the map: ${error.message}`,
    );
  }
  return updatedAt;
}

export async function deleteSavedMap(materialId: string, userId: string) {
  await createClient().from("mind_maps").delete().eq("material_id", materialId).eq("user_id", userId);
}
