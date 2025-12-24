import { Engine } from '../core/Engine';

export interface CaptureOptions {
  fps: number;
  duration: number;
  outputDir: string;
}

export class FrameCapture {
  private engine: Engine;
  private options: CaptureOptions;

  constructor(engine: Engine, options: CaptureOptions) {
    this.engine = engine;
    this.options = options;
  }

  public async captureFrames(): Promise<string[]> {
    const framePaths: string[] = [];
    const frameInterval = 1 / this.options.fps;
    const totalFrames = Math.ceil(this.options.duration * this.options.fps);

    console.log(`Capturing ${totalFrames} frames at ${this.options.fps} fps...`);

    for (let frameNum = 0; frameNum < totalFrames; frameNum++) {
      const time = frameNum * frameInterval;
      
      // Step timeline to exact time
      this.engine.stepToTime(time);

      // Capture frame
      const blob = await this.captureFrame();
      
      if (blob) {
        // In browser, would save to IndexedDB or memory
        // In Node/Puppeteer, would save to disk
        const framePath = `${this.options.outputDir}/frame_${String(frameNum).padStart(6, '0')}.png`;
        framePaths.push(framePath);
        
        // Progress logging
        if (frameNum % 30 === 0) {
          const progress = ((frameNum / totalFrames) * 100).toFixed(1);
          console.log(`Progress: ${progress}% (${frameNum}/${totalFrames})`);
        }
      }
    }

    console.log('Frame capture complete!');
    return framePaths;
  }

  private async captureFrame(): Promise<Blob | null> {
    const canvas = this.engine.getRenderer().app.canvas as HTMLCanvasElement;
    
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        resolve(blob);
      }, 'image/png');
    });
  }

  // For use with Puppeteer - returns base64 data URL
  public async captureFrameAsDataURL(): Promise<string> {
    const canvas = this.engine.getRenderer().app.canvas as HTMLCanvasElement;
    return canvas.toDataURL('image/png');
  }
}

