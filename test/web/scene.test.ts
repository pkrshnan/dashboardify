import { describe, expect, test } from "bun:test";
import { CATEGORY, HEALTH, STATUS } from "../../web/lib/colors";
import { type SceneName, sceneAt, sceneColors } from "../../web/lib/scene";

const SCENES: SceneName[] = ["morning", "afternoon", "evening", "night"];
const LINK = "#8AB4FF";

/** WCAG contrast between two hex colours. */
function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe("scene", () => {
  test("follows the time of day, and night runs past midnight", () => {
    const at = (hour: number, minute = 0) => sceneAt(hour * 60 + minute);

    expect([at(5), at(11, 59)]).toEqual(["morning", "morning"]);
    expect([at(12), at(16, 59)]).toEqual(["afternoon", "afternoon"]);
    expect([at(17), at(20, 59)]).toEqual(["evening", "evening"]);
    expect([at(21), at(0), at(4, 59)]).toEqual(["night", "night", "night"]);
  });

  test.each(SCENES)("%s: every text colour is readable on the page and on panels", (scene) => {
    const colors = sceneColors(scene);

    for (const text of [colors.text, colors.text2, colors.text3, colors.accent]) {
      for (const under of [colors.bg, colors.fill]) {
        expect(contrast(text, under)).toBeGreaterThanOrEqual(4.5);
      }
    }
    // The selected segment holds primary text, and the main button dark text on the accent.
    expect(contrast(colors.text, colors.control)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.bg, colors.accent)).toBeGreaterThanOrEqual(4.5);
  });

  test.each(SCENES)("%s: status colours stay readable on panels", (scene) => {
    const { fill, bg } = sceneColors(scene);

    for (const status of [...Object.values(STATUS), LINK]) {
      expect([status, bg, contrast(status, bg) >= 4.5]).toEqual([status, bg, true]);
      expect([status, fill, contrast(status, fill) >= 4.5]).toEqual([status, fill, true]);
    }
  });
  test.each(SCENES)("%s: calendar and health colours stand out as lines and fills", (scene) => {
    const { fill } = sceneColors(scene);

    const faint = Object.values({ ...CATEGORY, ...HEALTH }).filter((c) => contrast(c, fill) < 3);

    expect(faint).toEqual([]);
  });
});
