import { AsyncLocalStorage } from "node:async_hooks";

const storage = new AsyncLocalStorage<{ device: string; origin?: string }>();

export function withDevice<T>(device: string, fn: () => Promise<T>, origin?: string): Promise<T> {
  return storage.run({ device, origin }, fn);
}

export function currentDevice(): string | undefined {
  return storage.getStore()?.device;
}

export function currentOrigin(): string | undefined {
  return storage.getStore()?.origin;
}
