import { useEffect, useState } from "preact/hooks";

export const PHONE_QUERY = "(max-width: 639px), (max-height: 500px) and (pointer: coarse)";
export const NARROW_QUERY = "(max-width: 959px)";

export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}
