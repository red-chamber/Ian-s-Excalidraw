import { getCreatePath } from "./renderEnvironment";

import type { MathVectorNode } from "./mathEngine";
import type { MathTextRun } from "./mathText";
import type { RenderEnvironment } from "./renderEnvironment";

type MathRun = Extract<MathTextRun, { type: "math" }>;

const pathCaches = new WeakMap<object, WeakMap<MathVectorNode, Path2D>>();

const applyTransform = (
  context: CanvasRenderingContext2D,
  transform: string,
) => {
  for (const [, name, args] of transform.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const [a, b, c, d, e, f] = args
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    switch (name) {
      case "translate":
        context.translate(a, b ?? 0);
        break;
      case "scale":
        context.scale(a, b ?? a);
        break;
      case "rotate":
        if (b !== undefined && c !== undefined) {
          context.translate(b, c);
        }
        context.rotate((a * Math.PI) / 180);
        if (b !== undefined && c !== undefined) {
          context.translate(-b, -c);
        }
        break;
      case "matrix":
        context.transform(a, b, c, d, e, f);
        break;
    }
  }
};

// MathJax puts stretched glyphs (including overlines) in nested SVG
// viewports. Apply their clipping and viewBox offsets in canvas as SVG does.
const enterSvgViewport = (
  context: CanvasRenderingContext2D,
  attrs: MathVectorNode["attrs"],
) => {
  const width = Number(attrs.width);
  const height = Number(attrs.height);
  if (!(width > 0 && height > 0)) {
    return false;
  }

  context.translate(Number(attrs.x) || 0, Number(attrs.y) || 0);
  if (attrs.overflow !== "visible") {
    context.beginPath();
    context.rect(0, 0, width, height);
    context.clip();
  }

  if (attrs.viewBox) {
    const [x, y, viewWidth, viewHeight] = attrs.viewBox
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (
      ![x, y, viewWidth, viewHeight].every(Number.isFinite) ||
      viewWidth <= 0 ||
      viewHeight <= 0
    ) {
      return false;
    }
    const scaleX = width / viewWidth;
    const scaleY = height / viewHeight;
    const [align, fit] = (attrs.preserveAspectRatio || "xMidYMid meet")
      .trim()
      .split(/\s+/);
    if (align === "none") {
      context.scale(scaleX, scaleY);
    } else {
      const scale =
        fit === "slice" ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
      const alignX = align.startsWith("xMin")
        ? 0
        : align.startsWith("xMax")
        ? 1
        : 0.5;
      const alignY = align.endsWith("YMin")
        ? 0
        : align.endsWith("YMax")
        ? 1
        : 0.5;
      context.translate(
        (width - viewWidth * scale) * alignX,
        (height - viewHeight * scale) * alignY,
      );
      context.scale(scale, scale);
    }
    context.translate(-x, -y);
  }
  return true;
};

const drawNodes = (
  context: CanvasRenderingContext2D,
  nodes: readonly MathVectorNode[],
  color: string,
  createPath: (path: string) => Path2D,
  pathCache: WeakMap<MathVectorNode, Path2D>,
) => {
  for (const node of nodes) {
    const { attrs } = node;
    context.save();
    if (attrs.transform) {
      applyTransform(context, attrs.transform);
    }
    if (attrs.fill) {
      context.fillStyle = attrs.fill === "currentColor" ? color : attrs.fill;
    }
    if (attrs.stroke && attrs.stroke !== "none") {
      context.strokeStyle =
        attrs.stroke === "currentColor" ? color : attrs.stroke;
    }
    switch (node.tag) {
      case "path": {
        let path = pathCache.get(node);
        if (!path) {
          path = createPath(attrs.d);
          pathCache.set(node, path);
        }
        if (attrs.fill !== "none") {
          context.fill(path);
        }
        break;
      }
      case "rect":
        context.fillRect(
          +attrs.x || 0,
          +attrs.y || 0,
          +attrs.width,
          +attrs.height,
        );
        break;
      case "text": {
        // MathJax already supplies a CSS pixel unit for fallback glyphs.
        const fontSize = attrs["font-size"] ?? "884px";
        context.font = [
          attrs["font-style"],
          attrs["font-weight"],
          Number.isFinite(Number(fontSize)) ? `${fontSize}px` : fontSize,
          attrs["font-family"] ?? "serif",
        ]
          .filter(Boolean)
          .join(" ");
        context.textAlign =
          attrs["text-anchor"] === "middle"
            ? "center"
            : attrs["text-anchor"] === "end"
            ? "right"
            : "left";
        context.textBaseline = "alphabetic";
        context.fillText(node.text ?? "", +attrs.x || 0, +attrs.y || 0);
        break;
      }
      case "line":
        context.beginPath();
        context.lineWidth = +attrs["stroke-width"] || 1;
        context.moveTo(+attrs.x1 || 0, +attrs.y1 || 0);
        context.lineTo(+attrs.x2 || 0, +attrs.y2 || 0);
        context.stroke();
        break;
      case "ellipse":
      case "circle":
        context.beginPath();
        context.ellipse(
          +attrs.cx || 0,
          +attrs.cy || 0,
          +(attrs.rx ?? attrs.r),
          +(attrs.ry ?? attrs.r),
          0,
          0,
          2 * Math.PI,
        );
        context.fill();
        break;
      case "svg":
        if (enterSvgViewport(context, attrs)) {
          drawNodes(context, node.children, color, createPath, pathCache);
        }
        break;
      case "g":
        drawNodes(context, node.children, color, createPath, pathCache);
        break;
    }
    context.restore();
  }
};

export const drawMathRun = (
  context: CanvasRenderingContext2D,
  run: MathRun,
  x: number,
  y: number,
  color: string,
  env?: RenderEnvironment,
) => {
  const createPath = getCreatePath(env);
  let cache = pathCaches.get(createPath);
  if (!cache) {
    cache = new WeakMap();
    pathCaches.set(createPath, cache);
  }
  context.save();
  context.fillStyle = color;
  context.strokeStyle = color;
  context.translate(x - run.vector.viewBox[0] * run.scale, y);
  context.scale(run.scale, run.scale);
  drawNodes(context, run.vector.nodes, color, createPath, cache);
  context.restore();
};

const svgNamespace = "http://www.w3.org/2000/svg";

export const appendMathRun = (
  root: SVGElement,
  run: MathRun,
  x: number,
  y: number,
  color: string,
) => {
  const doc = root.ownerDocument;
  const group = doc.createElementNS(svgNamespace, "g");
  group.setAttribute(
    "transform",
    `translate(${x - run.vector.viewBox[0] * run.scale} ${y}) scale(${
      run.scale
    })`,
  );
  group.setAttribute("fill", color);
  group.setAttribute("color", color);
  const append = (parent: SVGElement, nodes: readonly MathVectorNode[]) => {
    for (const node of nodes) {
      const child = doc.createElementNS(svgNamespace, node.tag);
      for (const [name, value] of Object.entries(node.attrs)) {
        child.setAttribute(name, value);
      }
      if (node.text) {
        child.textContent = node.text;
      }
      append(child, node.children);
      parent.appendChild(child);
    }
  };
  append(group, run.vector.nodes);
  root.appendChild(group);
};
