export type Fetch = (request: Request) => Promise<Response>;

export type Transcribe = (audio: Uint8Array, fileName: string) => Promise<string>;

export class Unreachable extends Error {}

const TIMEOUT_MS = 10 * 60_000;
const ONLY_SOUND_TAGS = /^(\s*[[(][^\])]*[\])])*\s*$/;

export function whisper(baseUrl: string, send: Fetch = fetch): Transcribe {
  return async (audio, fileName) => {
    const form = new FormData();
    form.set("file", new Blob([Uint8Array.from(audio)]), fileName);
    form.set("response_format", "json");
    form.set("language", "en");
    const response = await send(
      new Request(new URL("/inference", baseUrl), {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }),
    ).catch((error: Error) => {
      throw error.name === "TimeoutError" ? error : new Unreachable(error.message);
    });
    const body = (await response.json().catch(() => null)) as { text?: unknown } | null;
    if (!response.ok || typeof body?.text !== "string") {
      throw new Error(`whisper answered ${response.status}`);
    }
    const text = body.text.replace(/\s+/g, " ").trim();
    return ONLY_SOUND_TAGS.test(text) ? "" : text;
  };
}
