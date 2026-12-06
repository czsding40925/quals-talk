// Quals scroll page. One fixed Spark (three.js) canvas (#gs-layer), clipped to whichever stage section is on screen:
//   stage A (#stage):  title over the scene -> the rendering alone -> + "Rendering | Gaussians" (orbit scrubs with scroll)
//   the two approaches (#optim, #ff; obtain.js) cover it
//   stage B (#stage2): the scene again + "how much storage?" -> fly-in to one Gaussian + its parameters -> #sizes chart
// Scroll scrubs it; arrows / PageUp-PageDown / space (what clickers send) jump between [data-step] anchors;
// G toggles Rendering/Gaussians; F fullscreen; drag looks around and eases back.
// URL knobs for tuning on a projector: ?gstride=8&gshrink=0.6&gfall=0.25&gstd=2 (Gaussians view), gdist=0.42, glum=0.62
// (one-Gaussian distance / drawn luminance); ?still = no drift
import * as THREE from "three";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";

const Q = new URLSearchParams(location.search);
const knob = (k, d) => (Q.has(k) ? +Q.get(k) : d);
const meta = await fetch("assets/scene.json").then(r => r.json()).catch(() => null);
const $ = id => document.getElementById(id);
const clamp01 = x => Math.min(1, Math.max(0, x));
const ease = x => (x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const ramp = (p, a, b) => ease(clamp01((p - a) / (b - a)));   // eased 0->1 as p goes a->b

// stage scroll fractions (must match the data-p anchors in index.html). A: orbit over the whole stage; B: the camera
// holds the orbit's end pose (continuous with A), the question fades, then the fly-in.
const PH = { titleOut: [0.0, 0.08], orbit: [0.0, 1.0], toggleOn: 0.9, qOut: [0.12, 0.3], fly: [0.3, 0.92], cardOn: 0.9 };

const stageA = $("stage"), stageB = $("stage2"), layer = $("gs-layer"), canvas = $("gs"), poster = $("poster");
const pOf = st => clamp01(-st.getBoundingClientRect().top / (st.offsetHeight - innerHeight));
// which stage owns the camera: B once its top has entered the viewport, else A
function stageP() { const b = stageB.getBoundingClientRect().top < innerHeight; return { b, p: pOf(b ? stageB : stageA) }; }
function placeAnchors() {
  for (const st of [stageA, stageB]) {
    const span = st.offsetHeight - innerHeight;
    st.querySelectorAll(".anchor").forEach(a => { a.style.top = `${+a.dataset.p * span}px`; });
  }
}
placeAnchors(); addEventListener("resize", placeAnchors);
// show the fixed layer only through the stage sections' on-screen rectangles (the opaque-black slides between cover it)
function clipLayer() {
  let top = innerHeight, bot = 0;
  for (const st of [stageA, stageB]) {
    const r = st.getBoundingClientRect(), t = Math.max(0, r.top), b = Math.min(innerHeight, r.bottom);
    if (b > t) { top = Math.min(top, t); bot = Math.max(bot, b); }
  }
  const vis = bot > top;
  layer.style.visibility = vis ? "visible" : "hidden";
  if (vis) layer.style.clipPath = `inset(${top}px 0 ${innerHeight - bot}px 0)`;
  return vis;
}

// ---------------- Rendering / Gaussians toggle ----------------
let gaussTarget = 0;                         // 0 = rendering, 1 = Gaussians (animated toward)
function setView(g) {
  gaussTarget = g;
  $("t-render").setAttribute("aria-selected", String(!g)); $("t-gauss").setAttribute("aria-selected", String(!!g));
}
$("t-render").addEventListener("click", () => setView(0));
$("t-gauss").addEventListener("click", () => setView(1));

// ---------------- 3D ----------------
let renderer = null;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }); }
catch (e) { console.warn("WebGL unavailable; poster stays", e); }

if (renderer && meta) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));       // projector/4K: cap fill cost
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(meta.fov_deg ?? 45, 1, 0.01, 500);
  // Match the trainer's rasterizer: gsplat "classic" = 0.3 px^2 2D dilation, NO opacity compensation. Spark's
  // defaults (blurAmount 0.3 WITH compensation) dim thin splats into dark needles (21.4 vs 36.5 dB to a gsplat ref).
  const spark = new SparkRenderer({ renderer, preBlurAmount: meta.raster?.pre_blur ?? 0.3, blurAmount: meta.raster?.aa_blur ?? 0 });
  scene.add(spark);
  const base = { falloff: spark.falloff ?? 1, maxStdDev: spark.maxStdDev ?? Math.sqrt(8) };

  const sceneMesh = new SplatMesh({ url: `assets/${meta.file}` });
  scene.add(sceneMesh);
  let gaussMesh = null, oneMesh = null, quiet = 0;

  sceneMesh.initialized.then(() => {
    canvas.classList.add("ready"); poster.classList.add("gone"); quiet = 0;
    // "Gaussians" view: every k-th splat, fully opaque, shrunk, drawn flat (renderer falloff) so each reads as a
    // distinct coloured ellipsoid instead of blending into the photo.
    const stride = knob("gstride", 8), shrink = knob("gshrink", 0.6);
    gaussMesh = new SplatMesh({
      constructSplats: (splats) => {
        const s = new THREE.Vector3();
        sceneMesh.forEachSplat((i, c, sc, q, o, col) => {
          if (i % stride || o < 0.3) return;
          splats.pushSplat(c, s.copy(sc).multiplyScalar(shrink), q, 1.0, col);
        });
      },
    });
    gaussMesh.opacity = 0; scene.add(gaussMesh);
  }).catch(e => console.warn("splat load failed; poster stays", e));

  // ---- the featured Gaussian (a real one from this scene, see scene.json "featured") ----
  const F = meta.featured;
  const fMu = F ? new THREE.Vector3(...F.mean) : new THREE.Vector3();
  const fQ = F ? new THREE.Quaternion(F.quat_wxyz[1], F.quat_wxyz[2], F.quat_wxyz[3], F.quat_wxyz[0]) : new THREE.Quaternion();
  const fS = F ? new THREE.Vector3(...F.scale) : new THREE.Vector3(.03, .03, .03);
  const shell = new THREE.Group();                        // 2-sigma wireframe ellipsoid + principal axes, for a projector
  if (F) {
    // drawn colour = the true DC hue lifted to a readable luminance (dark brown vanishes on a projector's black);
    // the card's swatch keeps the true colour
    const c = new THREE.Color(...F.rgb_dc), L = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    c.multiplyScalar(Math.max(1, knob("glum", 0.62) / Math.max(L, 1e-3)));
    oneMesh = new SplatMesh({ constructSplats: (s) => s.pushSplat(fMu, fS, fQ, F.opacity, c) });
    oneMesh.opacity = 0; scene.add(oneMesh);
    const wire = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.09, depthWrite: false }));
    shell.add(wire);
    const axisCol = [0xff6b6b, 0x7ee787, 0x79b8ff];
    for (let a = 0; a < 3; a++) {
      const v = new THREE.Vector3().setComponent(a, 1.25);
      const g = new THREE.BufferGeometry().setFromPoints([v.clone().negate(), v]);
      shell.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: axisCol[a], transparent: true, opacity: 0.9 })));
    }
    shell.position.copy(fMu); shell.quaternion.copy(fQ); shell.scale.copy(fS).multiplyScalar(2);
    shell.traverse(o => { if (o.material) o.material.userData.base = o.material.opacity; });
    shell.visible = false; scene.add(shell);
  }

  // ---- camera: orbit about the scene focus (+Y up), then fly to the featured Gaussian ----
  const P = meta.path;                                     // {radius, height, yaw0_deg, sweep_deg, look_y, dolly}
  const orbitTarget = new THREE.Vector3(0, P.look_y, 0);
  function orbitPose(e, driftDeg) {
    const yaw = THREE.MathUtils.degToRad(P.yaw0_deg + P.sweep_deg * e + driftDeg), r = P.radius * (1 - P.dolly * e);
    return new THREE.Vector3(Math.sin(yaw) * r, P.height, Math.cos(yaw) * r);
  }
  // approach along the Gaussian's outward direction from the vase axis, slightly from above
  const outward = new THREE.Vector3(fMu.x, 0, fMu.z).normalize().add(new THREE.Vector3(0, 0.35, 0)).normalize();
  const flyEnd = fMu.clone().addScaledVector(outward, knob("gdist", 0.42));

  let drag = { yaw: 0, pitch: 0 }, down = null;
  canvas.addEventListener("pointerdown", e => { down = { x: e.clientX, y: e.clientY, ...drag }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => {
    if (!down) return;
    drag.yaw = down.yaw - (e.clientX - down.x) * 0.25; drag.pitch = Math.max(-25, Math.min(25, down.pitch + (e.clientY - down.y) * 0.15));
  });
  const up = () => { down = null; }; canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);

  const resize = () => { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); lastShift = -1; };
  // during the fly-in, slide the projection so the Gaussian ends in the left third (the card takes the right)
  let lastShift = -1;
  const shiftView = (ef) => {
    const w = canvas.clientWidth, h = canvas.clientHeight, sx = Math.round((innerWidth > 760 ? 0.17 : 0) * w * ef);
    if (sx === lastShift) return; lastShift = sx;
    if (sx) camera.setViewOffset(w, h, sx, 0, w, h); else camera.clearViewOffset();
  };
  new ResizeObserver(resize).observe(canvas); resize();

  // render on demand: draw while anything moves (+60 frames for Spark's sort to settle), then idle
  const still = Q.has("still");
  let t = 0, gmix = 0, lastKey = "";
  const tmp = new THREE.Vector3(), tgt = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    if (!clipLayer()) return;                                         // no stage on screen
    const { b: inB, p } = stageP();
    if (!still) t += 0.0006;
    if (!down) { drag.yaw *= 0.95; drag.pitch *= 0.95; }
    gmix += (gaussTarget - gmix) * 0.12; if (Math.abs(gaussTarget - gmix) < 1e-3) gmix = gaussTarget;

    const eo = inB ? 1 : ramp(p, ...PH.orbit), ef = inB ? ramp(p, ...PH.fly) : 0;
    const pos = orbitPose(eo, Math.sin(t) * 3 * (1 - ef));
    pos.lerp(flyEnd, ef); tgt.copy(orbitTarget).lerp(fMu, ef);
    // drag: rotate the camera about whatever it is looking at
    tmp.copy(pos).sub(tgt)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(drag.yaw + Math.sin(t * 1.7) * 6 * ef * (still ? 0 : 1)));
    const side = new THREE.Vector3().crossVectors(tmp, new THREE.Vector3(0, 1, 0)).normalize();
    tmp.applyAxisAngle(side, THREE.MathUtils.degToRad(-drag.pitch));
    camera.position.copy(tgt).add(tmp); camera.lookAt(tgt); shiftView(ef);

    // fades: scene/Gaussians views go out as we fly in; the single Gaussian + its shell come in
    const g = gmix * (1 - ef), keep = inB ? 1 - ramp(p, PH.fly[0], PH.fly[0] + 0.6 * (PH.fly[1] - PH.fly[0])) : 1;
    sceneMesh.opacity = (1 - g) * keep;
    if (gaussMesh) gaussMesh.opacity = g * keep;
    if (oneMesh) oneMesh.opacity = inB ? ramp(p, PH.fly[0] + 0.3 * (PH.fly[1] - PH.fly[0]), PH.fly[1]) : 0;
    const sh = inB ? ramp(p, PH.fly[1] - 0.05, PH.fly[1] + 0.02) : 0;
    shell.visible = sh > 0.01; shell.traverse(o => { if (o.material) o.material.opacity = o.material.userData.base * sh; });
    // flat, crisp ellipsoids in the Gaussians view; normal Gaussian kernel otherwise
    spark.falloff = base.falloff + (knob("gfall", 0.25) - base.falloff) * g;
    spark.maxStdDev = base.maxStdDev + (knob("gstd", 2.0) - base.maxStdDev) * g;

    const key = [camera.position.toArray().map(v => v.toFixed(4)).join(), g.toFixed(3), ef.toFixed(3), sh.toFixed(3), canvas.width].join("|");
    quiet = key === lastKey ? quiet + 1 : 0; lastKey = key;
    if (quiet > 60) return;
    renderer.render(scene, camera);
  });

  // fill the card from the featured Gaussian's real values
  if (F) {
    const f = (a, d = 3) => `(${a.map(v => (v < 0 ? "−" : "") + Math.abs(v).toFixed(d)).join(", ")})`;
    $("g-mu").textContent = f(F.mean, 2); $("g-s").textContent = f(F.scale, 3); $("g-q").textContent = f(F.quat_wxyz, 2);
    $("g-a").textContent = F.opacity.toFixed(2); $("g-floats").textContent = F.floats;
    $("g-sw").style.background = `rgb(${F.rgb_dc.map(v => Math.round(255 * v)).join(",")})`;
    $("g-n").textContent = meta.n_gaussians >= 1e6 ? `${(meta.n_gaussians / 1e6).toFixed(1)} M` : `${Math.round(meta.n_gaussians / 1e3)} k`;
    $("g-mb").textContent = `${Math.round(meta.n_gaussians * F.floats * 4 / 1e6)} MB`;   // N x 59 floats x 4 B
  }
}

// ---------------- overlays driven by the stage position ----------------
const title = $("title"), hint = $("hint"), toggle = $("toggle"), gcard = $("gcard"), question = $("question"), bar = $("progress");
function onScroll() {
  const pA = pOf(stageA), pB = pOf(stageB), k = clamp01(pA / PH.titleOut[1]), inB = stageP().b;
  title.style.opacity = String(1 - k); title.style.transform = `translateY(${-k * 60}px) scale(${1 - k * 0.04})`;
  hint.style.opacity = pA > 0.01 ? "0" : "1";
  toggle.classList.toggle("on", !inB && pA >= PH.toggleOn && stageA.getBoundingClientRect().bottom > innerHeight * 0.5);
  const q = ramp(pB, ...PH.qOut); question.style.opacity = String(1 - q); question.style.transform = `translateY(${-q * 50}px)`;
  gcard.classList.toggle("on", pB >= PH.cardOn && stageB.getBoundingClientRect().bottom > innerHeight * 0.5);
  if (inB && gaussTarget) setView(0);                                 // stage B always flies in on the rendering kernel
  clipLayer();
  bar.style.width = `${100 * scrollY / (document.documentElement.scrollHeight - innerHeight)}%`;
}
addEventListener("scroll", onScroll, { passive: true }); onScroll();

const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && e.target.classList.add("in")), { threshold: 0.3 });
document.querySelectorAll(".reveal").forEach(el => io.observe(el));

// ---------------- talk mode: step through [data-step] anchors ----------------
const steps = () => [...document.querySelectorAll("[data-step]")].map(el => Math.round(el.getBoundingClientRect().top + scrollY)).sort((a, b) => a - b);
const stepnum = $("stepnum");
function current() { const s = steps(); let i = 0; s.forEach((y, j) => { if (scrollY >= y - 4) i = j; }); return [i, s]; }
let pending = null;  // a clicker press during a smooth scroll steps from where we are heading, not where we are
function go(d) {
  let [i, s] = current();
  if (pending !== null && Math.abs(scrollY - s[pending]) > 4) i = pending;
  const j = Math.max(0, Math.min(s.length - 1, i + d)); pending = j; scrollTo({ top: s[j], behavior: "smooth" });
}
addEventListener("scrollend", () => { pending = null; });
addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) { e.preventDefault(); go(e.shiftKey && e.key === " " ? -1 : 1); }
  else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); go(-1); }
  else if (e.key === "Home") { e.preventDefault(); scrollTo({ top: 0, behavior: "smooth" }); }
  else if (e.key === "g" || e.key === "G") { if (!window.obtainToggle?.()) setView(gaussTarget ? 0 : 1); }   // obtain.js slides first
  else if (e.key === "f" || e.key === "F") { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
});
addEventListener("scroll", () => { const [i, s] = current(); stepnum.textContent = `${i + 1} / ${s.length}`; }, { passive: true });
stepnum.textContent = `1 / ${steps().length}`;
