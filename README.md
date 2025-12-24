# Blackboard Explainer Engine

A high-performance, deterministic, web-based blackboard explanation engine for creating educational content with hand-drawn style animations.

## Features

- ✨ **Hand-drawn Rendering** - Procedural stroke generation with chalk and marker styles
- 🎬 **Timeline-based Animation** - GSAP-powered deterministic animations
- 🎨 **WebGL Rendering** - Hardware-accelerated via PixiJS
- 📹 **MP4 Export** - Export to video with frame-perfect accuracy
- 📝 **JSON-driven** - All content defined in a human-readable project file
- 🎯 **Deterministic** - Identical output across playback and export

## Architecture

```
Project JSON
     ↓
Project Loader
     ↓
GSAP Master Timeline
     ↓
PixiJS Scene Graph (6 Layers)
     ↓
WebGL Renderer
```

### Layer System

1. **Background Layer** - Background colors/images
2. **Stroke Layer** - Hand-drawn paths
3. **Shape Layer** - Geometric shapes
4. **Text Layer** - Text rendering
5. **Media Layer** - Images and video
6. **Overlay Layer** - UI elements, cursors, highlights

## Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build
```

## Usage

### Browser Playback

1. Start the dev server: `npm run dev`
2. Open http://localhost:3000
3. Use the playback controls to play/pause/seek

### Project Structure

Projects are defined in JSON format:

```json
{
  "meta": {
    "title": "My Explainer",
    "version": "1.0",
    "resolution": { "width": 1920, "height": 1080 },
    "fps": 30,
    "duration": 10,
    "backgroundColor": "#1a1a2e"
  },
  "assets": {
    "images": [],
    "videos": [],
    "audio": []
  },
  "scenes": [
    {
      "id": "scene1",
      "name": "Introduction",
      "startTime": 0,
      "duration": 10,
      "actions": [
        {
          "type": "stroke",
          "id": "line1",
          "path": [[100, 100], [200, 200]],
          "style": "chalk",
          "color": "#ffffff",
          "width": 4,
          "startTime": 0,
          "duration": 1,
          "seed": 42
        }
      ]
    }
  ]
}
```

### Setting Up Assets

Before using images, videos, or audio, you must define them in the `assets` section:

```json
{
  "meta": { ... },
  "assets": {
    "images": [
      {
        "id": "logo",
        "path": "./assets/images/logo.png"
      },
      {
        "id": "diagram",
        "path": "./assets/images/diagram.jpg"
      }
    ],
    "videos": [
      {
        "id": "demo-clip",
        "path": "./assets/videos/demo.mp4"
      }
    ],
    "audio": [
      {
        "id": "background-music",
        "path": "./assets/audio/bgm.mp3"
      },
      {
        "id": "narration",
        "path": "./assets/audio/voiceover.wav"
      }
    ]
  },
  "scenes": [ ... ]
}
```

Then reference these assets by their `id` in your actions.

### Action Types

#### Stroke (Hand-drawn paths)
```json
{
  "type": "stroke",
  "id": "stroke1",
  "path": [[x1, y1], [x2, y2], ...],
  "style": "chalk" | "marker",
  "color": "#ffffff",
  "width": 4,
  "startTime": 0,
  "duration": 2,
  "seed": 42
}
```

#### Shape
```json
{
  "type": "shape",
  "id": "circle1",
  "shape": "circle" | "rectangle" | "ellipse" | "polygon",
  "x": 100,
  "y": 100,
  "radius": 50,
  "color": "#ffffff",
  "fill": true,
  "startTime": 0,
  "duration": 5
}
```

#### Text
```json
{
  "type": "text",
  "id": "title",
  "text": "Hello World",
  "x": 100,
  "y": 100,
  "fontSize": 48,
  "fontFamily": "Arial",
  "color": "#ffffff",
  "startTime": 0,
  "duration": 5,
  "animationType": "fade" | "typewriter" | "none"
}
```

#### Image
```json
{
  "type": "image",
  "id": "img1",
  "assetId": "logo",
  "x": 100,
  "y": 100,
  "width": 200,
  "height": 200,
  "startTime": 0,
  "duration": 5,
  "animationType": "fade" | "scale" | "none"
}
```

**Complete example with assets:**
```json
{
  "assets": {
    "images": [
      { "id": "logo", "path": "./assets/images/logo.png" }
    ]
  },
  "scenes": [{
    "actions": [
      {
        "type": "image",
        "id": "company-logo",
        "assetId": "logo",
        "x": 960,
        "y": 540,
        "width": 300,
        "height": 150,
        "startTime": 0,
        "duration": 5,
        "animationType": "scale"
      }
    ]
  }]
}
```

#### Video
```json
{
  "type": "video",
  "id": "vid1",
  "assetId": "demo-clip",
  "x": 100,
  "y": 100,
  "width": 640,
  "height": 360,
  "startTime": 0,
  "duration": 10,
  "volume": 0.5
}
```

**Complete example with assets:**
```json
{
  "assets": {
    "videos": [
      { "id": "demo-clip", "path": "./assets/videos/tutorial.mp4" }
    ]
  },
  "scenes": [{
    "actions": [
      {
        "type": "video",
        "id": "tutorial",
        "assetId": "demo-clip",
        "x": 400,
        "y": 200,
        "width": 1120,
        "height": 630,
        "startTime": 0,
        "duration": 10,
        "volume": 0.7
      }
    ]
  }]
}
```

#### Audio
```json
{
  "type": "audio",
  "id": "bgm",
  "assetId": "background-music",
  "startTime": 0,
  "volume": 0.3,
  "loop": true
}
```

**Complete example with assets:**
```json
{
  "assets": {
    "audio": [
      { "id": "background-music", "path": "./assets/audio/bgm.mp3" },
      { "id": "narration", "path": "./assets/audio/voiceover.wav" }
    ]
  },
  "scenes": [{
    "actions": [
      {
        "type": "audio",
        "id": "background",
        "assetId": "background-music",
        "startTime": 0,
        "volume": 0.2,
        "loop": true
      },
      {
        "type": "audio",
        "id": "voice",
        "assetId": "narration",
        "startTime": 0.5,
        "volume": 0.8
      }
    ]
  }]
}
```

## MP4 Export

Export your project to MP4 video:

```bash
# Requires FFmpeg to be installed
npm run export
```

The export pipeline:
1. Loads project in headless Chromium (Puppeteer)
2. Renders frames at fixed timestep
3. Captures frames as PNG sequence
4. Encodes to MP4 with FFmpeg
5. Syncs audio tracks

## Development

### File Structure

```
/src
  /core
    ├── Engine.ts          # Main engine coordinator
    ├── Renderer.ts        # PixiJS renderer + layers
    ├── Timeline.ts        # GSAP timeline controller
    └── ProjectLoader.ts   # JSON → runtime objects
  /layers
    ├── BackgroundLayer.ts
    ├── StrokeLayer.ts
    ├── ShapeLayer.ts
    ├── TextLayer.ts
    ├── MediaLayer.ts
    └── OverlayLayer.ts
  /drawables
    ├── Stroke.ts          # Hand-drawn paths
    ├── Shape.ts
    ├── TextNode.ts
    ├── ImageNode.ts
    └── VideoNode.ts
  /handdrawn
    ├── StrokeGenerator.ts # Procedural stroke synthesis
    ├── ChalkStyle.ts
    └── MarkerStyle.ts
  /export
    ├── FrameCapture.ts    # Frame-by-frame rendering
    └── FFmpegBridge.ts    # Video encoding
  /schema
    └── project.schema.json
```

### Key Principles

1. **Single Source of Truth** - Project JSON defines everything
2. **Deterministic Rendering** - Same input = identical output
3. **Timeline-First** - GSAP controls all time progression
4. **Layered Architecture** - Fixed z-ordering for predictability

## Technology Stack

- **PixiJS 7** - WebGL/Canvas rendering
- **GSAP 3** - Timeline and animation
- **TypeScript** - Type safety
- **Vite** - Build tool
- **Puppeteer** - Headless rendering for export
- **FFmpeg** - Video encoding

## Browser Support

- Chrome/Edge 90+
- Firefox 88+
- Safari 14+

## Performance

Optimized for:
- ~50 objects per scene
- 1920×1080 @ 30fps
- No frame drops on mid-range laptops
- Mobile support

## Future Extensions

- Visual scene editor
- AI → JSON generation
- Live streaming support
- Advanced shader effects
- Template library

## License

MIT

## Contributing

Contributions welcome! Please read CONTRIBUTING.md first.

---

**Built with ❤️ for educational content creators**

# naalanda-whiteboard-explainer
