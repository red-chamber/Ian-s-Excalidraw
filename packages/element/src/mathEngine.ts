import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import "mathjax-full/js/input/tex/ams/AmsConfiguration.js";
import "mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js";
import "mathjax-full/js/input/tex/textmacros/TextMacrosConfiguration.js";

import type { LiteElement } from "mathjax-full/js/adaptors/lite/Element.js";

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const outputJax = new SVG({ fontCache: "none" });

type VectorTag =
  | "g"
  | "svg"
  | "path"
  | "rect"
  | "text"
  | "line"
  | "circle"
  | "ellipse";
export type MathVectorNode = {
  tag: VectorTag;
  attrs: Record<string, string>;
  children: readonly MathVectorNode[];
  text?: string;
};

export type MathVector = {
  viewBox: readonly [number, number, number, number];
  svg: string;
  nodes: readonly MathVectorNode[];
};

const containsTag = (tag: string): tag is VectorTag =>
  /^(g|svg|path|rect|text|line|circle|ellipse)$/.test(tag);

const getNodes = (node: LiteElement): MathVectorNode[] =>
  adaptor.childNodes(node).flatMap((child) => {
    const tag = adaptor.kind(child);
    if (!containsTag(tag)) {
      return [];
    }
    const element = child as LiteElement;
    const attrs = Object.fromEntries(
      adaptor
        .allAttributes(element)
        .filter(({ name }) =>
          /^(d|x|y|width|height|x1|y1|x2|y2|cx|cy|r|rx|ry|viewBox|preserveAspectRatio|overflow|transform|fill|stroke|stroke-width|font-family|font-size|font-style|font-weight|text-anchor)$/.test(
            name,
          ),
        )
        .map(({ name, value }) => [name, value]),
    );
    return [
      {
        tag,
        attrs,
        children: getNodes(element),
        text: tag === "text" ? adaptor.textContent(element) : undefined,
      },
    ];
  });

const cache = new Map<string, MathVector | Error>();
const CACHE_LIMIT = 256;

export const getMathVector = (latex: string, display: boolean): MathVector => {
  const key = (display ? "block:" : "inline:") + latex;
  const cached = cache.get(key);
  if (cached) {
    cache.delete(key);
    cache.set(key, cached);
    if (cached instanceof Error) {
      throw cached;
    }
    return cached;
  }

  let rendered: MathVector | Error;
  try {
    const document = mathjax.document("", {
      InputJax: new TeX({
        packages: ["base", "ams", "newcommand", "textmacros"],
        formatError: (_jax: unknown, error: { message: string }) => {
          throw new Error(error.message);
        },
      }),
      OutputJax: outputJax,
    });
    const container = document.convert(latex, { display });
    const svg = adaptor.tags(container, "svg")[0];
    const bounds =
      svg &&
      String(adaptor.getAttribute(svg, "viewBox"))
        .trim()
        .split(/\s+/)
        .map(Number);
    if (
      !bounds ||
      bounds.length !== 4 ||
      !bounds.every(Number.isFinite) ||
      bounds[2] <= 0 ||
      bounds[3] <= 0
    ) {
      throw new Error("The formula has no visible output.");
    }
    adaptor.setAttribute(svg, "width", String(Math.ceil(bounds[2] / 12)));
    adaptor.setAttribute(svg, "height", String(Math.ceil(bounds[3] / 12)));
    rendered = {
      viewBox: [bounds[0], bounds[1], bounds[2], bounds[3]],
      svg: adaptor.outerHTML(svg),
      nodes: getNodes(svg),
    };
  } catch (error) {
    rendered = error instanceof Error ? error : new Error(String(error));
  }
  if (cache.size === CACHE_LIMIT) {
    cache.delete(cache.keys().next().value!);
  }
  cache.set(key, rendered);
  if (rendered instanceof Error) {
    throw rendered;
  }
  return rendered;
};
