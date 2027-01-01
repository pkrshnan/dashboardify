import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { Token } from "../api";

export interface App {
  token: Token;
  onUnauthorized: (setup: boolean) => void;
  isPhone: boolean;
}

export const AppContext = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) {
    throw new Error("useApp outside AppContext");
  }
  return app;
}
