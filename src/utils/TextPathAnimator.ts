/**
 * TextPathAnimator - Converts text to vector paths and animates drawing
 * Uses opentype.js for font parsing and path extraction
 */

import { Graphics } from 'pixi.js';
import { audioManager } from './AudioManager';

// opentype.js types (loaded via CDN)
declare const opentype: any;

export interface PathCommand {
  type: 'M' | 'L' | 'C' | 'Q' | 'Z';
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

export interface TextPathConfig {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  color: string;
  fontUrl?: string;
}

export class TextPathAnimator {
  private static fontCache: Map<string, any> = new Map();
  private static readonly DEFAULT_FONT_URL = 
    'https://raw.githubusercontent.com/google/fonts/refs/heads/main/ofl/caveatbrush/CaveatBrush-Regular.ttf';

  private graphics: Graphics;
  private commands: PathCommand[] = [];
  private config: TextPathConfig;
  private lastDrawnIndex = -1;

  constructor(config: TextPathConfig) {
    this.config = config;
    this.graphics = new Graphics();
  }

  /**
   * Load font and convert text to path commands
   */
  public async loadAndPrepare(): Promise<void> {
    const fontUrl = this.config.fontUrl || TextPathAnimator.DEFAULT_FONT_URL;

    // Check cache first
    let font = TextPathAnimator.fontCache.get(fontUrl);

    if (!font) {
      // Load font
      font = await new Promise((resolve, reject) => {
        opentype.load(fontUrl, (err: any, loadedFont: any) => {
          if (err) {
            reject(err);
          } else {
            resolve(loadedFont);
          }
        });
      });

      // Cache the font
      TextPathAnimator.fontCache.set(fontUrl, font);
    }

    // Convert text to path
    const path = font.getPath(
      this.config.text,
      this.config.x,
      this.config.y,
      this.config.fontSize
    );

    // Extract commands
    this.commands = path.commands.map((cmd: any) => {
      const command: PathCommand = {
        type: cmd.type,
      };

      if (cmd.x !== undefined) command.x = cmd.x;
      if (cmd.y !== undefined) command.y = cmd.y;
      if (cmd.x1 !== undefined) command.x1 = cmd.x1;
      if (cmd.y1 !== undefined) command.y1 = cmd.y1;
      if (cmd.x2 !== undefined) command.x2 = cmd.x2;
      if (cmd.y2 !== undefined) command.y2 = cmd.y2;

      return command;
    });
  }

  /**
   * Draw the path progressively based on progress (0 to 1)
   */
  public drawProgress(progress: number): void {
    const currentIndex = Math.floor(progress * this.commands.length);

    if (currentIndex >= this.commands.length) {
      return;
    }

    // Clear and redraw from scratch
    this.graphics.clear();

    // Parse color (support hex format)
    const color = this.parseColor(this.config.color);

    this.graphics.moveTo(0, 0);

    // Draw all commands up to current index
    for (let i = 0; i <= currentIndex; i++) {
      const cmd = this.commands[i];

      // Play chalk sound for new drawing commands (not move or close)
      if (i > this.lastDrawnIndex) {
        if (cmd.type === 'L' || cmd.type === 'C' || cmd.type === 'Q') {
          audioManager.playChalkSound();
        }
      }

      // Execute drawing command
      switch (cmd.type) {
        case 'M':
          this.graphics.moveTo(cmd.x!, cmd.y!);
          break;
        case 'L':
          this.graphics.lineTo(cmd.x!, cmd.y!);
          break;
        case 'C':
          this.graphics.bezierCurveTo(
            cmd.x1!,
            cmd.y1!,
            cmd.x2!,
            cmd.y2!,
            cmd.x!,
            cmd.y!
          );
          break;
        case 'Q':
          this.graphics.quadraticCurveTo(cmd.x1!, cmd.y1!, cmd.x!, cmd.y!);
          break;
        case 'Z':
          this.graphics.closePath();
          break;
      }
    }

    // Stroke the path
    this.graphics.stroke({ width: 3, color: color });

    this.lastDrawnIndex = currentIndex;
  }

  /**
   * Parse color string to number
   */
  private parseColor(colorString: string): number {
    // Remove # if present
    const hex = colorString.replace('#', '');
    return parseInt(hex, 16);
  }

  /**
   * Get the Graphics object for rendering
   */
  public getGraphics(): Graphics {
    return this.graphics;
  }

  /**
   * Get total number of commands (for progress calculation)
   */
  public getCommandCount(): number {
    return this.commands.length;
  }

  /**
   * Clean up resources
   */
  public destroy(): void {
    this.graphics.destroy();
    this.commands = [];
  }

  /**
   * Reset animation state
   */
  public reset(): void {
    this.lastDrawnIndex = -1;
    this.graphics.clear();
  }
}

