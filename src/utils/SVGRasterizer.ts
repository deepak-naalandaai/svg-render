/**
 * SVGRasterizer - Converts SVG string to HTMLCanvasElement via browser rendering.
 * The browser resolves all SVG features: fill-rule, transforms, CSS, gradients, masks.
 */

export interface RasterizeResult {
  canvas: HTMLCanvasElement;
  naturalWidth: number;
  naturalHeight: number;
  /** SVG coordinate space width (from viewBox, or equal to naturalWidth if no viewBox) */
  viewBoxWidth: number;
  /** SVG coordinate space height (from viewBox, or equal to naturalHeight if no viewBox) */
  viewBoxHeight: number;
}

/**
 * Rasterize an SVG string to a canvas element at the given DPR.
 * Caller passes DPR — this function does not read window.devicePixelRatio.
 */
export async function rasterizeSVG(
  svgText: string,
  options: { width?: number; height?: number; dpr?: number } = {}
): Promise<RasterizeResult> {
  const dpr = options.dpr ?? 1;

  // Parse SVG to extract dimensions
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgEl = doc.documentElement;

  // Dimension resolution:
  // 1. Try explicit width/height attributes (skip percentage values)
  // 2. Fall back to viewBox [2] and [3]
  // 3. Apply options.width / options.height overrides
  // 4. Fallback to 100x100 if still unknown
  let cssWidth = 0;
  let cssHeight = 0;
  let viewBoxWidth = 0;
  let viewBoxHeight = 0;

  const wAttr = svgEl.getAttribute('width') ?? '';
  const hAttr = svgEl.getAttribute('height') ?? '';

  if (!wAttr.includes('%')) cssWidth  = parseFloat(wAttr)  || 0;
  if (!hAttr.includes('%')) cssHeight = parseFloat(hAttr) || 0;

  // Always parse viewBox — needed for coordinate-space scaling regardless of width/height attrs
  const viewBox = svgEl.getAttribute('viewBox');
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/);
    if (parts.length >= 4) {
      viewBoxWidth  = parseFloat(parts[2]) || 0;
      viewBoxHeight = parseFloat(parts[3]) || 0;
      // Use as fallback if explicit attrs are absent
      if (!cssWidth)  cssWidth  = viewBoxWidth;
      if (!cssHeight) cssHeight = viewBoxHeight;
    }
  }

  if (options.width)  cssWidth  = options.width;
  if (options.height) cssHeight = options.height;

  if (!cssWidth || !cssHeight) {
    console.warn('[SVGRasterizer] Could not determine SVG dimensions, falling back to 100×100');
    cssWidth  = cssWidth  || 100;
    cssHeight = cssHeight || 100;
  }

  // If no viewBox, coordinate space equals pixel space
  if (!viewBoxWidth)  viewBoxWidth  = cssWidth;
  if (!viewBoxHeight) viewBoxHeight = cssHeight;

  // Clone and stamp explicit dimensions so the image element renders at the right size
  const clone = svgEl.cloneNode(true) as Element;
  clone.setAttribute('width',  String(cssWidth));
  clone.setAttribute('height', String(cssHeight));

  const svgString = new XMLSerializer().serializeToString(clone);
  const dataUri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);

  // Load SVG as image (browser engine renders it fully)
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload  = () => resolve();
    img.onerror = () => reject(new Error('[SVGRasterizer] Failed to load SVG as image'));
    img.src = dataUri;
  });

  // Paint to canvas at target DPR
  const canvas = document.createElement('canvas');
  canvas.width  = Math.round(cssWidth  * dpr);
  canvas.height = Math.round(cssHeight * dpr);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('[SVGRasterizer] Could not get 2D context from canvas');

  ctx.scale(dpr, dpr);
  ctx.drawImage(img, 0, 0, cssWidth, cssHeight);

  return { canvas, naturalWidth: cssWidth, naturalHeight: cssHeight, viewBoxWidth, viewBoxHeight };
}
