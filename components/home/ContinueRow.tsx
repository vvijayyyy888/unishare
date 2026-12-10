"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getMaterialsByIds } from "@/lib/materials";
import { readRecent } from "@/lib/recent-materials";
import { createClient } from "@/lib/supabase/client";
import type { Material } from "@/lib/types";
import HomeCard from "./HomeCard";
import { CARD_ROW, CardRowSkeleton, HomeSection } from "./HomeParts";

const SHOWN = 4;
const noSubscription = () => () => {};

/** The materials last opened on this device. Hidden when there are none. */
export default function ContinueRow({ userId }: { userId: string }) {
  // The ids as one string: the same value until the list changes (it is read again when Home is shown again).
  const ids = useSyncExternalStore(noSubscription, () => readRecent(userId).join(","), () => "");
  const [loaded, setLoaded] = useState<{ ids: string; materials: Material[] } | null>(null);

  useEffect(() => {
    if (!ids) return;
    let active = true;
    getMaterialsByIds(createClient(), ids.split(","))
      .then((materials) => active && setLoaded({ ids, materials: materials.slice(0, SHOWN) }))
      .catch(() => active && setLoaded({ ids, materials: [] }));
    return () => {
      active = false;
    };
  }, [ids]);

  const materials = loaded && loaded.ids === ids ? loaded.materials : null;
  if (!ids || materials?.length === 0) return null;
  return (
    <HomeSection id="home-continue" title="Continue">
      {materials ? (
        <div className={CARD_ROW}>
          {materials.map((m) => (
            <HomeCard key={m.id} material={m} />
          ))}
        </div>
      ) : (
        <CardRowSkeleton count={Math.min(ids.split(",").length, SHOWN)} />
      )}
    </HomeSection>
  );
}
