/**
 * Ask the server to prepare a long material for the tutor's search (app/api/materials/[id]/search-index). Nothing
 * waits for it: until it is done, or if it fails, the tutor reads the material as before.
 */
export function requestIndexing(materialId: string) {
  void fetch(`/api/materials/${materialId}/search-index`, { method: "POST", keepalive: true }).catch((err) => {
    console.warn("[upload] couldn't start preparing the material for the tutor", err);
  });
}
