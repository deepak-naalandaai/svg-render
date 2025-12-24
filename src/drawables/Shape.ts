import { Graphics } from 'pixi.js';
import { ShapeAction } from '../types';

export class Shape {
  public graphics: Graphics;
  private config: ShapeAction;

  constructor(config: ShapeAction) {
    this.config = config;
    this.graphics = new Graphics();
    this.draw();
  }

  private draw(): void {
    this.graphics.clear();

    switch (this.config.shape) {
      case 'circle':
        this.drawCircle();
        break;
      case 'rectangle':
        this.drawRectangle();
        break;
      case 'ellipse':
        this.drawEllipse();
        break;
      case 'polygon':
        this.drawPolygon();
        break;
    }
  }

  private drawCircle(): void {
    const radius = this.config.radius || 50;
    this.graphics.circle(this.config.x, this.config.y, radius);
    
    if (this.config.fill) {
      this.graphics.fill(this.config.color);
    } else {
      this.graphics.stroke({
        width: 2,
        color: this.config.color,
      });
    }
  }

  private drawRectangle(): void {
    const width = this.config.width || 100;
    const height = this.config.height || 100;
    
    this.graphics.rect(
      this.config.x - width / 2,
      this.config.y - height / 2,
      width,
      height
    );
    
    if (this.config.fill) {
      this.graphics.fill(this.config.color);
    } else {
      this.graphics.stroke({
        width: 2,
        color: this.config.color,
      });
    }
  }

  private drawEllipse(): void {
    const width = this.config.width || 100;
    const height = this.config.height || 50;
    
    this.graphics.ellipse(this.config.x, this.config.y, width / 2, height / 2);
    
    if (this.config.fill) {
      this.graphics.fill(this.config.color);
    } else {
      this.graphics.stroke({
        width: 2,
        color: this.config.color,
      });
    }
  }

  private drawPolygon(): void {
    if (!this.config.points || this.config.points.length < 3) return;

    const points = this.config.points.flat();
    this.graphics.poly(points);
    
    if (this.config.fill) {
      this.graphics.fill(this.config.color);
    } else {
      this.graphics.stroke({
        width: 2,
        color: this.config.color,
      });
    }
  }

  public destroy(): void {
    this.graphics.destroy();
  }
}

