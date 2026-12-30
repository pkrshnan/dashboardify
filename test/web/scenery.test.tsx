import { describe, expect, test } from "bun:test";
import { render } from "@testing-library/preact";
import { Scenery } from "../../web/components/scenery";
import type { SceneName } from "../../web/lib/scene";
import { sceneArt } from "../../web/lib/scene-art";
import { useDom } from "./dom";

useDom();

const SCENES: SceneName[] = ["morning", "afternoon", "evening", "night"];

describe("Scenery", () => {
  test.each(SCENES)("%s is the same drawing each time, with no broken numbers", (scene) => {
    const art = sceneArt(scene);

    expect(sceneArt(scene)).toEqual(art);
    expect(art.shapes.length).toBeGreaterThan(0);
    expect(art.shapes.filter((s) => /NaN|undefined|Infinity/.test(s.d))).toEqual([]);
  });

  test("is hidden from screen readers and changes with the scene", () => {
    const { container, rerender } = render(<Scenery scene="morning" />);
    const drawing = () => container.querySelector("svg")?.innerHTML;
    const first = drawing();

    rerender(<Scenery scene="night" />);

    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(drawing()).not.toBe(first);
  });
});
