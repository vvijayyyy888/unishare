/**
 * Ask the server to bring a material up to date for Browse's meaning search
 * (app/api/materials/[id]/search-embedding), after an upload or an edit. Nothing waits for it: until it is
 * done, or if it fails, the material is still found by keyword. In the browser only.
 */
export function requestSearchEmbedding(materialId: string) {
  if (typeof window === "undefined") return;
  void fetch(`/api/materials/${materialId}/search-embedding`, { method: "POST", keepalive: true }).catch((err) => {
    console.warn("[search] couldn't start updating the material for search", err);
  });
}
