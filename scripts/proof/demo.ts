export interface Demo {
  url: string;
  token: string;
  stop: () => Promise<void>;
}

const START_TIMEOUT_MS = 60_000;

export async function startDemo(cwd: string, time: string): Promise<Demo> {
  const port = freePort();
  // why: hot reload keeps a connection open, so the page would never look settled
  const child = Bun.spawn(["bun", "scripts/demo.ts"], {
    cwd,
    env: { ...process.env, PORT: String(port), DEMO_TIME: time, DEMO_DEV: "0" },
    stdout: "pipe",
    stderr: "inherit",
  });
  const stop = async () => {
    child.kill();
    await child.exited;
  };
  const timer = setTimeout(() => child.kill(), START_TIMEOUT_MS);
  try {
    const token = await tokenFrom(child.stdout);
    return { url: `http://localhost:${port}`, token, stop };
  } catch (error) {
    await stop();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function freePort(): number {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = probe;
  probe.stop(true);
  if (!port) {
    throw new Error("No free port for the demo");
  }
  return port;
}

async function tokenFrom(output: ReadableStream<Uint8Array>): Promise<string> {
  const reader = output.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      throw new Error(`The demo stopped before it was ready.\n${text}`);
    }
    text += decoder.decode(value, { stream: true });
    const token = text.match(/demo on .*, token (\S+)\n/)?.[1];
    if (token) {
      reader.releaseLock();
      return token;
    }
  }
}
