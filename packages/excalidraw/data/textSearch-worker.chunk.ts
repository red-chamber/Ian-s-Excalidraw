import type {
  TextSearchMatch,
  TextSearchRequest,
  TextSearchResult,
} from "./textSearch";

export const findTextMatches = ({
  texts,
  query,
}: TextSearchRequest): TextSearchResult => {
  if (!query.pattern) {
    return { matches: [] };
  }

  let regex: RegExp;
  try {
    const pattern = query.regex
      ? query.pattern
      : query.pattern.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
    const flags = query.regex ? query.flags.trim() : "iu";
    regex = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
  } catch (error) {
    return { error: String(error) };
  }

  const matches: TextSearchMatch[] = [];
  texts.forEach((text, sourceIndex) => {
    for (const match of text.matchAll(regex)) {
      matches.push({
        sourceIndex,
        from: match.index,
        to: match.index + match[0].length,
        captures: match.slice(1),
        groups: match.groups,
      });
    }
  });
  return { matches };
};

export const WorkerUrl = import.meta.url ? new URL(import.meta.url) : null;

if (typeof window === "undefined" && typeof self !== "undefined") {
  self.onmessage = ({ data }: MessageEvent<TextSearchRequest>) => {
    self.postMessage(findTextMatches(data));
  };
}
