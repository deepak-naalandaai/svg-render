import { Engine } from './core/Engine';
import { Project } from './types';
// import exampleProject from './examples/draw-animation-example.json';
// import exampleProject from './examples/svg-animation-example.json';
// import exampleProject from './examples/train-song-animation-1.json';
// import exampleProject from './examples/accounting-explainer-animation.json';
// import exampleProject from './examples/accounting-explainer-animation.json';
// import exampleProject from './examples/test-svg-file.json';
// import exampleProject from './examples/layout-spec-example-compiled.json';
// import exampleProject from './examples/script-accounting-concepts-w-examples-0-layout-compiled.json';
// import exampleProject from './examples/script-accounting-concepts-w-examples-0-lecture-layout-compiled.json';
// import exampleProject from './examples/script-ac-1-drawing-layout-compiled.json';
// import exampleProject from './examples/script-ac-1-part-1-layout-compiled.json';
// import exampleProject from './examples/script-ac-1-part-2-layout-compiled.json';
// import exampleProject from './examples/script-ac-1-part-3-layout-compiled.json';
import exampleProject from './examples/svg-feature-test.json';
// import exampleProject from './examples/script-ac-1-part-4-layout-compiled.json';
// import exampleProject from './examples/script-ac-1-part-5-layout-compiled.json';
// import exampleProject from './examples/script-ac-1-part-6-layout-compiled.json';
// import exampleProject from './examples/script-ac-1-part-7-layout-compiled.json';
// import exampleProject from './examples/script-ac-1-part-8-layout-compiled.json';
// import exampleProject from './examples/script-ac-1-part-9-layout-compiled.json';
// import exampleProject from './examples/script-balance-sheet-example-layout-compiled.json';
// import exampleProject from './examples/svg-raster-test.json';

import { audioManager } from './utils/AudioManager';
import { FontRegistry } from './utils/FontRegistry';

// Declare global window properties for export mode
declare global {
  interface Window {
    __EXPORT_MODE__?: boolean;
    __PROJECT__?: Project;
    __ENGINE__?: Engine;
    __ENGINE_READY__?: boolean;
  }
}

// Check if we're in export mode (set by Puppeteer before page load)
const isExportMode = (): boolean => {
  return window.__EXPORT_MODE__ === true;
};

// Get the project to use (injected project in export mode, or default)
const getProject = (): Project => {
  if (isExportMode() && window.__PROJECT__) {
    console.log('[Export Mode] Using injected project');
    return window.__PROJECT__;
  }
  return exampleProject as Project;
};

// Main application
class App {
  private engine: Engine;
  private isPlaying: boolean = false;
  private audioInitialized: boolean = false;
  private exportMode: boolean;

  constructor(project: Project) {
    this.exportMode = isExportMode();
    
    this.engine = new Engine({
      canvasId: 'canvas-container',
      project: project,
      renderMode: { type: 'live' },
    });

    // Only setup UI in normal mode (not export mode)
    if (!this.exportMode) {
      this.setupUI();
    }
  }

  public async init(): Promise<void> {
    await this.engine.initialize();
    
    if (!this.exportMode) {
      this.updateTimeDisplay();
      console.log('App initialized successfully!');
      console.log('📝 Available fonts:', FontRegistry.getAvailableFonts().join(', '));
    } else {
      console.log('[Export Mode] Engine initialized');
    }
  }

  public getEngine(): Engine {
    return this.engine;
  }

  private setupUI(): void {
    // Play/Pause button
    const playPauseBtn = document.getElementById('play-pause') as HTMLButtonElement;
    playPauseBtn?.addEventListener('click', () => this.togglePlayPause());

    // Restart button
    const restartBtn = document.getElementById('restart') as HTMLButtonElement;
    restartBtn?.addEventListener('click', () => this.restart());

    // Toggle Grid button
    const toggleGridBtn = document.getElementById('toggle-grid') as HTMLButtonElement;
    toggleGridBtn?.addEventListener('click', () => this.toggleGrid());

    // Speed control
    const speedSelect = document.getElementById('speed') as HTMLSelectElement;
    speedSelect?.addEventListener('change', (e) => {
      const speed = parseFloat((e.target as HTMLSelectElement).value);
      this.engine.setSpeed(speed);
    });

    // Timeline scrubbing
    const timeline = document.getElementById('timeline') as HTMLDivElement;
    timeline?.addEventListener('click', (e) => {
      const rect = timeline.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const progress = x / rect.width;
      this.engine.seekToProgress(progress);
      this.updateTimeDisplay();
    });

    // Update UI during playback
    this.engine.onTimeUpdate((_time) => {
      this.updateTimeDisplay();
    });

    // Start update loop
    this.startUpdateLoop();
  }

  private togglePlayPause(): void {
    // Initialize audio on first user interaction
    if (!this.audioInitialized) {
      audioManager.initialize();
      this.audioInitialized = true;
    }

    if (this.isPlaying) {
      this.engine.pause();
      this.isPlaying = false;
      this.updatePlayButton('Play');
    } else {
      this.engine.play();
      this.isPlaying = true;
      this.updatePlayButton('Pause');
    }
  }

  private restart(): void {
    // Initialize audio on first user interaction
    if (!this.audioInitialized) {
      audioManager.initialize();
      this.audioInitialized = true;
    }

    this.engine.restart();
    this.isPlaying = true;
    this.updatePlayButton('Pause');
  }

  private toggleGrid(): void {
    const renderer = this.engine.getRenderer();
    renderer.toggleGrid();
    
    // Update button style to show active state
    const toggleGridBtn = document.getElementById('toggle-grid') as HTMLButtonElement;
    if (toggleGridBtn) {
      if (renderer.isGridVisible()) {
        toggleGridBtn.classList.add('active');
      } else {
        toggleGridBtn.classList.remove('active');
      }
    }
  }

  private updatePlayButton(text: string): void {
    const btn = document.getElementById('play-pause') as HTMLButtonElement;
    if (btn) btn.textContent = text;
  }

  private updateTimeDisplay(): void {
    const currentTime = this.engine.getCurrentTime();
    const duration = this.engine.getDuration();
    const progress = this.engine.getProgress();

    // Update time display
    const timeDisplay = document.getElementById('time-display');
    if (timeDisplay) {
      timeDisplay.textContent = `${this.formatTime(currentTime)} / ${this.formatTime(duration)}`;
    }

    // Update progress bar
    const progressBar = document.getElementById('timeline-progress');
    if (progressBar) {
      progressBar.style.width = `${progress * 100}%`;
    }

    // Check if finished
    if (progress >= 0.999 && this.isPlaying) {
      this.isPlaying = false;
      this.updatePlayButton('Play');
    }
  }

  private formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  private startUpdateLoop(): void {
    const update = () => {
      if (this.isPlaying) {
        this.updateTimeDisplay();
      }
      requestAnimationFrame(update);
    };
    requestAnimationFrame(update);
  }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', async () => {
  try {
    const project = getProject();
    const app = new App(project);
    await app.init();
    
    // Expose engine for export mode
    window.__ENGINE__ = app.getEngine();
    window.__ENGINE_READY__ = true;
    
    if (isExportMode()) {
      console.log('[Export Mode] Ready for frame capture');
    }
  } catch (error) {
    console.error('Failed to initialize app:', error);
    // Still set ready flag so export mode can detect the failure
    window.__ENGINE_READY__ = false;
  }
});
