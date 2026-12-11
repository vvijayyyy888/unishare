import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import ActivityCard from "@/components/home/ActivityCard";
import ContinueRow from "@/components/home/ContinueRow";
import HomeCard from "@/components/home/HomeCard";
import { CARD_ROW, EmptyState, HOME_ASIDE, HOME_GRID, HOME_MAIN, HomeSection, HomeSkeleton, LoadError } from "@/components/home/HomeParts";
import TimezoneSync from "@/components/home/TimezoneSync";
import { dayInTimeZone } from "@/lib/activity";
import { getActivity } from "@/lib/activity-data";
import { courseLabel, getMyCourses, type SavedCourse } from "@/lib/courses";
import { getProfile, getRecentlySaved, getRecentUploads } from "@/lib/materials";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Home · UniShare", robots: { index: false } };

// Signed-out visitors are sent to /login?next=/home by proxy.ts.
export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeLoader />
    </Suspense>
  );
}

/** A list that can't be read says so (or is left out); the rest of the page still shows. */
function failed(err: unknown) {
  console.error("[home]", err);
  return null;
}

/**
 * Read on every request with the visitor's own Supabase session (no "use cache"),
 * so Row Level Security decides what is listed and nothing is shared between users.
 */
async function HomeLoader() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) redirect("/login?next=/home");

  const [profile, saved, uploads, courses, activity] = await Promise.all([
    getProfile(supabase, claims.sub).catch(failed),
    getRecentlySaved(supabase, 4).catch(failed),
    getRecentUploads(supabase, claims.sub, 3).catch(failed),
    getMyCourses(supabase).catch(failed),
    getActivity(supabase, claims.sub).catch((err) => {
      failed(err);
      return "unread" as const;
    }),
  ]);
  const meta = (claims.user_metadata ?? {}) as { full_name?: string; name?: string };
  const name = profile?.fullName || meta.full_name || meta.name || claims.email?.split("@")[0] || "there";

  return (
    // No activity (the migration isn't there yet): one column, as before.
    <div className={activity ? HOME_GRID : "space-y-10"}>
      <section className="pt-2">
        <h1 className="text-3xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-5xl">Wazzup! {name}</h1>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/browse" className="btn-primary px-6 py-3">
            Browse materials
          </Link>
          <Link href="/upload" className="btn-secondary px-6 py-3">
            Upload
          </Link>
        </div>
      </section>

      {activity && (
        <div className={HOME_ASIDE}>
          {activity === "unread" ? (
            <HomeSection id="home-activity" title="Activity">
              <LoadError what="your activity" />
            </HomeSection>
          ) : (
            // The card has its own title, beside the choice of how much to show.
            <>
              <ActivityCard days={activity.days} today={dayInTimeZone(new Date(), activity.timeZone)} />
              <TimezoneSync saved={activity.timeZone} />
            </>
          )}
        </div>
      )}

      <div className={activity ? `${HOME_MAIN} lg:col-start-1` : HOME_MAIN}>
        <ContinueRow userId={claims.sub} />

        <HomeSection id="home-saved" title="Recently saved">
          {!saved ? (
            <LoadError what="your Library" />
          ) : saved.length ? (
            <div className={CARD_ROW}>
              {saved.map((m) => (
                <HomeCard key={m.id} material={m} from="library" />
              ))}
            </div>
          ) : (
            <EmptyState title="Nothing saved yet" text="Save a material with its bookmark and it shows up here." href="/browse" action="Find materials" />
          )}
        </HomeSection>

        <HomeSection id="home-uploads" title="Your uploads">
          {!uploads ? (
            <LoadError what="your uploads" />
          ) : uploads.length ? (
            <div className="grid gap-3 @md:grid-cols-2 @xl:grid-cols-3">
              {uploads.map((m) => (
                <HomeCard key={m.id} material={m} from="mine" status />
              ))}
            </div>
          ) : (
            <EmptyState title="No uploads yet" text="Share your notes or slides and they show up here." href="/upload" action="Upload a material" />
          )}
        </HomeSection>

        {courses && courses.length > 0 && <Courses courses={courses} />}
      </div>
    </div>
  );
}

/** My courses, each opening Browse filtered to it. */
function Courses({ courses }: { courses: SavedCourse[] }) {
  return (
    <HomeSection id="home-courses" title="Your courses">
      <ul className="flex flex-wrap gap-2">
        {courses.map((course) => (
          <li key={course.id} className="max-w-full">
            <Link
              href={`/browse?course=${course.id}`}
              title={courseLabel(course)}
              className="block max-w-[22rem] truncate rounded-full border border-border bg-card px-3.5 py-1.5 text-sm font-medium transition-colors hover:bg-subtle"
            >
              {courseLabel(course)}
            </Link>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}
