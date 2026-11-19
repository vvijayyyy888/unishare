import { landing, tourSamples as S } from "@/lib/landing";
import { abs, pm } from "./geometry";
import { GLYPH, Glyph, Ring, Swap } from "./parts";
import Pointer, { DRAG_EASE } from "./Pointer";
import SceneChrome from "./SceneChrome";
import type { SceneProps } from "./timeline";

export const librarySpec = { duration: 7600, steps: [0, 0.25, 0.6] };

const FOLDER_ROW = 3;
const FOLDERS_Y = 4;
const CARD = { x: 19.6, y: 4, w: 17.5, h: 9.2 };
const GRAB = 0.28;
const DROP = 0.47;

/** Save a material, drag it into a folder (its count goes up), then open the folder. */
export default function LibraryScene({ t, labels }: SceneProps) {
  const l = S.library;
  const target = { x: 1.3 + 15.5 / 2, y: FOLDERS_Y + FOLDER_ROW / 2 };
  const dx = target.x - (CARD.x + CARD.w / 2);
  const dy = target.y - (CARD.y + CARD.h / 2);
  return (
    <SceneChrome
      t={t}
      address={landing.motion.scenes.library.address}
      active="library"
      labels={labels}
      top={<span className="sc-h">{l.title}</span>}
      overlay={
        <Pointer
          t={t}
          path={[
            [0.02, pm(28, 22)],
            [0.1, "save-btn", true],
            [GRAB, "card", true],
            [DROP, "folder-0", false, true],
            [0.62, "folder-0@0.3,0.5", true],
            [0.78, pm(30, 25)],
          ]}
        />
      }
    >
      <ul style={abs(1.3, FOLDERS_Y, 15.5)} className="space-y-[0.4em]">
        {l.folders.map((folder, i) => (
          <li
            key={folder.name}
            className="sc-card flex items-center gap-[0.6em] px-[0.8em]"
            style={{ height: `${FOLDER_ROW - 0.4}em`, ...(i === 0 ? t.play(["sc-bounce", DROP + 0.01, 350]) : {}) }}
            {...(i === 0 ? { "data-t": "folder-0" } : {})}
          >
            <Glyph d={GLYPH.folder} />
            <span className="sc-sm flex-1 font-medium">{folder.name}</span>
            <span className="sc-pill">{i === 0 ? <Swap t={t} at={DROP + 0.02} from={folder.count} to={folder.count + 1} /> : folder.count}</span>
            {i === 0 && <Ring t={t} at={0.62} />}
          </li>
        ))}
      </ul>

      {/* The material: saved, then dragged into the folder. */}
      <article
        className="sc-card p-[0.9em]"
        data-t="card"
        style={{
          ...abs(CARD.x, CARD.y, CARD.w, CARD.h),
          ["--dx" as string]: `${dx}em`,
          ["--dy" as string]: `${dy}em`,
          ...t.play(["sc-move-out", GRAB, t.ms(DROP - GRAB), DRAG_EASE]),
        }}
      >
        <div className="flex items-center justify-between">
          <span className="sc-pill">{S.browse.cards[0].type}</span>
          <span className="sc-pill" data-t="save-btn">
            <Swap
              t={t}
              at={0.11}
              from={
                <span className="inline-flex items-center gap-[0.3em]">
                  <Glyph d={GLYPH.bookmark} />
                  {l.save}
                </span>
              }
              to={
                <span className="inline-flex items-center gap-[0.3em] font-semibold">
                  <Glyph d={GLYPH.bookmark} className="fill-current" />
                  {l.saved}
                </span>
              }
            />
          </span>
        </div>
        <p className="sc-sm mt-[0.7em] font-semibold">{S.material}</p>
        <p className="sc-xs sc-muted mt-[0.2em]">{S.course}</p>
      </article>

      {/* The folder, opened */}
      <div className="sc-card p-[0.9em]" style={{ ...abs(CARD.x, CARD.y, CARD.w), ...t.play(["sc-up", 0.63, 350]) }}>
        <p className="sc-sm flex items-center gap-[0.5em] font-semibold">
          <Glyph d={GLYPH.folder} />
          {l.folders[0].name}
        </p>
        <ul className="mt-[0.6em] space-y-[0.4em]">
          {[...l.inFolder, S.material].map((title, i) => (
            <li key={title} className="sc-card relative flex items-center gap-[0.5em] px-[0.7em] py-[0.45em]" style={t.play(["sc-up", 0.65 + i * 0.02, 300])}>
              <Glyph d={GLYPH.file} className="sc-muted" />
              <span className="sc-xs flex-1">{title}</span>
              {i === l.inFolder.length && <Ring t={t} at={0.72} />}
            </li>
          ))}
        </ul>
      </div>
    </SceneChrome>
  );
}
