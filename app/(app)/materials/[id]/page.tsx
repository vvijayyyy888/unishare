import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import MaterialDetail, { MaterialDetailSkeleton } from "@/components/MaterialDetail";
import { getMaterial, getMaterialFiles, materialFileUrl } from "@/lib/materials";
import { createClient } from "@/lib/supabase/server";

export default function MaterialPage({ params }: PageProps<"/materials/[id]">) {
  return (
    <Suspense fallback={<MaterialDetailSkeleton />}>
      {params.then(({ id }) => (
        <MaterialLoader id={id} />
      ))}
    </Suspense>
  );
}

/**
 * Read on every request with the visitor's own Supabase session (no "use cache"),
 * so a deleted material disappears at once and nothing is shared between users.
 * Reading cookies makes this dynamic; the Suspense boundary above streams it in.
 */
async function MaterialLoader({ id }: { id: string }) {
  await connection();
  const supabase = await createClient();
  // Row Level Security returns nothing for someone else's private material, so it is "not found".
  const material = await getMaterial(supabase, id);
  if (!material) notFound();
  const files = await getMaterialFiles(supabase, material.id);
  return <MaterialDetail material={material} downloadUrl={materialFileUrl(material.id)} files={files} />;
}
