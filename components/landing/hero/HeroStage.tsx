import "../scenes/scenes.css";
import "./hero.css";
import { landing } from "@/lib/landing";
import { frozen } from "../scenes/timeline-core";
import HeroPlayer from "./HeroPlayer";
import { CHAPTERS, chapterTimeline } from "./story";

/**
 * The hero's animated story (sample content). The server draws a complete first
 * frame, so the stage looks right and keeps its size before any JavaScript runs,
 * and a still of the last chapter (the summary and the quiz result) that shows
 * instead with reduced motion. HeroPlayer adds the controls and, once the page is
 * idle, the animation.
 */
export default function HeroStage() {
  const story = landing.hero.story;
  const last = CHAPTERS.length - 1;
  const First = CHAPTERS[0].Component;
  const Last = CHAPTERS[last].Component;
  return (
    <HeroPlayer
      story={story}
      frames={
        <>
          <div className="hs-first">
            <First t={frozen(chapterTimeline(story, 0), 0)} story={story} />
          </div>
          <div className="hs-still">
            <Last t={frozen(chapterTimeline(story, last), story.stillAt / story.chapters[last].ms)} story={story} loop={false} />
          </div>
        </>
      }
    />
  );
}
