/**
 * Export Runner - Puppeteer-based video export
 * This script runs in Node.js and uses Puppeteer to render frames
 */

import puppeteer from 'puppeteer';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';

const execAsync = promisify(exec);

interface ExportConfig {
  projectPath: string;
  outputPath: string;
  fps: number;
  resolution: {
    width: number;
    height: number;
  };
  outputDir: string;
}

async function exportVideo(config: ExportConfig) {
  console.log('🎬 Starting video export...');
  console.log(`Project: ${config.projectPath}`);
  console.log(`Output: ${config.outputPath}`);
  console.log(`Resolution: ${config.resolution.width}x${config.resolution.height} @ ${config.fps}fps`);

  // Create output directory
  if (!fs.existsSync(config.outputDir)) {
    fs.mkdirSync(config.outputDir, { recursive: true });
  }

  // Launch headless browser
  console.log('🚀 Launching headless browser...');
  const browser = await puppeteer.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
    ],
  });

  const page = await browser.newPage();
  
  // Set viewport to exact resolution
  await page.setViewport({
    width: config.resolution.width,
    height: config.resolution.height,
    deviceScaleFactor: 1,
  });

  // Load project
  const projectData = fs.readFileSync(config.projectPath, 'utf-8');
  const project = JSON.parse(projectData);
  const duration = project.meta.duration;

  // Inject export mode script
  await page.evaluateOnNewDocument((projectJson) => {
    (window as any).__EXPORT_MODE__ = true;
    (window as any).__PROJECT__ = projectJson;
  }, project);

  // Navigate to app
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle0' });

  // Wait for engine to initialize
  await page.waitForFunction(() => (window as any).__ENGINE_READY__ === true, {
    timeout: 10000,
  });

  console.log('✅ Engine initialized');

  // Render frames
  const frameInterval = 1 / config.fps;
  const totalFrames = Math.ceil(duration * config.fps);

  console.log(`🎞️  Rendering ${totalFrames} frames...`);

  for (let frameNum = 0; frameNum < totalFrames; frameNum++) {
    const time = frameNum * frameInterval;

    // Step timeline to exact time
    await page.evaluate((t) => {
      (window as any).__ENGINE__.stepToTime(t);
    }, time);

    // Capture screenshot
    const framePath = path.join(
      config.outputDir,
      `frame_${String(frameNum).padStart(6, '0')}.png`
    );

    await page.screenshot({
      path: framePath,
      omitBackground: false,
    });

    // Progress logging
    if (frameNum % 30 === 0 || frameNum === totalFrames - 1) {
      const progress = ((frameNum / totalFrames) * 100).toFixed(1);
      console.log(`   Progress: ${progress}% (${frameNum + 1}/${totalFrames})`);
    }
  }

  console.log('✅ Frame capture complete');

  // Close browser
  await browser.close();

  // Encode video with FFmpeg
  console.log('🎥 Encoding video with FFmpeg...');
  
  const inputPattern = path.join(config.outputDir, 'frame_%06d.png');
  const ffmpegCmd = [
    'ffmpeg',
    '-y',
    `-framerate ${config.fps}`,
    `-i "${inputPattern}"`,
    '-c:v libx264',
    '-preset slow',
    '-crf 18',
    '-pix_fmt yuv420p',
    `-s ${config.resolution.width}x${config.resolution.height}`,
    `"${config.outputPath}"`,
  ].join(' ');

  console.log(`Running: ${ffmpegCmd}`);

  try {
    const { stdout, stderr } = await execAsync(ffmpegCmd);
    console.log('✅ Video encoding complete!');
    console.log(`📹 Output: ${config.outputPath}`);
  } catch (error) {
    console.error('❌ FFmpeg error:', error);
    throw error;
  }

  // Clean up frame files
  console.log('🧹 Cleaning up temporary frames...');
  const files = fs.readdirSync(config.outputDir);
  for (const file of files) {
    if (file.endsWith('.png')) {
      fs.unlinkSync(path.join(config.outputDir, file));
    }
  }

  console.log('✨ Export complete!');
}

// Main execution
async function main() {
  const config: ExportConfig = {
    projectPath: './src/examples/example-project.json',
    outputPath: './output/export.mp4',
    fps: 30,
    resolution: {
      width: 1920,
      height: 1080,
    },
    outputDir: './output/frames',
  };

  try {
    await exportVideo(config);
  } catch (error) {
    console.error('Export failed:', error);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

export { exportVideo };

