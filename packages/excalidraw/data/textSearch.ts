export type TextSearchQuery = Readonly<{
  pattern: string;
  regex: boolean;
  flags: string;
}>;

export type TextSearchMatch = Readonly<{
  sourceIndex: number;
  from: number;
  to: number;
  captures: readonly (string | undefined)[];
  groups?: Record<string, string | undefined>;
}>;

export type TextSearchRequest = {
  texts: readonly string[];
  query: TextSearchQuery;
};

export type TextSearchResult =
  | { matches: TextSearchMatch[] }
  | { error: string };

export const expandTextReplacement = (
  source: string,
  match: TextSearchMatch,
  replacement: string,
  regex: boolean,
) => {
  if (!regex) {
    return replacement;
  }
  // Apply JavaScript's replacement tokens against the original text, including
  // captures produced by lookarounds outside the matched range.
  return replacement.replace(
    /\$([$&\x60']|[0-9]{1,2}|<[^>]*>)/g,
    (token, key: string) => {
      switch (key) {
        case "$":
          return "$";
        case "&":
          return source.slice(match.from, match.to);
        case "\x60":
          return source.slice(0, match.from);
        case "'":
          return source.slice(match.to);
      }
      if (key[0] === "<") {
        if (!match.groups) {
          return token;
        }
        const name = key.slice(1, -1);
        return Object.hasOwn(match.groups, name)
          ? match.groups[name] ?? ""
          : "";
      }
      const index = Number(key);
      if (index > 0 && index <= match.captures.length) {
        return match.captures[index - 1] ?? "";
      }
      const first = Number(key[0]);
      return key.length === 2 && first > 0 && first <= match.captures.length
        ? (match.captures[first - 1] ?? "") + key[1]
        : token;
    },
  );
};
