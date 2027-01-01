import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import type { Demo } from "./demo";
import type { Step } from "./plan";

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

const PAUSE_MS = 800;
const CHROME_FAKE_MIC = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];
const FIREFOX_FAKE_MIC = {
  "media.navigator.streams.fake": true,
  "media.navigator.permission.disabled": true,
};

export function openBrowser(): Promise<Browser> {
  const path = process.env.PROOF_BROWSER ?? Bun.which("firefox");
  if (!path) {
    throw new Error("Needs Firefox, or PROOF_BROWSER set to the path of a Firefox or Chrome");
  }
  const browser = /chrom/i.test(path) ? "chrome" : "firefox";
  return puppeteer.launch({
    browser,
    executablePath: path,
    headless: true,
    args: browser === "chrome" ? CHROME_FAKE_MIC : [],
    extraPrefsFirefox: FIREFOX_FAKE_MIC,
  });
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

// why: GitHub shows a GIF from a link but not a video, and only Chrome can record itself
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
