/**
 * SVGPathParser - Converts SVG elements to drawable path commands.
 *
 * Strategy: "Hidden DOM" technique.
 * 1. Append parsed SVG to a hidden div so the browser performs layout.
 * 2. Use element.getCTM() to get the cumulative transformation matrix
 *    (viewBox + nested <g> transforms + preserveAspectRatio).
 * 3. Use getComputedStyle() for inherited fill / stroke / opacity.
 * 4. Store RAW path coordinates — the matrix is applied at draw time.
 *
 * Supports: path, circle, rect, ellipse, polygon, line, polyline
 */

import * as svgPathParser from 'svg-path-parser';

// ── Public Types ─────────────────────────────────────────────────────────────

export interface PathCommand {
  code: string;
  x?: number;
  y?: number;
  x0?: number;
  y0?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  rx?: number;
  ry?: number;
  xAxisRotation?: number;
  largeArc?: number;
  sweep?: number;
}

/**
 * Flat 2D affine matrix [a, b, c, d, e, f].
 * Maps local SVG "user units" → sprite pixel space.
 *
 *   | a  c  e |     | x |     | a*x + c*y + e |
 *   | b  d  f |  ×  | y |  =  | b*x + d*y + f |
 *   | 0  0  1 |     | 1 |     |       1       |
 */
export interface SVGMatrix2D {
  a: number; b: number;
  c: number; d: number;
  e: number; f: number;
}

export interface SVGShape {
  type: 'path' | 'circle' | 'rect' | 'ellipse' | 'polygon' | 'line' | 'polyline';
  /** Raw path commands in SVG user-unit space (NOT pre-transformed). */
  commands?: PathCommand[];
  /** Circle data in SVG user-unit space. */
  circle?: { cx: number; cy: number; r: number };
  /** Cumulative transform from getCTM(): maps user units → viewport pixels. */
  matrix: SVGMatrix2D;
  fill: string;
  stroke: string;
  opacity: number;
  strokeWidth: number;
  /** The determinant-based scale factor √(a*d - b*c), useful for non-scaling stroke. */
  matrixScale: number;
}

export interface ParseResult {
  shapes: SVGShape[];
  /** The viewBox dimensions (or width/height if no viewBox). */
  viewBoxWidth: number;
  viewBoxHeight: number;
}

// ── Identity matrix constant ─────────────────────────────────────────────────

const IDENTITY: SVGMatrix2D = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

// ── Main Entry Point ─────────────────────────────────────────────────────────

/**
 * Parse an SVG string into drawable shapes with browser-computed matrices.
 *
 * @param svgInput    SVG markup string
 * @param targetWidth  Pixel width the SVG will be displayed at (must match sprite width)
 * @param targetHeight Pixel height the SVG will be displayed at (must match sprite height)
 */
export function parseSVGToShapes(
  svgInput: string,
  targetWidth: number,
  targetHeight: number,
): ParseResult {
  // 1. Parse the SVG string
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgInput, 'image/svg+xml');
  const svgEl = doc.documentElement;

  // Extract viewBox for return value
  let viewBoxWidth = targetWidth;
  let viewBoxHeight = targetHeight;
  const viewBox = svgEl.getAttribute('viewBox');
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/);
    if (parts.length >= 4) {
      viewBoxWidth  = parseFloat(parts[2]) || targetWidth;
      viewBoxHeight = parseFloat(parts[3]) || targetHeight;
    }
  }

  // 2. Create a hidden container and append the SVG to the live DOM.
  //    This forces a layout pass so getCTM() returns correct values.
  const hiddenDiv = document.createElement('div');
  hiddenDiv.style.position   = 'absolute';
  hiddenDiv.style.visibility = 'hidden';
  hiddenDiv.style.pointerEvents = 'none';
  hiddenDiv.style.width      = '0';
  hiddenDiv.style.height     = '0';
  hiddenDiv.style.overflow   = 'hidden';
  document.body.appendChild(hiddenDiv);

  // Clone the SVG and stamp target dimensions so the browser's viewBox→viewport
  // mapping matches our sprite exactly.
  const liveSvg = svgEl.cloneNode(true) as SVGSVGElement;
  liveSvg.setAttribute('width',  String(targetWidth));
  liveSvg.setAttribute('height', String(targetHeight));
  hiddenDiv.appendChild(liveSvg);

  // 3. Extract shapes with getCTM()
  const shapes: SVGShape[] = [];

  extractPaths(liveSvg, shapes);
  extractCircles(liveSvg, shapes);
  extractRects(liveSvg, shapes);
  extractEllipses(liveSvg, shapes);
  extractPolygons(liveSvg, shapes);
  extractPolylines(liveSvg, shapes);
  extractLines(liveSvg, shapes);

  // // 4. DEBUG: Log the matrices
  // console.log(`[SVG PARSER] targetSize=${targetWidth}×${targetHeight}, viewBox=${viewBoxWidth}×${viewBoxHeight}`);
  // shapes.forEach((s, i) => {
  //   const m = s.matrix;
  //   console.log(
  //     `  shape[${i}] type=${s.type} fill=${s.fill}`,
  //     `matrix=[${m.a.toFixed(4)}, ${m.b.toFixed(4)}, ${m.c.toFixed(4)}, ${m.d.toFixed(4)}, ${m.e.toFixed(4)}, ${m.f.toFixed(4)}]`,
  //     `scale=${s.matrixScale.toFixed(4)}`,
  //     s.commands ? `cmds=${s.commands.length}` : s.circle ? `circle r=${s.circle.r}` : ''
  //   );
  // });

  // 5. Clean up — remove the hidden SVG from the DOM
  document.body.removeChild(hiddenDiv);

  return { shapes, viewBoxWidth, viewBoxHeight };
}

// ── Legacy Compatibility Wrapper ─────────────────────────────────────────────

/**
 * Legacy wrapper that matches the old (scale, offsetX, offsetY) signature.
 * Used by ProjectLoader until it's updated.
 * Falls back to manual scaling (no getCTM) for backward compatibility.
 */
export function parseSVGToShapesLegacy(
  svgInput: string | Element,
  scale: number = 1,
  offsetX: number = 0,
  offsetY: number = 0,
): SVGShape[] {
  let svgElement: Element;
  if (typeof svgInput === 'string') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgInput, 'image/svg+xml');
    svgElement = doc.documentElement;
  } else {
    svgElement = svgInput;
  }

  const shapes: SVGShape[] = [];

  // Use flat extraction with manual scale (old behavior)
  extractPathsLegacy(svgElement, shapes, scale, offsetX, offsetY);
  extractCirclesLegacy(svgElement, shapes, scale, offsetX, offsetY);
  extractRectsLegacy(svgElement, shapes, scale, offsetX, offsetY);
  extractEllipsesLegacy(svgElement, shapes, scale, offsetX, offsetY);
  extractPolygonsLegacy(svgElement, shapes, scale, offsetX, offsetY);
  extractPolylinesLegacy(svgElement, shapes, scale, offsetX, offsetY);
  extractLinesLegacy(svgElement, shapes, scale, offsetX, offsetY);

  return shapes;
}

// ═══════════════════════════════════════════════════════════════════════════════
// HIDDEN DOM EXTRACTORS (new — use getCTM)
// ═══════════════════════════════════════════════════════════════════════════════

function getElementMatrix(el: SVGGraphicsElement): SVGMatrix2D {
  try {
    const ctm = el.getCTM();
    if (ctm) {
      return { a: ctm.a, b: ctm.b, c: ctm.c, d: ctm.d, e: ctm.e, f: ctm.f };
    }
  } catch {
    // getCTM can throw in edge cases
  }
  return { ...IDENTITY };
}

function getMatrixScale(m: SVGMatrix2D): number {
  return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
}

function getElementStyles(el: SVGElement): { fill: string; stroke: string; opacity: number; strokeWidth: number } {
  const computed = window.getComputedStyle(el);

  // fill
  let fill = computed.fill || 'none';
  if (fill === 'rgb(0, 0, 0)') {
    // Check if explicitly set or just default
    const attr = el.getAttribute('fill');
    const closest = el.closest('[fill]');
    if (!attr && !closest) {
      fill = '#000000';
    }
  }
  fill = normalizeColor(fill);

  // stroke
  let stroke = computed.stroke || 'none';
  stroke = normalizeColor(stroke);

  // opacity
  const opacity = parseFloat(computed.opacity || '1');

  // stroke-width — getComputedStyle returns it in px (e.g., "2px")
  const strokeWidth = parseFloat(computed.strokeWidth || '1');

  return { fill, stroke, opacity, strokeWidth };
}

function normalizeColor(color: string): string {
  if (color === 'none' || color === 'transparent' || color === 'rgba(0, 0, 0, 0)') return 'none';
  // Convert rgb(r, g, b) to #rrggbb
  const rgbMatch = color.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  if (rgbMatch) {
    const r = parseInt(rgbMatch[1]).toString(16).padStart(2, '0');
    const g = parseInt(rgbMatch[2]).toString(16).padStart(2, '0');
    const b = parseInt(rgbMatch[3]).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }
  return color;
}

// ── Path ─────────────────────────────────────────────────────────────────────

function extractPaths(svgEl: SVGSVGElement, shapes: SVGShape[]): void {
  const elements = svgEl.querySelectorAll('path');
  elements.forEach((el) => {
    const d = el.getAttribute('d');
    if (!d) return;

    const commands = parseRawSVGPath(d);
    const matrix = getElementMatrix(el as unknown as SVGGraphicsElement);
    const styles = getElementStyles(el);

    shapes.push({
      type: 'path',
      commands,
      matrix,
      matrixScale: getMatrixScale(matrix),
      ...styles,
    });
  });
}

// ── Circle ───────────────────────────────────────────────────────────────────

function extractCircles(svgEl: SVGSVGElement, shapes: SVGShape[]): void {
  const elements = svgEl.querySelectorAll('circle');
  elements.forEach((el) => {
    const cx = parseFloat(el.getAttribute('cx') || '0');
    const cy = parseFloat(el.getAttribute('cy') || '0');
    const r  = parseFloat(el.getAttribute('r')  || '0');

    const matrix = getElementMatrix(el as unknown as SVGGraphicsElement);
    const styles = getElementStyles(el);

    shapes.push({
      type: 'circle',
      circle: { cx, cy, r },
      matrix,
      matrixScale: getMatrixScale(matrix),
      ...styles,
    });
  });
}

// ── Rect ─────────────────────────────────────────────────────────────────────

function extractRects(svgEl: SVGSVGElement, shapes: SVGShape[]): void {
  const elements = svgEl.querySelectorAll('rect');
  elements.forEach((el) => {
    const x      = parseFloat(el.getAttribute('x')      || '0');
    const y      = parseFloat(el.getAttribute('y')      || '0');
    const width  = parseFloat(el.getAttribute('width')  || '0');
    const height = parseFloat(el.getAttribute('height') || '0');
    const rx     = parseFloat(el.getAttribute('rx')     || '0');
    const ry     = parseFloat(el.getAttribute('ry')     || String(rx));

    const commands: PathCommand[] = [];
    if (rx > 0 || ry > 0) {
      // Each arc needs x0/y0 (the start point) for center-point calculation
      commands.push({ code: 'M', x: x + rx, y });
      commands.push({ code: 'L', x: x + width - rx, y });
      commands.push({ code: 'A', rx, ry, x: x + width, y: y + ry, x0: x + width - rx, y0: y, xAxisRotation: 0, largeArc: 0, sweep: 1 });
      commands.push({ code: 'L', x: x + width, y: y + height - ry });
      commands.push({ code: 'A', rx, ry, x: x + width - rx, y: y + height, x0: x + width, y0: y + height - ry, xAxisRotation: 0, largeArc: 0, sweep: 1 });
      commands.push({ code: 'L', x: x + rx, y: y + height });
      commands.push({ code: 'A', rx, ry, x, y: y + height - ry, x0: x + rx, y0: y + height, xAxisRotation: 0, largeArc: 0, sweep: 1 });
      commands.push({ code: 'L', x, y: y + ry });
      commands.push({ code: 'A', rx, ry, x: x + rx, y, x0: x, y0: y + ry, xAxisRotation: 0, largeArc: 0, sweep: 1 });
      commands.push({ code: 'Z' });
    } else {
      commands.push({ code: 'M', x, y });
      commands.push({ code: 'L', x: x + width, y });
      commands.push({ code: 'L', x: x + width, y: y + height });
      commands.push({ code: 'L', x, y: y + height });
      commands.push({ code: 'Z' });
    }

    const matrix = getElementMatrix(el as unknown as SVGGraphicsElement);
    const styles = getElementStyles(el);

    shapes.push({
      type: 'rect',
      commands,
      matrix,
      matrixScale: getMatrixScale(matrix),
      ...styles,
    });
  });
}

// ── Ellipse ──────────────────────────────────────────────────────────────────

function extractEllipses(svgEl: SVGSVGElement, shapes: SVGShape[]): void {
  const elements = svgEl.querySelectorAll('ellipse');
  elements.forEach((el) => {
    const cx = parseFloat(el.getAttribute('cx') || '0');
    const cy = parseFloat(el.getAttribute('cy') || '0');
    const rx = parseFloat(el.getAttribute('rx') || '0');
    const ry = parseFloat(el.getAttribute('ry') || '0');

    const commands: PathCommand[] = [
      { code: 'M', x: cx - rx, y: cy },
      { code: 'A', rx, ry, x: cx + rx, y: cy, x0: cx - rx, y0: cy, xAxisRotation: 0, largeArc: 0, sweep: 1 },
      { code: 'A', rx, ry, x: cx - rx, y: cy, x0: cx + rx, y0: cy, xAxisRotation: 0, largeArc: 0, sweep: 1 },
      { code: 'Z' },
    ];

    const matrix = getElementMatrix(el as unknown as SVGGraphicsElement);
    const styles = getElementStyles(el);

    shapes.push({
      type: 'ellipse',
      commands,
      matrix,
      matrixScale: getMatrixScale(matrix),
      ...styles,
    });
  });
}

// ── Polygon ──────────────────────────────────────────────────────────────────

function extractPolygons(svgEl: SVGSVGElement, shapes: SVGShape[]): void {
  const elements = svgEl.querySelectorAll('polygon');
  elements.forEach((el) => {
    const points = parsePointsAttr(el.getAttribute('points') || '');
    if (points.length === 0) return;

    const commands: PathCommand[] = [{ code: 'M', x: points[0].x, y: points[0].y }];
    for (let i = 1; i < points.length; i++) {
      commands.push({ code: 'L', x: points[i].x, y: points[i].y });
    }
    commands.push({ code: 'Z' });

    const matrix = getElementMatrix(el as unknown as SVGGraphicsElement);
    const styles = getElementStyles(el);

    shapes.push({
      type: 'polygon',
      commands,
      matrix,
      matrixScale: getMatrixScale(matrix),
      ...styles,
    });
  });
}

// ── Polyline ─────────────────────────────────────────────────────────────────

function extractPolylines(svgEl: SVGSVGElement, shapes: SVGShape[]): void {
  const elements = svgEl.querySelectorAll('polyline');
  elements.forEach((el) => {
    const points = parsePointsAttr(el.getAttribute('points') || '');
    if (points.length === 0) return;

    const commands: PathCommand[] = [{ code: 'M', x: points[0].x, y: points[0].y }];
    for (let i = 1; i < points.length; i++) {
      commands.push({ code: 'L', x: points[i].x, y: points[i].y });
    }

    const matrix = getElementMatrix(el as unknown as SVGGraphicsElement);
    const styles = getElementStyles(el);

    shapes.push({
      type: 'polyline',
      commands,
      matrix,
      matrixScale: getMatrixScale(matrix),
      ...styles,
    });
  });
}

// ── Line ─────────────────────────────────────────────────────────────────────

function extractLines(svgEl: SVGSVGElement, shapes: SVGShape[]): void {
  const elements = svgEl.querySelectorAll('line');
  elements.forEach((el) => {
    const x1 = parseFloat(el.getAttribute('x1') || '0');
    const y1 = parseFloat(el.getAttribute('y1') || '0');
    const x2 = parseFloat(el.getAttribute('x2') || '0');
    const y2 = parseFloat(el.getAttribute('y2') || '0');

    const commands: PathCommand[] = [
      { code: 'M', x: x1, y: y1 },
      { code: 'L', x: x2, y: y2 },
    ];

    const matrix = getElementMatrix(el as unknown as SVGGraphicsElement);
    const styles = getElementStyles(el);

    shapes.push({
      type: 'line',
      commands,
      matrix,
      matrixScale: getMatrixScale(matrix),
      ...styles,
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SHARED HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

function parsePointsAttr(pointsStr: string): Array<{ x: number; y: number }> {
  const points: Array<{ x: number; y: number }> = [];
  const coords = pointsStr.trim().split(/[\s,]+/);
  for (let i = 0; i < coords.length - 1; i += 2) {
    points.push({ x: parseFloat(coords[i]), y: parseFloat(coords[i + 1]) });
  }
  return points;
}

/**
 * Parse SVG path `d` string to raw commands (absolute, NOT scaled).
 */
function parseRawSVGPath(pathString: string): PathCommand[] {
  try {
    const parsed = svgPathParser.parseSVG(pathString);
    const absolute = svgPathParser.makeAbsolute(parsed);
    return absolute.map((cmd: any) => toPathCommand(cmd));
  } catch (error) {
    console.error('Error parsing SVG path:', error);
    return [];
  }
}

function toPathCommand(cmd: any): PathCommand {
  const result: PathCommand = { code: cmd.code };
  if (cmd.x  !== undefined) result.x  = cmd.x;
  if (cmd.y  !== undefined) result.y  = cmd.y;
  if (cmd.x0 !== undefined) result.x0 = cmd.x0;
  if (cmd.y0 !== undefined) result.y0 = cmd.y0;
  if (cmd.x1 !== undefined) result.x1 = cmd.x1;
  if (cmd.y1 !== undefined) result.y1 = cmd.y1;
  if (cmd.x2 !== undefined) result.x2 = cmd.x2;
  if (cmd.y2 !== undefined) result.y2 = cmd.y2;
  if (cmd.rx !== undefined) result.rx = cmd.rx;
  if (cmd.ry !== undefined) result.ry = cmd.ry;
  if (cmd.xAxisRotation !== undefined) result.xAxisRotation = cmd.xAxisRotation;
  if (cmd.largeArc !== undefined) result.largeArc = cmd.largeArc;
  if (cmd.sweep !== undefined) result.sweep = cmd.sweep;
  return result;
}

// ═══════════════════════════════════════════════════════════════════════════════
// LEGACY EXTRACTORS (old behavior — manual scale + offset, no getCTM)
// Kept for backward compatibility with ProjectLoader / SVGAnimationNode
// ═══════════════════════════════════════════════════════════════════════════════

function extractPathsLegacy(svgEl: Element, shapes: SVGShape[], scale: number, ox: number, oy: number): void {
  svgEl.querySelectorAll('path').forEach((path) => {
    const d = path.getAttribute('d');
    if (!d) return;
    const commands = parseSVGPathLegacy(d, scale, ox, oy);
    shapes.push({
      type: 'path', commands,
      matrix: { ...IDENTITY }, matrixScale: 1,
      fill: path.getAttribute('fill') || '#000000',
      stroke: path.getAttribute('stroke') || 'none',
      opacity: parseFloat(path.getAttribute('opacity') || '1'),
      strokeWidth: parseFloat(path.getAttribute('stroke-width') || '1') * scale,
    });
  });
}

function extractCirclesLegacy(svgEl: Element, shapes: SVGShape[], scale: number, ox: number, oy: number): void {
  svgEl.querySelectorAll('circle').forEach((el) => {
    const cx = parseFloat(el.getAttribute('cx') || '0') * scale + ox;
    const cy = parseFloat(el.getAttribute('cy') || '0') * scale + oy;
    const r  = parseFloat(el.getAttribute('r')  || '0') * scale;
    shapes.push({
      type: 'circle', circle: { cx, cy, r },
      matrix: { ...IDENTITY }, matrixScale: 1,
      fill: el.getAttribute('fill') || '#000000',
      stroke: el.getAttribute('stroke') || 'none',
      opacity: parseFloat(el.getAttribute('opacity') || '1'),
      strokeWidth: parseFloat(el.getAttribute('stroke-width') || '1') * scale,
    });
  });
}

function extractRectsLegacy(svgEl: Element, shapes: SVGShape[], scale: number, ox: number, oy: number): void {
  svgEl.querySelectorAll('rect').forEach((el) => {
    const x = parseFloat(el.getAttribute('x') || '0') * scale + ox;
    const y = parseFloat(el.getAttribute('y') || '0') * scale + oy;
    const w = parseFloat(el.getAttribute('width') || '0') * scale;
    const h = parseFloat(el.getAttribute('height') || '0') * scale;
    const rx = parseFloat(el.getAttribute('rx') || '0') * scale;
    const ry = parseFloat(el.getAttribute('ry') || String(rx)) * scale;
    const commands: PathCommand[] = [];
    if (rx > 0 || ry > 0) {
      commands.push({ code: 'M', x: x + rx, y });
      commands.push({ code: 'L', x: x + w - rx, y });
      commands.push({ code: 'A', rx, ry, x: x + w, y: y + ry, x0: x + w - rx, y0: y, xAxisRotation: 0, largeArc: 0, sweep: 1 });
      commands.push({ code: 'L', x: x + w, y: y + h - ry });
      commands.push({ code: 'A', rx, ry, x: x + w - rx, y: y + h, x0: x + w, y0: y + h - ry, xAxisRotation: 0, largeArc: 0, sweep: 1 });
      commands.push({ code: 'L', x: x + rx, y: y + h });
      commands.push({ code: 'A', rx, ry, x, y: y + h - ry, x0: x + rx, y0: y + h, xAxisRotation: 0, largeArc: 0, sweep: 1 });
      commands.push({ code: 'L', x, y: y + ry });
      commands.push({ code: 'A', rx, ry, x: x + rx, y, x0: x, y0: y + ry, xAxisRotation: 0, largeArc: 0, sweep: 1 });
      commands.push({ code: 'Z' });
    } else {
      commands.push({ code: 'M', x, y });
      commands.push({ code: 'L', x: x + w, y });
      commands.push({ code: 'L', x: x + w, y: y + h });
      commands.push({ code: 'L', x, y: y + h });
      commands.push({ code: 'Z' });
    }
    shapes.push({
      type: 'rect', commands,
      matrix: { ...IDENTITY }, matrixScale: 1,
      fill: el.getAttribute('fill') || '#000000',
      stroke: el.getAttribute('stroke') || 'none',
      opacity: parseFloat(el.getAttribute('opacity') || '1'),
      strokeWidth: parseFloat(el.getAttribute('stroke-width') || '1') * scale,
    });
  });
}

function extractEllipsesLegacy(svgEl: Element, shapes: SVGShape[], scale: number, ox: number, oy: number): void {
  svgEl.querySelectorAll('ellipse').forEach((el) => {
    const cx = parseFloat(el.getAttribute('cx') || '0') * scale + ox;
    const cy = parseFloat(el.getAttribute('cy') || '0') * scale + oy;
    const rx = parseFloat(el.getAttribute('rx') || '0') * scale;
    const ry = parseFloat(el.getAttribute('ry') || '0') * scale;
    const commands: PathCommand[] = [
      { code: 'M', x: cx - rx, y: cy },
      { code: 'A', rx, ry, x: cx + rx, y: cy, x0: cx - rx, y0: cy, xAxisRotation: 0, largeArc: 0, sweep: 1 },
      { code: 'A', rx, ry, x: cx - rx, y: cy, x0: cx + rx, y0: cy, xAxisRotation: 0, largeArc: 0, sweep: 1 },
      { code: 'Z' },
    ];
    shapes.push({
      type: 'ellipse', commands,
      matrix: { ...IDENTITY }, matrixScale: 1,
      fill: el.getAttribute('fill') || '#000000',
      stroke: el.getAttribute('stroke') || 'none',
      opacity: parseFloat(el.getAttribute('opacity') || '1'),
      strokeWidth: parseFloat(el.getAttribute('stroke-width') || '1') * scale,
    });
  });
}

function extractPolygonsLegacy(svgEl: Element, shapes: SVGShape[], scale: number, ox: number, oy: number): void {
  svgEl.querySelectorAll('polygon').forEach((el) => {
    const points = parsePointsAttr(el.getAttribute('points') || '');
    if (points.length === 0) return;
    const commands: PathCommand[] = [{ code: 'M', x: points[0].x * scale + ox, y: points[0].y * scale + oy }];
    for (let i = 1; i < points.length; i++) {
      commands.push({ code: 'L', x: points[i].x * scale + ox, y: points[i].y * scale + oy });
    }
    commands.push({ code: 'Z' });
    shapes.push({
      type: 'polygon', commands,
      matrix: { ...IDENTITY }, matrixScale: 1,
      fill: el.getAttribute('fill') || '#000000',
      stroke: el.getAttribute('stroke') || 'none',
      opacity: parseFloat(el.getAttribute('opacity') || '1'),
      strokeWidth: parseFloat(el.getAttribute('stroke-width') || '1') * scale,
    });
  });
}

function extractPolylinesLegacy(svgEl: Element, shapes: SVGShape[], scale: number, ox: number, oy: number): void {
  svgEl.querySelectorAll('polyline').forEach((el) => {
    const points = parsePointsAttr(el.getAttribute('points') || '');
    if (points.length === 0) return;
    const commands: PathCommand[] = [{ code: 'M', x: points[0].x * scale + ox, y: points[0].y * scale + oy }];
    for (let i = 1; i < points.length; i++) {
      commands.push({ code: 'L', x: points[i].x * scale + ox, y: points[i].y * scale + oy });
    }
    shapes.push({
      type: 'polyline', commands,
      matrix: { ...IDENTITY }, matrixScale: 1,
      fill: el.getAttribute('fill') || 'none',
      stroke: el.getAttribute('stroke') || '#000000',
      opacity: parseFloat(el.getAttribute('opacity') || '1'),
      strokeWidth: parseFloat(el.getAttribute('stroke-width') || '1') * scale,
    });
  });
}

function extractLinesLegacy(svgEl: Element, shapes: SVGShape[], scale: number, ox: number, oy: number): void {
  svgEl.querySelectorAll('line').forEach((el) => {
    const x1 = parseFloat(el.getAttribute('x1') || '0') * scale + ox;
    const y1 = parseFloat(el.getAttribute('y1') || '0') * scale + oy;
    const x2 = parseFloat(el.getAttribute('x2') || '0') * scale + ox;
    const y2 = parseFloat(el.getAttribute('y2') || '0') * scale + oy;
    shapes.push({
      type: 'line',
      commands: [{ code: 'M', x: x1, y: y1 }, { code: 'L', x: x2, y: y2 }],
      matrix: { ...IDENTITY }, matrixScale: 1,
      fill: 'none',
      stroke: el.getAttribute('stroke') || '#000000',
      opacity: parseFloat(el.getAttribute('opacity') || '1'),
      strokeWidth: parseFloat(el.getAttribute('stroke-width') || '1') * scale,
    });
  });
}

function parseSVGPathLegacy(pathString: string, scale: number, ox: number, oy: number): PathCommand[] {
  try {
    const parsed = svgPathParser.parseSVG(pathString);
    const absolute = svgPathParser.makeAbsolute(parsed);
    return absolute.map((cmd: any) => transformCommandLegacy(cmd, scale, ox, oy));
  } catch (error) {
    console.error('Error parsing SVG path:', error);
    return [];
  }
}

function transformCommandLegacy(cmd: any, scale: number, ox: number, oy: number): PathCommand {
  const t: PathCommand = { code: cmd.code };
  if (cmd.x  !== undefined) t.x  = cmd.x  * scale + ox;
  if (cmd.y  !== undefined) t.y  = cmd.y  * scale + oy;
  if (cmd.x1 !== undefined) t.x1 = cmd.x1 * scale + ox;
  if (cmd.y1 !== undefined) t.y1 = cmd.y1 * scale + oy;
  if (cmd.x2 !== undefined) t.x2 = cmd.x2 * scale + ox;
  if (cmd.y2 !== undefined) t.y2 = cmd.y2 * scale + oy;
  if (cmd.x0 !== undefined) t.x0 = cmd.x0 * scale + ox;
  if (cmd.y0 !== undefined) t.y0 = cmd.y0 * scale + oy;
  if (cmd.rx !== undefined) t.rx = cmd.rx * scale;
  if (cmd.ry !== undefined) t.ry = cmd.ry * scale;
  if (cmd.xAxisRotation !== undefined) t.xAxisRotation = cmd.xAxisRotation;
  if (cmd.largeArc !== undefined) t.largeArc = cmd.largeArc;
  if (cmd.sweep !== undefined) t.sweep = cmd.sweep;
  return t;
}
