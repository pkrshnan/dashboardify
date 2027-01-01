import { randomInt, timingSafeEqual } from "node:crypto";

// why: no 0/O, 1/I/L or U, so it reads back without mistakes
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 8;
const LIFETIME_MS = 15 * 60_000;

export class SetupCode {
  private code?: string;
  private expires = 0;

  constructor(private readonly now: () => Date = () => new Date()) {}

  issue(): string {
    this.code = Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    this.expires = this.now().getTime() + LIFETIME_MS;
    return `${this.code.slice(0, 4)}-${this.code.slice(4)}`;
  }

  active(): boolean {
    return Boolean(this.code) && this.now().getTime() < this.expires;
  }

  redeem(given: string): boolean {
    if (!(this.code && this.active())) {
      return false;
    }
    const typed = Buffer.from(given.toUpperCase().replace(/[^A-Z0-9]/g, ""));
    const expected = Buffer.from(this.code);
    if (typed.length !== expected.length || !timingSafeEqual(typed, expected)) {
      return false;
    }
    this.code = undefined;
    return true;
  }
}
