import { expect } from "bun:test";

export function expectNotInResponses(bodies: unknown[], secret: string): void {
  for (const body of bodies) {
    expect(JSON.stringify(body)).not.toContain(secret);
  }
}
