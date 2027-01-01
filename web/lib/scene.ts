export type SceneName = "morning" | "afternoon" | "evening" | "night";

export interface SceneColors {
  bg: string;
  text: string;
  text2: string;
  text3: string;
  panel: string;
  fill: string;
  line2: string;
  line3: string;
  control: string;
  accent: string;
  side: string;
  pine: string;
}

const STARTS: [number, SceneName][] = [
  [5 * 60, "morning"],
  [12 * 60, "afternoon"],
  [17 * 60, "evening"],
  [21 * 60, "night"],
];

export function sceneAt(minutes: number): SceneName {
  const started = STARTS.filter(([from]) => from <= minutes);
  return started.at(-1)?.[1] ?? "night";
}

const TEXT = "#FDF6EA";

const BASE: Record<SceneName, { ground: string; light: string; accent: string; pine: string }> = {
  morning: { ground: "#241D40", light: "#F3CFE4", accent: "#FFC38A", pine: "#F0B3CF" },
  afternoon: { ground: "#0E3442", light: "#E4FBF4", accent: "#FFD968", pine: "#A9EFB4" },
  evening: { ground: "#261A3C", light: "#FFD6C6", accent: "#FFB77A", pine: "#FFCFAE" },
  night: { ground: "#0E1539", light: "#C0CCFF", accent: "#FFD98F", pine: "#9DB8FF" },
};

export function sceneColors(scene: SceneName): SceneColors {
  const { ground, light, accent, pine } = BASE[scene];
  return {
    bg: ground,
    text: TEXT,
    text2: mix(light, ground, 0.16),
    text3: mix(light, ground, 0.26),
    panel: mix(ground, light, 0.1),
    fill: mix(ground, light, 0.07),
    line2: mix(ground, light, 0.16),
    line3: mix(ground, light, 0.24),
    control: mix(ground, light, 0.3),
    accent,
    side: mix(ground, "#000000", 0.25),
    pine,
  };
}

export function showScene(scene: SceneName, root: HTMLElement = document.documentElement): void {
  root.dataset.scene = scene;
  for (const [name, value] of Object.entries(sceneColors(scene))) {
    root.style.setProperty(cssName(name), value);
  }
}

function cssName(name: string): string {
  return `--${name.replace(/(\d)$/, "-$1")}`;
}

export function mix(from: string, to: string, amount: number): string {
  const end = channels(to);
  const mixed = channels(from).map((c, i) => Math.round(c + ((end[i] ?? c) - c) * amount));
  return `#${mixed.map((c) => c.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function channels(hex: string): number[] {
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
}
