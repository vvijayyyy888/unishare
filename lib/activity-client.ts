// Tells the server about something done in the browser, for the activity heatmap
// (app/api/activity). Nothing waits for it, and a failure changes nothing for the person.

export function reportActivity(kind: "view" | "upload" | "save", materialId: string) {
  void fetch("/api/activity", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, materialId }),
    keepalive: true,
  }).catch(() => {});
}

const reported = new Set<string>();

/** A material was opened: asked once a day from this tab (the server counts it once a day). */
export function reportView(viewerId: string, materialId: string) {
  const key = `${viewerId}|${new Date().toDateString()}|${materialId}`;
  if (reported.has(key)) return;
  reported.add(key);
  reportActivity("view", materialId);
}
