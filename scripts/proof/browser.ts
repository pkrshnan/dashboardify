// Drives Firefox (or Chrome, through PROOF_BROWSER) over the demo for `bun run proof`.

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import type { Demo } from "./demo";
import type { Step } from "./plan";

/** The sizes the pages are designed at (docs/design/README.md). */
export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
};

export type Viewport = keyof typeof VIEWPORTS;

export interface Shot {
  page: string;
  viewport: Viewport;
  steps: Step[];
  video: boolean;
  full: boolean;
  file: string;
}

/** Long enough to read each state in a GIF. */
const PAUSE_MS = 800;

export function openBrowser(): Promise<Browser> {
  const path = process.env.PROOF_BROWSER ?? Bun.which("firefox");
  if (!path) {
    throw new Error("Needs Firefox, or PROOF_BROWSER set to the path of a Firefox or Chrome");
  }
  const browser = /chrom/i.test(path) ? "chrome" : "firefox";
  return puppeteer.launch({ browser, executablePath: path, headless: true });
}

export async function shoot(browser: Browser, demo: Demo, shot: Shot): Promise<void> {
  const page = await browser.newPage();
  try {
    await page.setViewport({ ...VIEWPORTS[shot.viewport], deviceScaleFactor: shot.video ? 1 : 2 });
    await page.goto(`${demo.url}/#token=${demo.token}`);
    await page.waitForSelector(".frame");
    await page.evaluate(
      (hash) => {
        window.location.hash = hash;
      },
      `#/${shot.page.replace(/^[#/]+/, "")}`,
    );
    await settle(page);
    if (shot.video) {
      await record(page, shot);
      return;
    }
    await runSteps(page, shot.steps, 0);
    await settle(page);
    await writeFile(shot.file, await page.screenshot({ fullPage: shot.full }));
  } finally {
    await page.close();
  }
}

/** Waits for the page's requests, its font and its drawing to finish. */
async function settle(page: Page): Promise<void> {
  await page.waitForNetworkIdle({ idleTime: 500 });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

async function runSteps(page: Page, steps: Step[], pauseMs: number): Promise<void> {
  for (const step of steps) {
    await runStep(page, step).catch((error) => {
      throw new Error(`The step ${JSON.stringify(step)} failed: ${error.message}`);
    });
    await Bun.sleep(pauseMs);
  }
}

async function runStep(page: Page, step: Step): Promise<void> {
  switch (step.kind) {
    case "wait":
      return Bun.sleep(step.ms);
    case "press":
      return page.keyboard.press(step.key as Parameters<Page["keyboard"]["press"]>[0]);
    default:
      return onElement(page, step);
  }
}

async function onElement(
  page: Page,
  step: Exclude<Step, { kind: "wait" | "press" }>,
): Promise<void> {
  const target = page.locator(step.selector).setTimeout(5000);
  switch (step.kind) {
    case "click":
      return target.click();
    case "hover":
      return target.hover();
    case "scroll":
      await page.$eval(step.selector, (el) => el.scrollIntoView({ block: "start" }));
      return;
    case "type":
      await target.click();
      await page.keyboard.type(step.text, { delay: 40 });
      return;
    default:
      throw new Error("Unknown step");
  }
}

interface Frame {
  file: string;
  at: number;
}

/**
 * Screenshots taken in a loop while the steps run, joined into a GIF. GitHub shows a GIF from a
 * link but not a video, and the browser's own recorder only works in Chrome.
 */
async function record(page: Page, shot: Shot): Promise<void> {
  if (!Bun.which("ffmpeg")) {
    throw new Error("--video needs ffmpeg");
  }
  const dir = await mkdtemp(join(tmpdir(), "proof-frames-"));
  try {
    const running = { done: false };
    const frames = capture(page, dir, running);
    try {
      await Bun.sleep(PAUSE_MS);
      await runSteps(page, shot.steps, PAUSE_MS);
      await Bun.sleep(PAUSE_MS);
    } finally {
      running.done = true;
    }
    await joinFrames(await frames, dir, shot.file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function capture(page: Page, dir: string, running: { done: boolean }): Promise<Frame[]> {
  const frames: Frame[] = [];
  while (!running.done) {
    const at = performance.now();
    const file = join(dir, `${String(frames.length).padStart(4, "0")}.png`);
    await writeFile(file, await page.screenshot());
    frames.push({ file, at });
  }
  return frames;
}

/** Each frame lasts until the next was taken, so the GIF plays at the speed it happened. */
async function joinFrames(frames: Frame[], dir: string, out: string): Promise<void> {
  const lines = frames.flatMap((frame, i) => {
    const seconds = ((frames[i + 1]?.at ?? frame.at + PAUSE_MS) - frame.at) / 1000;
    return [`file '${frame.file}'`, `duration ${seconds.toFixed(3)}`];
  });
  const list = join(dir, "frames.txt");
  await writeFile(list, `${lines.join("\n")}\n`);
  const filter =
    "fps=10,scale='min(960,iw)':-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse";
  await $`ffmpeg -y -loglevel error -f concat -safe 0 -i ${list} -vf ${filter} ${out}`;
}
