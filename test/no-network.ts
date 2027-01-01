export function blockNetwork(): void {
  const blocked = (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    return Promise.reject(
      new Error(`A test tried to fetch ${url}. Hand the code a fake, such as FakeCalDav.`),
    );
  };
  globalThis.fetch = Object.assign(blocked, { preconnect: () => undefined });
}

blockNetwork();
