import { useEffect, useRef, useState } from "preact/hooks";
import { type Address, formatAddress, parseAddress, upgradeHash } from "./router";

export function navigate(hash: string, options: { replace?: boolean } = {}): void {
  if (!options.replace) {
    window.location.hash = hash;
    return;
  }
  history.replaceState(null, "", hash);
  // why: replaceState doesn't fire hashchange
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function setQuery(change: Record<string, string>): void {
  const current = parseAddress(window.location.hash);
  navigate(formatAddress({ ...current, query: { ...current.query, ...change } }), {
    replace: true,
  });
}

export function useRoute(): Address {
  const [address, setAddress] = useState(() => {
    upgradeInPlace();
    return parseAddress(window.location.hash);
  });
  const path = useRef(address.path);
  useEffect(() => {
    const onChange = () => {
      upgradeInPlace();
      const next = parseAddress(window.location.hash);
      if (next.path !== path.current) {
        path.current = next.path;
        window.scrollTo(0, 0);
      }
      setAddress(next);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return address;
}

function upgradeInPlace(): void {
  const upgraded = upgradeHash(window.location.hash);
  if (upgraded) {
    history.replaceState(null, "", upgraded);
  }
}
