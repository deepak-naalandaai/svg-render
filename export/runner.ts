/**
 * Export Runner - Puppeteer-based video export
 * This script runs in Node.js and uses Puppeteer to render frames
 */

import puppeteer from 'puppeteer';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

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
  serverUrl: string;
}

/**
 * Check if the dev server is running at the given URL
 */
async function checkServerRunning(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: 'HEAD' });
    return response.ok;
  } catch {
    return false;
  }
}

async function exportVideo(config: ExportConfig) {
  console.log('🎬 Starting video export...');
  console.log(`Project: ${config.projectPath}`);
  console.log(`Output: ${config.outputPath}`);
  console.log(`Resolution: ${config.resolution.width}x${config.resolution.height} @ ${config.fps}fps`);

  // Check if project file exists
  if (!fs.existsSync(config.projectPath)) {
    throw new Error(`Project file not found: ${config.projectPath}`);
  }

  // Check if dev server is running
  console.log(`\n🔍 Checking if dev server is running at ${config.serverUrl}...`);
  const serverRunning = await checkServerRunning(config.serverUrl);
  if (!serverRunning) {
    throw new Error(
      `Dev server is not running at ${config.serverUrl}.\n` +
      `Please start it first with: bun run dev`
    );
  }
  console.log('✅ Dev server is running');

  // Create output directory
  if (!fs.existsSync(config.outputDir)) {
    fs.mkdirSync(config.outputDir, { recursive: true });
  }

  // Launch headless browser
  console.log('\n🚀 Launching headless browser...');
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: false, // Use headed mode for WebGL support
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--window-size=1920,1080',
      ],
    });
  } catch (error: any) {
    throw new Error(`Failed to launch Puppeteer browser: ${error.message}`);
  }

  try {
    const page = await browser.newPage();
    
    // Log browser console messages for debugging
    page.on('console', (msg) => {
      const type = msg.type();
      const text = msg.text();
      // Skip JSHandle logs (these are PixiJS internal logs)
      if (text.startsWith('JSHandle@')) return;
      
      if (type === 'error') {
        console.error(`  [Browser Error]: ${text}`);
      } else if (type === 'warning') {
        console.warn(`  [Browser Warning]: ${text}`);
      } else if (type === 'log') {
        console.log(`  [Browser]: ${text}`);
      }
    });

    page.on('pageerror', (error) => {
      console.error(`  [Page Error]: ${error.message}\n${error.stack || ''}`);
    });

    // Set viewport to exact resolution
    await page.setViewport({
      width: config.resolution.width,
      height: config.resolution.height,
      deviceScaleFactor: 1,
    });

    // Load project
    console.log('\n📂 Loading project file...');
    const projectData = fs.readFileSync(config.projectPath, 'utf-8');
    let project;
    try {
      project = JSON.parse(projectData);
    } catch (error: any) {
      throw new Error(`Failed to parse project JSON: ${error.message}`);
    }
    
    const duration = project.meta?.duration;
    if (typeof duration !== 'number' || duration <= 0) {
      throw new Error(`Invalid project duration: ${duration}. Check project.meta.duration`);
    }
    console.log(`   Duration: ${duration}s`);

    // Inject export mode script
    await page.evaluateOnNewDocument((projectJson) => {
      (window as any).__EXPORT_MODE__ = true;
      (window as any).__PROJECT__ = projectJson;
    }, project);

    // Navigate to app
    console.log('\n🌐 Loading application...');
    try {
      await page.goto(config.serverUrl, { waitUntil: 'networkidle0', timeout: 30000 });
    } catch (error: any) {
      throw new Error(`Failed to load page at ${config.serverUrl}: ${error.message}`);
    }

    // Wait for engine to initialize
    console.log('⏳ Waiting for engine to initialize...');
    try {
      await page.waitForFunction(() => (window as any).__ENGINE_READY__ === true, {
        timeout: 30000,
      });
    } catch (error: any) {
      throw new Error(
        `Engine failed to initialize within 30s.\n` +
        `Make sure src/index.ts sets window.__ENGINE_READY__ = true after initialization.\n` +
        `Original error: ${error.message}`
      );
    }

    console.log('✅ Engine initialized');

    // Render frames
    const frameInterval = 1 / config.fps;
    const totalFrames = Math.ceil(duration * config.fps);

    console.log(`\n🎞️  Rendering ${totalFrames} frames...`);

    for (let frameNum = 0; frameNum < totalFrames; frameNum++) {
      const time = frameNum * frameInterval;

      // Step timeline to exact time
      await page.evaluate((t) => {
        (window as any).__ENGINE__.stepToTime(t);
      }, time);

      // Small delay to ensure render completes
      await new Promise(resolve => setTimeout(resolve, 10));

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
  } finally {
    // Always close browser
    await browser.close();
  }

  // Encode video with FFmpeg
  console.log('\n🎥 Encoding video with FFmpeg...');
  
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
    await execAsync(ffmpegCmd);
    console.log('✅ Video encoding complete!');
    console.log(`📹 Output: ${config.outputPath}`);
  } catch (error: any) {
    throw new Error(`FFmpeg encoding failed: ${error.message}\nMake sure FFmpeg is installed.`);
  }

  // Clean up frame files
  console.log('\n🧹 Cleaning up temporary frames...');
  const files = fs.readdirSync(config.outputDir);
  for (const file of files) {
    if (file.endsWith('.png')) {
      fs.unlinkSync(path.join(config.outputDir, file));
    }
  }

  console.log('\n✨ Export complete!');
}

// Parse CLI arguments
function parseArgs(): { projectPath: string; outputPath: string } {
  const args = process.argv.slice(2);
  let projectPath: string | undefined;
  let outputPath: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--project' || arg === '-p') {
      projectPath = args[++i];
    } else if (arg === '--output' || arg === '-o') {
      outputPath = args[++i];
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Usage: bun run export/runner.ts [options]

Options:
  -p, --project <path>  Path to the compiled project JSON file (required)
  -o, --output <path>   Path for the output video file (required)
  -h, --help            Show this help message

Example:
  bun run export/runner.ts -p ./src/examples/project-compiled.json -o ./output/video.mp4
`);
      process.exit(0);
    }
  }

  if (!projectPath) {
    console.error('Error: --project (-p) is required');
    process.exit(1);
  }

  if (!outputPath) {
    console.error('Error: --output (-o) is required');
    process.exit(1);
  }

  return { projectPath, outputPath };
}

// Main execution
async function main() {
  const { projectPath, outputPath } = parseArgs();

  const config: ExportConfig = {
    projectPath,
    outputPath,
    fps: 30,
    resolution: {
      width: 1920,
      height: 1080,
    },
    outputDir: './output/frames',
    serverUrl: 'http://localhost:3000',
  };

  try {
    await exportVideo(config);
  } catch (error: any) {
    console.error('\n❌ Export failed:', error.message || error);
    process.exit(1);
  }
}

// ESM-compatible entry point check
const __filename = fileURLToPath(import.meta.url);
const isMainModule = process.argv[1] === __filename || 
                     process.argv[1]?.endsWith('/runner.ts') ||
                     process.argv[1]?.endsWith('\\runner.ts');

if (isMainModule) {
  main();
}

export { exportVideo };
