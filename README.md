# quals-talk

Qualifying-exam talk as a scroll page (Apple product-page style). Work in progress: the opening (3D stage + bytes slide) and a first draft of "how we get the Gaussians".

**Run it offline** (the exam-room copy): `./serve.sh`, then open http://localhost:8000.
ES modules and `fetch` need http, so double-clicking `index.html` (file://) won't work.

**Presenting**
- → / PageDown / space: next step. ← / PageUp: back. These are the keys presentation clickers send.
- G (or click the tab): toggle **Rendering / Gaussians** on the toggle step.
- F: fullscreen.
- The 3D stage steps are: title → the rendering alone → the toggle → fly-in to one Gaussian with its parameters.
- Then the bytes slide, then **how we get the Gaussians**:
  - approach 1, per-scene optimization: a looped clip of real training snapshots (iterations 0 → 30k). G or the tab
    switches it to the Gaussians look;
  - approach 2, feed-forward: four clicks, photos → DepthSplat → the predicted Gaussians (live; drag; G) → a novel
    view (render / photo).
- Tuning the Gaussians view for a projector, via URL: `?gstride=8&gshrink=0.6&gfall=0.25&gstd=2`
  - `gstride`: show every k-th splat.
  - `gshrink`: scale factor.
  - `gfall`: kernel falloff, where 0 = flat.
  - `gstd`: extent in σ.
  - `gdist` sets the fly-in distance.
- `?still` turns off the hero's idle drift.
- **PDF backup:** print from Chrome, landscape, with background graphics on. WebGL sections print their poster image.

**Layout**
- `index.html`, `style.css`, `main.js` (3D stage), `obtain.js` (the two "how we get the Gaussians" slides): the page.
- `assets/`: the splat (`.spz`), `scene.json` (measured numbers + camera path) and the poster.
  `assets/approach1|2/` + `obtain.json`: the clips, thumbnails, the DepthSplat Gaussians (`.spz`) and their measured numbers.
- `vendor/`: three.js 0.187 and Spark 2.4, vendored so nothing loads from a CDN.

**Credits**
- Scene "garden" from Mip-NeRF 360 (Barron et al., CVPR 2022), trained with [gsplat](https://github.com/nerfstudio-project/gsplat).
- Feed-forward Gaussians: [DepthSplat](https://github.com/cvg/depthsplat) (Xu et al., CVPR 2025), its released DL3DV checkpoint, unmodified.
- Rendered with [Spark](https://sparkjs.dev) (MIT) on [three.js](https://threejs.org) (MIT); licences in `vendor/*/LICENSE`.
