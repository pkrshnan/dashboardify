// The painted scene behind the top of a page (docs/scenery.md). It fills the width, cropping the
// sides on a narrow screen, and fades into the page. Decoration only, so it is hidden from
// screen readers and takes no clicks.

import { memo } from "preact/compat";
import type { SceneName } from "../lib/scene";
import { ART_HEIGHT, ART_WIDTH, type Art, type Shape, sceneArt } from "../lib/scene-art";

/** Drawn again only when the scene changes, not on every tick of the clock. */
export const Scenery = memo(function Scenery(props: { scene: SceneName; tall?: boolean }) {
  const art = sceneArt(props.scene);
  return (
    <div class={`scenery${props.tall ? " tall" : ""}`} style={{ backgroundColor: art.sky[0] }}>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${ART_WIDTH} ${ART_HEIGHT}`}
        preserveAspectRatio="xMidYMid slice"
      >
        <Defs art={art} />
        <rect width={ART_WIDTH} height={ART_HEIGHT} fill="url(#scene-sky)" />
        <Sun sun={art.sun} />
        {art.shapes.map((shape, i) => (
          <Drawn key={i} shape={shape} />
        ))}
      </svg>
    </div>
  );
});

function Defs({ art }: { art: Art }) {
  return (
    <defs>
      <linearGradient id="scene-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color={art.sky[0]} />
        <stop offset="0.85" stop-color={art.sky[1]} />
      </linearGradient>
      <radialGradient id="scene-glow">
        <stop offset="0" stop-color={art.sun.color} stop-opacity="0.5" />
        <stop offset="1" stop-color={art.sun.color} stop-opacity="0" />
      </radialGradient>
      <filter id="scene-rough" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves={3} seed={4} />
        <feDisplacementMap in="SourceGraphic" scale={9} />
      </filter>
      <clipPath id="scene-horizon">
        <rect width={ART_WIDTH} height={art.sun.horizon ?? ART_HEIGHT} />
      </clipPath>
    </defs>
  );
}

function Sun({ sun }: { sun: Art["sun"] }) {
  return (
    <g clip-path="url(#scene-horizon)">
      {sun.glow > 0 && <circle cx={sun.x} cy={sun.y} r={sun.glow} fill="url(#scene-glow)" />}
      <circle cx={sun.x} cy={sun.y} r={sun.r} fill={sun.color} filter="url(#scene-rough)" />
    </g>
  );
}

function Drawn({ shape }: { shape: Shape }) {
  return (
    <path
      d={shape.d}
      fill={shape.fill ?? "none"}
      stroke={shape.stroke}
      stroke-width={shape.stroke ? (shape.width ?? 3) : undefined}
      stroke-linecap="round"
      opacity={shape.opacity}
      filter={shape.rough ? "url(#scene-rough)" : undefined}
    />
  );
}
