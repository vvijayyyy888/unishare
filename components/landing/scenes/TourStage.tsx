"use client";

import { lazy, Suspense, useEffect, useRef, useState } from "react";

// The tour's code (every scene and its styles) is a separate chunk, fetched only
// when the section comes near the viewport.
const Tour = lazy(() => import("./Tour"));

/**
 * Shows the placeholder (rendered on the server, passed in) until the section is
 * near, then loads the interactive tour in its place. The placeholder has the
 * tour's exact layout, so nothing moves when it's replaced.
 */
export default function TourStage({ skeleton }: { skeleton: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} data-tour-stage="">
      {near ? (
        <Suspense fallback={skeleton}>
          <Tour />
        </Suspense>
      ) : (
        skeleton
      )}
    </div>
  );
}
