# quals-talk

Qualifying-exam talk as a scroll page (Apple product-page style). Work in progress: only the opening section exists.

**Run it offline** (the exam-room copy): `./serve.sh`, then open http://localhost:8000.
ES modules and `fetch` need http, so double-clicking `index.html` (file://) won't work.

**Presenting**
- → / PageDown / space: next step. ← / PageUp: back. These are the keys presentation clickers send.
- F: fullscreen.
- `?still` turns off the hero's idle drift.
- **PDF backup:** print from Chrome, landscape, with background graphics on. WebGL sections print their poster image.

**Layout**
- `index.html`, `style.css`, `main.js`: the page.
- `assets/`: the splat (`.spz`), `scene.json` (measured numbers + camera path) and the poster.
- `vendor/`: three.js 0.187 and Spark 2.4, vendored so nothing loads from a CDN.

**Credits**
- Scene "garden" from Mip-NeRF 360 (Barron et al., CVPR 2022), trained with [gsplat](https://github.com/nerfstudio-project/gsplat).
- Rendered with [Spark](https://sparkjs.dev) (MIT) on [three.js](https://threejs.org) (MIT); licences in `vendor/*/LICENSE`.
