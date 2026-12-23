import { getMathSpans } from "./mathSpans";

const headingPrefix = /^(#{1,3})[ \t]+(?=\S)/m;

export const hasTextHeadings = (source: string) =>
  source.includes("#") && headingPrefix.test(source);

export const getTextHeadings = (source: string) => {
  if (!hasTextHeadings(source)) {
    return [];
  }

  const mathSpans = getMathSpans(source);
  let mathIndex = 0;
  return Array.from(
    source.matchAll(new RegExp(headingPrefix.source, "gm")),
  ).flatMap(({ 0: prefix, 1: hashes, index }) => {
    while (mathSpans[mathIndex]?.to <= index) {
      mathIndex++;
    }
    if (mathSpans[mathIndex]?.from < index) {
      return [];
    }
    const end = source.indexOf("\n", index);
    return [
      {
        from: index,
        contentFrom: index + prefix.length,
        to: end === -1 ? source.length : end,
        scale: 1 + (4 - hashes.length) * 0.2,
      },
    ];
  });
};
