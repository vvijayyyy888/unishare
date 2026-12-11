import { CapShapes } from "./cap";

// The name, and the 8 second cycle it can run: the name melts into the cap, the cap holds, and melts
// back. SVG animation (SMIL), started and paused by LogoMotion; nothing moves until then.

const KEY_TIMES = "0;0.18;0.33;0.37;0.52;0.66;0.80;0.84;1";

/** `id` names the melt's filter; without one this is the name alone, which never moves. */
export default function Wordmark({ id, loop }: { id: string | null; loop: boolean }) {
  const timing = { dur: "8s", begin: "indefinite", repeatCount: loop ? "indefinite" : "1" } as const;
  return (
    <svg data-logo-word="" viewBox="29 55 342 90" className="us-word" aria-hidden="true" focusable="false">
      {id && (
        <filter id={id} x="-20%" y="-40%" width="140%" height="180%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="0.01">
            <animate attributeName="stdDeviation" keyTimes={KEY_TIMES} values="0.01;0.01;7;7;0.01;0.01;7;7;0.01" {...timing} />
          </feGaussianBlur>
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -6" />
        </filter>
      )}
      <g>
        {/* The filter is on only while something is melting, so the name and the cap are crisp when still. */}
        {id && <animate attributeName="filter" calcMode="discrete" keyTimes="0;0.18;0.52;0.66" values={`none;url(#${id});none;url(#${id})`} {...timing} />}
        <g>
          {id && <animate attributeName="opacity" keyTimes={KEY_TIMES} values="1;1;1;0;0;0;0;1;1" {...timing} />}
          {/* Fitted to 330 units whatever the font (LogoMotion picks the size; textLength takes up the rest).
              A thin stroke firms the letters up for the melt without closing their openings. */}
          <text data-logo-text="" x="35" y="124" fontSize="68" textLength="330" lengthAdjust="spacing" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" paintOrder="stroke">
            UniShare
          </text>
        </g>
        {id && (
          <g opacity="0">
            <animate attributeName="opacity" keyTimes={KEY_TIMES} values="0;0;0;1;1;1;1;0;0" {...timing} />
            <CapShapes />
          </g>
        )}
      </g>
    </svg>
  );
}
