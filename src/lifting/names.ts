export function exerciseKey(name: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w !== "");
  const last = words.pop();
  return last === undefined ? "" : [...words, singular(last)].join(" ");
}

export function exerciseSlug(title: string): string {
  return exerciseKey(title).replace(/ /g, "-");
}

function singular(word: string): string {
  return word.length > 2 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}
