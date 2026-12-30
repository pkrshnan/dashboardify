// Whether the window matches a media query, kept current as it is resized.

import { useEffect, useState } from "preact/hooks";

/** As in styles.css. */
export const PHONE_QUERY = "(max-width: 899px)";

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
