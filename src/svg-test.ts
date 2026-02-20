
/**
 * SVG Raster Test — interactive paste-and-animate playground.
 * Open at /svg-test.html during `npm run dev`.
 */

import { Application } from 'pixi.js';
import { rasterizeSVG, RasterizeResult } from './utils/SVGRasterizer';
import { SVGRasterNode } from './drawables/SVGRasterNode';
import { parseSVGToShapes } from './utils/SVGPathParser';
import { ChalkSoundGenerator } from './utils/ChalkSoundGenerator';

// ── Preset SVGs ──────────────────────────────────────────────────────────────

const PRESETS: Record<string, string> = {

  heart: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="90" viewBox="0 0 100 90">
  <path fill="#e74c3c" stroke="#c0392b" stroke-width="2"
    d="M50,80
       C30,65 5,50 5,28
       C5,12 18,2 33,2
       C41,2 48,7 50,12
       C52,7 59,2 67,2
       C82,2 95,12 95,28
       C95,50 70,65 50,80 Z"/>
</svg>`,

  donut: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <path fill-rule="evenodd" fill="#3498db" stroke="#2980b9" stroke-width="2"
    d="M50,5  A45,45 0 0,1 50,95 A45,45 0 0,1 50,5  Z
       M50,30 A20,20 0 0,1 50,70 A20,20 0 0,1 50,30 Z"/>
</svg>`,

  star: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <polygon fill="#f1c40f" stroke="#e67e22" stroke-width="2"
    points="50,5 61,35 95,35 68,57 79,91 50,70 21,91 32,57 5,35 39,35"/>
</svg>`,

  arrows: `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80">
  <g fill="#2ecc71" stroke="#27ae60" stroke-width="1.5">
    <polygon points="10,30 50,10 50,22 110,22 110,38 50,38 50,50"/>
    <polygon points="110,50 70,70 70,58 10,58 10,42 70,42 70,30"/>
  </g>
</svg>`,

  smiley: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <circle cx="50" cy="50" r="45" fill="#f9ca24" stroke="#f0932b" stroke-width="2"/>
  <circle cx="35" cy="38" r="6" fill="#333"/>
  <circle cx="65" cy="38" r="6" fill="#333"/>
  <path fill="none" stroke="#333" stroke-width="3" stroke-linecap="round"
    d="M30,62 Q50,80 70,62"/>
</svg>`,

  bezier: `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="100" viewBox="0 0 140 100">
  <path fill="none" stroke="#e056fd" stroke-width="3" stroke-linecap="round"
    d="M10,90 C10,10 60,10 70,50 C80,90 130,90 130,10"/>
  <path fill="none" stroke="#ff9f43" stroke-width="3" stroke-linecap="round"
    d="M10,10 Q70,100 130,10"/>
  <circle cx="10"  cy="90" r="4" fill="#e056fd"/>
  <circle cx="130" cy="10" r="4" fill="#e056fd"/>
  <circle cx="10"  cy="10" r="4" fill="#ff9f43"/>
  <circle cx="130" cy="10" r="4" fill="#ff9f43"/>
</svg>`,
};

// ── Main ─────────────────────────────────────────────────────────────────────

void (async () => {
  // DOM refs
  const canvasWrap   = document.getElementById('canvas-wrap')    as HTMLDivElement;
  const canvasHint   = document.getElementById('canvas-hint')    as HTMLDivElement;
  const svgInput     = document.getElementById('svg-input')      as HTMLTextAreaElement;
  const scaleInput   = document.getElementById('scale')          as HTMLInputElement;
  const scaleVal     = document.getElementById('scale-val')      as HTMLSpanElement;
  const durationInput = document.getElementById('duration')      as HTMLInputElement;
  const durVal       = document.getElementById('dur-val')        as HTMLSpanElement;
  const loopInput    = document.getElementById('loop')           as HTMLInputElement;
  const btnAnimate   = document.getElementById('btn-animate')    as HTMLButtonElement;
  const btnPause     = document.getElementById('btn-pause')      as HTMLButtonElement;
  const btnReset     = document.getElementById('btn-reset')      as HTMLButtonElement;
  const statusText   = document.getElementById('status-text')    as HTMLDivElement;
  const progressBar  = document.getElementById('progress-bar')   as HTMLDivElement;

  // Set default SVG
  svgInput.value = PRESETS['heart'];

  // PixiJS setup
  const W = canvasWrap.clientWidth  || 800;
  const H = canvasWrap.clientHeight || 600;

  const app = new Application();
  await app.init({
    background: '#1a1a2e',
    width: W,
    height: H,
    antialias: true,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  });
  canvasWrap.appendChild(app.canvas);
  canvasHint.style.display = 'none';

  const chalkSound = new ChalkSoundGenerator();
  let currentNode: SVGRasterNode | null = null;
  let animRaf = 0;
  let isPaused = false;
  let pausedElapsed = 0; // elapsed time when paused

  // ── Slider displays ────────────────────────────────────────────────────────
  scaleInput.addEventListener('input',    () => { scaleVal.textContent = scaleInput.value; });
  durationInput.addEventListener('input', () => { durVal.textContent   = durationInput.value; });

  // ── Preset buttons ─────────────────────────────────────────────────────────
  document.querySelectorAll<HTMLButtonElement>('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset['preset'] ?? '';
      if (PRESETS[key]) svgInput.value = PRESETS[key];
    });
  });

  // ── Pause ──────────────────────────────────────────────────────────────────
  btnPause.addEventListener('click', () => {
    if (!currentNode) return;
    isPaused = !isPaused;
    btnPause.textContent = isPaused ? '▶ Resume' : '⏸ Pause';
    if (isPaused) {
      cancelAnimationFrame(animRaf);
      statusText.textContent += ' [PAUSED]';
    }
  });

  // ── Reset ──────────────────────────────────────────────────────────────────
  const resetAnim = () => {
    cancelAnimationFrame(animRaf);
    isPaused = false;
    pausedElapsed = 0;
    btnPause.textContent = '⏸ Pause';
    btnPause.disabled = true;
    if (currentNode) {
      app.stage.removeChild(currentNode.container);
      currentNode.destroy();
      currentNode = null;
    }
    progressBar.style.width = '0%';
    statusText.textContent = 'Ready';
  };

  btnReset.addEventListener('click', resetAnim);

  // ── Animate ────────────────────────────────────────────────────────────────
  btnAnimate.addEventListener('click', () => {
    void runAnimate();
  });

  async function runAnimate(): Promise<void> {
    resetAnim();
    chalkSound.initialize();

    const svgText = svgInput.value.trim();
    if (!svgText) {
      statusText.textContent = 'Paste an SVG first!';
      return;
    }

    const scale    = parseFloat(scaleInput.value)    || 1;
    const duration = parseFloat(durationInput.value) || 3;
    const loop     = loopInput.checked;

    btnAnimate.disabled = true;
    statusText.textContent = 'Rasterizing…';

    let result: RasterizeResult;
    try {
      result = await rasterizeSVG(svgText, { dpr: window.devicePixelRatio || 1 });
    } catch (e) {
      statusText.textContent = `Raster error: ${String(e)}`;
      btnAnimate.disabled = false;
      return;
    }

    const displayW = result.naturalWidth  * scale;
    const displayH = result.naturalHeight * scale;

    // getCTM() handles viewBox→pixel mapping, nested <g> transforms, and preserveAspectRatio.
    // We just pass the target display dimensions so the matrix maps directly to sprite space.
    const { shapes } = parseSVGToShapes(svgText, displayW, displayH);

    // Center in canvas
    const x = Math.max(0, (W - displayW) / 2);
    const y = Math.max(0, (H - displayH) / 2);

    currentNode = new SVGRasterNode(
      result.canvas, displayW, displayH,
      x, y,
      shapes, chalkSound
    );
    app.stage.addChild(currentNode.container);

    statusText.textContent =
      `${result.naturalWidth}×${result.naturalHeight}px · scale ${scale}× · ${shapes.length} shape${shapes.length !== 1 ? 's' : ''}`;

    btnAnimate.disabled = false;
    btnPause.disabled = false;
    isPaused = false;
    pausedElapsed = 0;
    btnPause.textContent = '⏸ Pause';

    let startTime = performance.now();
    const node = currentNode;

    const animate = (): void => {
      if (isPaused) {
        // Store how far we were so we can resume from here
        pausedElapsed = (performance.now() - startTime) / 1000;
        return; // don't schedule next frame
      }

      // If resuming from pause, adjust startTime so elapsed stays continuous
      if (pausedElapsed > 0) {
        startTime = performance.now() - pausedElapsed * 1000;
        pausedElapsed = 0;
      }

      const elapsed = (performance.now() - startTime) / 1000;
      let p = Math.min(elapsed / duration, 1);

      node.updateProgress(p);
      progressBar.style.width = `${p * 100}%`;

      if (p >= 1 && loop) {
        startTime = performance.now();
        p = 0;
      }

      if (p < 1 || loop) {
        animRaf = requestAnimationFrame(animate);
      }
    };

    animRaf = requestAnimationFrame(animate);
  }
})();
