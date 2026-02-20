/**
 * SVGRasterNode - Renders a pre-rasterized SVG sprite with a path-following mask reveal.
 *
 * Rendering quality: browser rasterization (fill-rule, transforms, CSS all handled natively).
 * Drawing illusion: PixiJS Graphics mask traces the actual SVG path commands progressively.
 * Bezier smoothness: De Casteljau subdivision for correct partial bezier drawing.
 *
 * Coordinate alignment: Each shape carries an SVGMatrix2D (from getCTM()) that maps
 * raw SVG user-unit coordinates → sprite pixel coordinates. Every point is transformed
 * through this matrix before being drawn on the mask.
 */

import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { SVGShape, PathCommand, SVGMatrix2D } from '../utils/SVGPathParser';
import { ChalkSoundGenerator } from '../utils/ChalkSoundGenerator';

interface Point { x: number; y: number }

export class SVGRasterNode {
  public container: Container;
  private sprite: Sprite;
  private mask: Graphics;
  private shapes: SVGShape[];
  private naturalWidth: number;
  private naturalHeight: number;
  private chalkSound: ChalkSoundGenerator;
  private lastSoundFiredAt: number = -1;
  private static readonly SOUND_MILESTONES = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1.0];

  constructor(
    canvas: HTMLCanvasElement,
    naturalWidth: number,
    naturalHeight: number,
    x: number,
    y: number,
    shapes: SVGShape[],
    chalkSound: ChalkSoundGenerator
  ) {
    this.shapes = shapes;
    this.naturalWidth  = naturalWidth;
    this.naturalHeight = naturalHeight;
    this.chalkSound    = chalkSound;

    // Texture from the already-painted canvas — HTMLCanvasElement accepted by PixiJS v8
    const texture = Texture.from(canvas);

    this.sprite = new Sprite(texture);
    this.sprite.width  = naturalWidth;
    this.sprite.height = naturalHeight;
    this.sprite.anchor.set(0, 0);

    // Mask must be in the display list and assigned to the sprite
    this.mask = new Graphics();
    this.sprite.mask = this.mask;

    this.container = new Container();
    this.container.x = x;
    this.container.y = y;
    this.container.addChild(this.sprite);
    this.container.addChild(this.mask); // mask MUST be a child of the container
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  public updateProgress(progress: number): void {
    const p = Math.max(0, Math.min(1, progress));
    this.mask.clear();
    if (p > 0) this.drawMaskAtProgress(p);
    this.maybePlayChalkSound(p);
  }

  public getProgress(): number {
    return this.lastSoundFiredAt; // approximate — not tracked separately
  }

  public destroy(): void {
    this.sprite.mask = null;
    this.mask.destroy();
    this.sprite.texture.destroy(true); // true = also destroy TextureSource (frees canvas GPU binding)
    this.sprite.destroy();
    this.container.destroy({ children: false }); // children already destroyed above
  }

  // ─── Matrix Transform Helper ───────────────────────────────────────────────

  /**
   * Transform a point through an SVGMatrix2D.
   *   x' = a*x + c*y + e
   *   y' = b*x + d*y + f
   */
  private tp(pt: Point, m: SVGMatrix2D): Point {
    return {
      x: m.a * pt.x + m.c * pt.y + m.e,
      y: m.b * pt.x + m.d * pt.y + m.f,
    };
  }

  /**
   * Transform a radius/distance through the matrix scale factor.
   */
  private tr(r: number, m: SVGMatrix2D): number {
    return r * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
  }

  // ─── Mask Drawing ──────────────────────────────────────────────────────────

  private drawMaskAtProgress(progress: number): void {
    const totalShapes = this.shapes.length;
    if (totalShapes === 0) {
      // No shape data — fall back to full rect reveal
      this.mask.rect(0, 0, this.naturalWidth * progress, this.naturalHeight);
      this.mask.fill(0xffffff);
      return;
    }

    const currentShapeIndex = Math.floor(progress * totalShapes);

    // Draw completed shapes fully
    for (let i = 0; i < currentShapeIndex; i++) {
      this.drawShapeMask(this.shapes[i], 1.0);
    }

    // Draw active shape partially
    if (currentShapeIndex < totalShapes) {
      const shapeProgress = (progress * totalShapes) - currentShapeIndex;
      this.drawShapeMask(this.shapes[currentShapeIndex], shapeProgress);
    }
  }

  private drawShapeMask(shape: SVGShape, progress: number): void {
    if (progress < 0.01) return;

    if (shape.type === 'circle' && shape.circle) {
      this.drawCircleMask(shape.circle, shape.matrix, progress);
    } else if (shape.commands) {
      this.drawPathMask(shape.commands, shape.matrix, progress);
    }

    // For shapes with a real fill (not "none"), the fill mask covers the closed interior.
    // For stroke-only shapes, only a stroke mask is used to avoid revealing
    // unrelated raster pixels that happen to fall inside the path's interior.
    const hasFill = shape.fill !== 'none' && shape.fill !== 'transparent';
    const baseStroke = Math.max((shape.strokeWidth || 1) * 1.5, 6);
    const maskStrokeWidth = Math.max(baseStroke, 4);

    if (hasFill) {
      this.mask.fill(0xffffff);
      this.mask.stroke({ width: maskStrokeWidth, color: 0xffffff });
    } else {
      // Stroke-only: no fill — just a thick stroke along the path
      this.mask.stroke({ width: maskStrokeWidth, color: 0xffffff });
    }
  }

  private drawCircleMask(
    circle: { cx: number; cy: number; r: number },
    matrix: SVGMatrix2D,
    progress: number
  ): void {
    const center = this.tp({ x: circle.cx, y: circle.cy }, matrix);
    const radius = this.tr(circle.r, matrix);

    const endAngle = progress * Math.PI * 2;
    this.mask.moveTo(center.x + radius, center.y);
    this.mask.arc(center.x, center.y, radius, 0, endAngle);
    if (progress >= 1.0) this.mask.closePath();
  }

  private drawPathMask(commands: PathCommand[], matrix: SVGMatrix2D, progress: number): void {
    if (commands.length === 0) return;

    const totalCommands    = commands.length;
    const currentCmdIndex  = Math.floor(progress * totalCommands);
    const commandProgress  = (progress * totalCommands) - currentCmdIndex;

    let lastControlPoint: Point | null = null;

    for (let i = 0; i <= currentCmdIndex && i < totalCommands; i++) {
      const cmd      = commands[i];
      const prevCmd  = i > 0 ? commands[i - 1] : null;
      const isLast   = i === currentCmdIndex;
      const cmdProg  = isLast ? commandProgress : 1.0;

      this.executeMaskCommand(cmd, prevCmd, lastControlPoint, cmdProg, matrix);

      // Track last control point for smooth S/T commands
      if (cmd.code === 'C' && cmd.x2 !== undefined && cmd.y2 !== undefined) {
        lastControlPoint = { x: cmd.x2, y: cmd.y2 };
      } else if (cmd.code === 'Q' && cmd.x1 !== undefined && cmd.y1 !== undefined) {
        lastControlPoint = { x: cmd.x1, y: cmd.y1 };
      } else if (cmd.code !== 'S' && cmd.code !== 'T') {
        lastControlPoint = null;
      }
    }
  }

  // ─── Command Execution (mask version) ─────────────────────────────────────

  private executeMaskCommand(
    cmd: PathCommand,
    prevCmd: PathCommand | null,
    lastControlPoint: Point | null,
    progress: number,
    matrix: SVGMatrix2D
  ): void {
    const x = cmd.x ?? 0;
    const y = cmd.y ?? 0;

    switch (cmd.code) {
      case 'M': {
        const p = this.tp({ x, y }, matrix);
        this.mask.moveTo(p.x, p.y);
        break;
      }

      case 'L':
      case 'H':
      case 'V': {
        if (progress < 1.0 && prevCmd?.x !== undefined && prevCmd?.y !== undefined) {
          const interp = {
            x: prevCmd.x + (x - prevCmd.x) * progress,
            y: prevCmd.y + (y - prevCmd.y) * progress,
          };
          const p = this.tp(interp, matrix);
          this.mask.lineTo(p.x, p.y);
        } else {
          const p = this.tp({ x, y }, matrix);
          this.mask.lineTo(p.x, p.y);
        }
        break;
      }

      case 'C': {
        if (cmd.x1 !== undefined && cmd.y1 !== undefined &&
            cmd.x2 !== undefined && cmd.y2 !== undefined) {
          if (progress < 1.0 && prevCmd?.x !== undefined && prevCmd?.y !== undefined) {
            // De Casteljau subdivision — draw only the sub-curve from 0 to t=progress
            const sub = this.splitCubicAtT(
              { x: prevCmd.x, y: prevCmd.y },
              { x: cmd.x1,    y: cmd.y1 },
              { x: cmd.x2,    y: cmd.y2 },
              { x: x,          y: y },
              progress
            );
            // Transform subdivided points through matrix
            const cp1 = this.tp(sub.cp1, matrix);
            const cp2 = this.tp(sub.cp2, matrix);
            const end = this.tp(sub.end, matrix);
            this.mask.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, end.x, end.y);
          } else {
            const cp1 = this.tp({ x: cmd.x1, y: cmd.y1 }, matrix);
            const cp2 = this.tp({ x: cmd.x2, y: cmd.y2 }, matrix);
            const end = this.tp({ x, y }, matrix);
            this.mask.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, end.x, end.y);
          }
        }
        break;
      }

      case 'S': {
        if (cmd.x2 !== undefined && cmd.y2 !== undefined &&
            cmd.x0 !== undefined && cmd.y0 !== undefined) {
          let x1 = cmd.x0;
          let y1 = cmd.y0;
          if (lastControlPoint) {
            x1 = 2 * cmd.x0 - lastControlPoint.x;
            y1 = 2 * cmd.y0 - lastControlPoint.y;
          }
          if (progress < 1.0 && prevCmd?.x !== undefined && prevCmd?.y !== undefined) {
            const sub = this.splitCubicAtT(
              { x: prevCmd.x, y: prevCmd.y },
              { x: x1,         y: y1 },
              { x: cmd.x2,    y: cmd.y2 },
              { x: x,          y: y },
              progress
            );
            const cp1 = this.tp(sub.cp1, matrix);
            const cp2 = this.tp(sub.cp2, matrix);
            const end = this.tp(sub.end, matrix);
            this.mask.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, end.x, end.y);
          } else {
            const cp1 = this.tp({ x: x1, y: y1 }, matrix);
            const cp2 = this.tp({ x: cmd.x2, y: cmd.y2 }, matrix);
            const end = this.tp({ x, y }, matrix);
            this.mask.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, end.x, end.y);
          }
        }
        break;
      }

      case 'Q': {
        if (cmd.x1 !== undefined && cmd.y1 !== undefined) {
          if (progress < 1.0 && prevCmd?.x !== undefined && prevCmd?.y !== undefined) {
            const sub = this.splitQuadraticAtT(
              { x: prevCmd.x, y: prevCmd.y },
              { x: cmd.x1,    y: cmd.y1 },
              { x: x,          y: y },
              progress
            );
            const cp = this.tp(sub.cp, matrix);
            const end = this.tp(sub.end, matrix);
            this.mask.quadraticCurveTo(cp.x, cp.y, end.x, end.y);
          } else {
            const cp = this.tp({ x: cmd.x1, y: cmd.y1 }, matrix);
            const end = this.tp({ x, y }, matrix);
            this.mask.quadraticCurveTo(cp.x, cp.y, end.x, end.y);
          }
        }
        break;
      }

      case 'T': {
        if (cmd.x0 !== undefined && cmd.y0 !== undefined) {
          let x1 = cmd.x0;
          let y1 = cmd.y0;
          if (lastControlPoint) {
            x1 = 2 * cmd.x0 - lastControlPoint.x;
            y1 = 2 * cmd.y0 - lastControlPoint.y;
          }
          if (progress < 1.0 && prevCmd?.x !== undefined && prevCmd?.y !== undefined) {
            const sub = this.splitQuadraticAtT(
              { x: prevCmd.x, y: prevCmd.y },
              { x: x1,         y: y1 },
              { x: x,          y: y },
              progress
            );
            const cp = this.tp(sub.cp, matrix);
            const end = this.tp(sub.end, matrix);
            this.mask.quadraticCurveTo(cp.x, cp.y, end.x, end.y);
          } else {
            const cp = this.tp({ x: x1, y: y1 }, matrix);
            const end = this.tp({ x, y }, matrix);
            this.mask.quadraticCurveTo(cp.x, cp.y, end.x, end.y);
          }
        }
        break;
      }

      case 'A':
        if (cmd.rx !== undefined && cmd.ry !== undefined) {
          this.drawEllipticalArcMask(cmd, progress, matrix);
        }
        break;

      case 'Z':
      case 'z':
        this.mask.closePath();
        break;
    }
  }

  // ─── Elliptical Arc (SVG → canvas center-point conversion) ────────────────

  private drawEllipticalArcMask(cmd: PathCommand, progress: number, matrix: SVGMatrix2D): void {
    const { rx, ry, xAxisRotation, largeArc, sweep, x0, y0, x, y } = cmd;
    if (rx == null || ry == null || x == null || y == null || x0 == null || y0 == null) return;

    if (rx < 0.01 || ry < 0.01) {
      const p = this.tp({ x, y }, matrix);
      this.mask.lineTo(p.x, p.y);
      return;
    }

    // For arcs, we compute the center and arc angles in SVG user-unit space,
    // then transform the resulting points through the matrix.
    // This is an approximation — for non-uniform scales with rotation,
    // the arc becomes an ellipse that isn't perfectly representable with
    // canvas arc(). But for uniform/near-uniform scales, it works well.

    const rotation = ((xAxisRotation || 0) * Math.PI) / 180;
    const dx = (x0 - x) / 2;
    const dy = (y0 - y) / 2;
    const cosRot = Math.cos(rotation);
    const sinRot = Math.sin(rotation);
    const x1Prime =  cosRot * dx + sinRot * dy;
    const y1Prime = -sinRot * dx + cosRot * dy;

    let rxAbs = Math.abs(rx);
    let ryAbs = Math.abs(ry);

    const lambda = (x1Prime * x1Prime) / (rxAbs * rxAbs) +
                   (y1Prime * y1Prime) / (ryAbs * ryAbs);
    if (lambda > 1) {
      rxAbs *= Math.sqrt(lambda);
      ryAbs *= Math.sqrt(lambda);
    }

    const denom = rxAbs * rxAbs * y1Prime * y1Prime + ryAbs * ryAbs * x1Prime * x1Prime;
    if (denom < 1e-6) {
      const p = this.tp({ x, y }, matrix);
      this.mask.lineTo(p.x, p.y);
      return;
    }

    const sign = largeArc !== sweep ? 1 : -1;
    const sq = Math.max(
      0,
      (rxAbs * rxAbs * ryAbs * ryAbs
        - rxAbs * rxAbs * y1Prime * y1Prime
        - ryAbs * ryAbs * x1Prime * x1Prime) / denom
    );
    const coef = sign * Math.sqrt(sq);

    const cxPrime =  coef * ((rxAbs * y1Prime) / ryAbs);
    const cyPrime = -coef * ((ryAbs * x1Prime) / rxAbs);

    const cx = cosRot * cxPrime - sinRot * cyPrime + (x0 + x) / 2;
    const cy = sinRot * cxPrime + cosRot * cyPrime + (y0 + y) / 2;

    const theta1 = Math.atan2((y1Prime - cyPrime) / ryAbs, (x1Prime - cxPrime) / rxAbs);
    const theta2 = Math.atan2((-y1Prime - cyPrime) / ryAbs, (-x1Prime - cxPrime) / rxAbs);

    let dTheta = theta2 - theta1;
    if (sweep && dTheta < 0)  dTheta += 2 * Math.PI;
    if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;

    // Transform center and use matrix scale for radius
    const center = this.tp({ x: cx, y: cy }, matrix);
    const scaledRx = this.tr(rxAbs, matrix);

    // // ─── DEBUG: trace arc calculation ────────────────────────────────────────
    // const arcStartPt = {
    //   x: center.x + scaledRx * Math.cos(theta1),
    //   y: center.y + scaledRx * Math.sin(theta1),
    // };
    // const targetEndAngle = theta1 + dTheta * progress;
    // const arcEndPt = {
    //   x: center.x + scaledRx * Math.cos(targetEndAngle),
    //   y: center.y + scaledRx * Math.sin(targetEndAngle),
    // };
    // const expectedStart = this.tp({ x: x0!, y: y0! }, matrix);
    // const expectedEnd   = this.tp({ x, y }, matrix);

    // console.log(
    //   `[ARC DEBUG] raw:(${x0},${y0})→(${x},${y}) r=${rx}`,
    //   `| center:(${cx.toFixed(1)},${cy.toFixed(1)})→px(${center.x.toFixed(1)},${center.y.toFixed(1)})`,
    //   `| scaledR=${scaledRx.toFixed(1)}`,
    //   `| θ1=${(theta1 * 180 / Math.PI).toFixed(1)}° θ2=${(theta2 * 180 / Math.PI).toFixed(1)}° dθ=${(dTheta * 180 / Math.PI).toFixed(1)}°`,
    //   `| arcStart=(${arcStartPt.x.toFixed(1)},${arcStartPt.y.toFixed(1)}) expected=(${expectedStart.x.toFixed(1)},${expectedStart.y.toFixed(1)})`,
    //   `| arcEnd=(${arcEndPt.x.toFixed(1)},${arcEndPt.y.toFixed(1)}) expected=(${expectedEnd.x.toFixed(1)},${expectedEnd.y.toFixed(1)})`,
    //   `| sweep=${sweep} ccw=${!sweep}`
    // );
    // ─── END DEBUG ───────────────────────────────────────────────────────────

    this.mask.arc(center.x, center.y, scaledRx, theta1, theta1 + dTheta * progress, !sweep);
  }

  // ─── De Casteljau Subdivision ──────────────────────────────────────────────

  private splitCubicAtT(
    p0: Point, p1: Point, p2: Point, p3: Point, t: number
  ): { cp1: Point; cp2: Point; end: Point } {
    const lerp = (a: Point, b: Point, s: number): Point =>
      ({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s });
    const p01  = lerp(p0, p1, t);
    const p12  = lerp(p1, p2, t);
    const p23  = lerp(p2, p3, t);
    const p012 = lerp(p01, p12, t);
    const p123 = lerp(p12, p23, t);
    return { cp1: p01, cp2: p012, end: lerp(p012, p123, t) };
  }

  private splitQuadraticAtT(
    p0: Point, p1: Point, p2: Point, t: number
  ): { cp: Point; end: Point } {
    const lerp = (a: Point, b: Point, s: number): Point =>
      ({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s });
    const p01  = lerp(p0, p1, t);
    const p12  = lerp(p1, p2, t);
    return { cp: p01, end: lerp(p01, p12, t) };
  }

  // ─── Chalk Sound ───────────────────────────────────────────────────────────

  private maybePlayChalkSound(progress: number): void {
    if (!this.chalkSound.isInitialized()) return;
    for (const milestone of SVGRasterNode.SOUND_MILESTONES) {
      if (progress >= milestone && this.lastSoundFiredAt < milestone) {
        this.lastSoundFiredAt = milestone;
        this.chalkSound.playChalkSound();
        return; // at most one sound per updateProgress call
      }
    }
  }
}
