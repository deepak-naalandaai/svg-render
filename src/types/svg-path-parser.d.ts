/**
 * Type definitions for svg-path-parser
 */

declare module 'svg-path-parser' {
  export interface PathCommand {
    code: string;
    command: string;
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
    relative?: boolean;
  }

  export function parseSVG(d: string): PathCommand[];
  export function makeAbsolute(commands: PathCommand[]): PathCommand[];
}

