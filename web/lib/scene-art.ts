// The shapes in each painted scene, as SVG path data on a 1200 × 500 canvas (docs/scenery.md).
// The "random" wobble is seeded, so a scene is the same on every load and can be tested.

import type { SceneName } from "./scene";

export const ART_WIDTH = 1200;
export const ART_HEIGHT = 500;

export interface Shape {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
  opacity?: number;
  /** Torn-paper edges; left off thin lines. */
  rough?: boolean;
}

export interface Art {
  /** The sky, top to horizon. */
  sky: [string, string];
  /** The sun or moon. The sea hides the part of it below `horizon`. */
  sun: { x: number; y: number; r: number; color: string; glow: number; horizon?: number };
  /** Back to front. */
  shapes: Shape[];
}

const PAPER = "#F1EFE8";

/** A small seeded generator (mulberry32), 0 to 1. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** x, height, width */
type Peak = [number, number, number];

/** A pointed mountain range standing on `base`. */
function peaks(base: number, tops: Peak[]): (x: number) => number {
  return (x) =>
    base -
    Math.max(0, ...tops.map(([at, h, w]) => h * Math.exp(-Math.abs(x - at) / w))) -
    7 * Math.sin(x / 31) -
    4 * Math.sin(x / 13);
}

/** Round-topped river cliffs standing on `base`. */
function pillars(base: number, tops: Peak[]): (x: number) => number {
  const height = (x: number, [at, h, w]: Peak) =>
    h * Math.max(0, 1 - Math.abs((x - at) / w) ** 3.2) ** 0.6;
  return (x) => base - Math.max(0, ...tops.map((top) => height(x, top))) - 4 * Math.sin(x / 17);
}

/** A range filled down to the bottom, with a light broken line along its top. */
function range(top: (x: number) => number, fill: string, light: string): Shape[] {
  const points: string[] = [];
  for (let x = -20; x <= ART_WIDTH + 20; x += 8) {
    points.push(`${x} ${Math.round(top(x))}`);
  }
  const edge = points.join("L");
  return [
    { d: `M-20 ${ART_HEIGHT}L${edge}V${ART_HEIGHT}z`, fill, rough: true },
    { d: `M${edge}`, stroke: light, width: 2.5, opacity: 0.45, rough: true },
  ];
}

function brush(x: number, y: number, length: number, stroke: string, opacity: number): Shape {
  return { d: `M${Math.round(x)} ${Math.round(y)}h${Math.round(length)}`, stroke, opacity };
}

function boat(x: number, y: number): Shape[] {
  return [
    { d: `M${x} ${y}q26 14 56 0l-9 15h-38z`, fill: PAPER },
    { d: `M${x + 24} ${y - 1}v-42q30 14 24 36z`, fill: PAPER },
  ];
}

function morning(): Art {
  const light = "#F3CFE4";
  return {
    sky: ["#2A2B6E", "#E58D86"],
    sun: { x: 548, y: 222, r: 44, color: "#FFC987", glow: 0 },
    shapes: [
      ...range(
        peaks(350, [
          [640, 150, 90],
          [860, 220, 120],
          [1090, 160, 100],
          [330, 90, 120],
        ]),
        "#B9789A",
        light,
      ),
      ...range(
        peaks(410, [
          [470, 120, 80],
          [760, 170, 100],
          [1010, 210, 110],
          [150, 110, 120],
        ]),
        "#8A5C9C",
        light,
      ),
      ...range(
        peaks(470, [
          [300, 90, 90],
          [620, 110, 80],
          [900, 130, 90],
          [1160, 130, 80],
        ]),
        "#523F83",
        light,
      ),
    ],
  };
}

function afternoon(): Art {
  const random = seeded(21);
  const light = "#E4FBF4";
  const glints = Array.from({ length: 24 }, () =>
    brush(560 + random() * 160, 424 + random() * 60, 12 + random() * 36, "#FFE07A", 0.75),
  );
  const ripples = Array.from({ length: 24 }, () =>
    brush(random() * 1050, 426 + random() * 60, 60 + random() * 150, light, 0.15 + random() * 0.3),
  );
  return {
    sky: ["#0F5796", "#58C0CB"],
    sun: { x: 640, y: 96, r: 40, color: "#FFE07A", glow: 260 },
    shapes: [
      ...range(
        pillars(400, [
          [120, 90, 46],
          [290, 150, 40],
          [430, 80, 52],
          [760, 130, 44],
          [890, 215, 40],
          [1090, 190, 46],
        ]),
        "#55A9C0",
        light,
      ),
      ...range(
        pillars(414, [
          [60, 60, 60],
          [210, 185, 38],
          [345, 95, 44],
          [830, 110, 46],
          [990, 265, 44],
          [1160, 215, 42],
        ]),
        "#3A9A86",
        light,
      ),
      { d: `M0 414H${ART_WIDTH}V${ART_HEIGHT}H0z`, fill: "#4DB6C4" },
      ...ripples,
      ...glints,
      ...boat(610, 448),
      { d: "M470 230q7-7 13 0q6-7 13 0M510 212q7-7 13 0q6-7 13 0", stroke: light, width: 2 },
    ],
  };
}

function evening(): Art {
  const random = seeded(22);
  const light = "#FFD6C6";
  const waves: Shape[] = [];
  for (let row = 0; row < 8; row++) {
    for (let x = -20 + (row % 2) * 23; x < ART_WIDTH + 20; x += 46) {
      if (random() < 0.8) {
        const d = `M${x} ${354 + row * 19}a23 14 0 0 1 46 0m-36 0a13 8 0 0 1 26 0`;
        waves.push({ d, stroke: light, width: 1.6, opacity: 0.5 - row * 0.03 });
      }
    }
  }
  const glints = Array.from({ length: 9 }, (_, i) =>
    brush(630 + i * 5, 340 + i * 11, 120 - i * 10, "#FFD27D", 0.75),
  );
  return {
    sky: ["#2B1F68", "#F0805F"],
    sun: { x: 690, y: 324, r: 76, color: "#FFD27D", glow: 0, horizon: 330 },
    shapes: [
      { d: "M380 330q45-54 75-38t75 38z", fill: light, opacity: 0.35, rough: true },
      { d: "M900 330q57-44 95-31t95 31z", fill: light, opacity: 0.35, rough: true },
      { d: `M0 330H${ART_WIDTH}V${ART_HEIGHT}H0z`, fill: "#5F4291" },
      ...waves,
      ...glints,
      ...boat(500, 392),
      { d: "M1118 500l8-166h22l8 166z", fill: PAPER },
      { d: "M1121.500 432l2-42h27l2 42z", fill: "#FFB77A" },
      { d: "M1126 332v-20h22v20zM1122 312l15-16 15 16z", fill: "#FFC77A" },
    ],
  };
}

function night(): Art {
  const random = seeded(23);
  const light = "#C0CCFF";
  const stars = Array.from({ length: 60 }, (): Shape => {
    const [x, y] = [Math.round(random() * ART_WIDTH), Math.round(20 + random() * 260)];
    return { d: `M${x} ${y}h2v2h-2z`, fill: PAPER, opacity: 0.4 + random() * 0.6 };
  });
  return {
    sky: ["#0A1342", "#33459A"],
    sun: { x: 620, y: 150, r: 36, color: "#FFF0C4", glow: 130 },
    shapes: [
      ...stars,
      ...range(
        peaks(400, [
          [250, 90, 150],
          [800, 130, 170],
          [1120, 90, 120],
        ]),
        "#33458F",
        light,
      ),
      ...range(
        peaks(450, [
          [480, 80, 130],
          [980, 110, 150],
          [60, 80, 120],
        ]),
        "#22306F",
        light,
      ),
      { d: "M1086 500v-42h54v42z", fill: "#0C1014", stroke: PAPER, width: 2 },
      { d: "M1074 460q24-8 39-30 15 22 39 30z", fill: PAPER },
      { d: "M1106 500v-24h15v24z", fill: "#FFC77A" },
    ],
  };
}

const ART: Record<SceneName, () => Art> = { morning, afternoon, evening, night };

export function sceneArt(scene: SceneName): Art {
  return ART[scene]();
}
