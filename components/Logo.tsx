import { useId } from "react";
import { CAP_VIEWBOX, CapShapes } from "./logo/cap";
import LogoMotion from "./logo/LogoMotion";
import Wordmark from "./logo/Wordmark";

const SIZES = { inherit: "", xs: "text-xs", md: "text-lg", lg: "text-xl", xl: "text-2xl" } as const;

export type LogoSize = keyof typeof SIZES;

/**
 * The logo, in the colour of the text around it (app/globals.css: .us-logo).
 * - "mark": the cap alone, still.
 * - "wordmark": the cap beside the name. The name melts into a cap and back once when a visit starts,
 *   and again on hover or keyboard focus.
 * - "hero": the name alone, melting into the cap and back for as long as it is on screen.
 * The name takes the font chosen in Settings (or the logo style's). With reduced motion nothing moves,
 * and "hero" is drawn as the cap beside the name. `animate={false}` never moves. The size follows the
 * text size, which `size` sets ("inherit" takes it from around the logo); "hero" sizes itself.
 */
export default function Logo({
  variant = "wordmark",
  size = "lg",
  animate = true,
  className = "",
}: {
  variant?: "mark" | "wordmark" | "hero";
  size?: LogoSize;
  animate?: boolean;
  className?: string;
}) {
  const id = `us-melt-${useId().replace(/\W/g, "")}`;
  const classes = `us-logo us-${variant} ${variant === "hero" ? "" : SIZES[size]} ${className}`;
  const cap = (
    <svg viewBox={CAP_VIEWBOX} className="us-cap" aria-hidden="true" focusable="false">
      <CapShapes />
    </svg>
  );
  if (variant === "mark") {
    return (
      <span role="img" aria-label="UniShare" className={classes}>
        {cap}
      </span>
    );
  }
  return (
    <LogoMotion variant={variant} animate={animate} className={classes}>
      {cap}
      <Wordmark id={animate ? id : null} loop={variant === "hero"} />
    </LogoMotion>
  );
}
