// Quals scroll page: opening section. Spark (three.js) renders the 3DGS hero; scroll scrubs the camera,
// drag adds a look-around offset that eases back; arrows / PageUp-PageDown / space (what clickers send) step
// between [data-step] anchors; F toggles fullscreen.
import * as THREE from "three";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";

const meta = await fetch("assets/scene.json").then(r => r.json()).catch(() => null);

// ---------------- 3DGS hero ----------------
const canvas = document.getElementById("gs");
const poster = document.getElementById("poster");
const hero = document.getElementById("hero");
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
} catch (e) { console.warn("WebGL unavailable; poster stays", e); }

if (renderer && meta) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));   // projector/4K: cap fill cost
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(meta.fov_deg ?? 50, 1, 0.05, 500);
  // Match the trainer's rasterizer: gsplat "classic" adds a 0.3 px^2 2D dilation with NO opacity compensation.
  // Spark's defaults (blurAmount 0.3 WITH compensation) are for anti-aliased training; on this scene they dim thin
  // splats into dark needles (21.4 dB vs a gsplat reference of the same file; 36.5 dB with these settings).
  scene.add(new SparkRenderer({ renderer, preBlurAmount: meta.raster?.pre_blur ?? 0.3, blurAmount: meta.raster?.aa_blur ?? 0 }));
  const splat = new SplatMesh({ url: `assets/${meta.file}` });
  scene.add(splat);
  splat.initialized.then(() => {
    canvas.classList.add("ready"); poster.classList.add("gone"); quiet = 0;  // redraw once the splat has arrived
  }).catch(e => console.warn("splat load failed; poster stays", e));

  // camera path: orbit about the scene focus (world origin, +Y up after training-time re-orientation)
  const P = meta.path;  // {radius, height, yaw0_deg, sweep_deg, look_y, dolly}
  const target = new THREE.Vector3(0, P.look_y, 0);
  let drag = { yaw: 0, pitch: 0 }, dragV = { yaw: 0, pitch: 0 }, down = null;
  canvas.addEventListener("pointerdown", e => { down = { x: e.clientX, y: e.clientY, ...drag }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => {
    if (!down) return;
    drag.yaw = down.yaw - (e.clientX - down.x) * 0.25; drag.pitch = Math.max(-20, Math.min(25, down.pitch + (e.clientY - down.y) * 0.15));
  });
  const up = () => { down = null; }; canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  // the copy layer sits above the canvas with pointer-events:none, so drags reach the canvas

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas); resize();

  // render on demand: keep drawing ~60 frames after the camera last moved (Spark's sort settles), then idle.
  // ?still turns off the idle drift (headless checks, or a presenter who wants a static hero).
  const still = new URLSearchParams(location.search).has("still");
  let t = 0, lastKey = "", quiet = 0;
  renderer.setAnimationLoop((ms) => {
    const k = heroProgress();
    if (hero.getBoundingClientRect().bottom < 0) return;          // hero scrolled away: draw nothing
    if (!still) t += 0.0006;                       // slow idle drift so the hero is never static
    if (!down) { drag.yaw *= 0.96; drag.pitch *= 0.96; } // ease back to the scripted path
    const yaw = THREE.MathUtils.degToRad(P.yaw0_deg + P.sweep_deg * ease(k) + drag.yaw + Math.sin(t) * 3);
    const r = P.radius * (1 - P.dolly * ease(k));
    const h = P.height + THREE.MathUtils.degToRad(drag.pitch) * r;
    camera.position.set(Math.sin(yaw) * r, h, Math.cos(yaw) * r);
    camera.lookAt(target);
    const key = camera.position.toArray().map(v => v.toFixed(4)).join() + canvas.width;
    quiet = key === lastKey ? quiet + 1 : 0; lastKey = key;
    if (quiet > 60) return;
    renderer.render(scene, camera);
  });
}
function ease(x) { return x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }
function heroProgress() {
  const r = hero.getBoundingClientRect(), span = hero.offsetHeight - innerHeight;
  return Math.min(1, Math.max(0, -r.top / span));
}

// ---------------- copy: fade the title out as the camera moves ----------------
const copy = document.querySelector(".hero-copy"), hint = document.getElementById("hint");
const bar = document.getElementById("progress");
function onScroll() {
  const k = heroProgress();
  copy.style.opacity = String(Math.max(0, 1 - k * 2.2));
  copy.style.transform = `translateY(${-k * 80}px) scale(${1 - k * 0.06})`;
  hint.style.opacity = k > 0.02 ? "0" : "1";
  bar.style.width = `${100 * scrollY / (document.documentElement.scrollHeight - innerHeight)}%`;
}
addEventListener("scroll", onScroll, { passive: true }); onScroll();

const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && e.target.classList.add("in")), { threshold: 0.3 });
document.querySelectorAll(".reveal").forEach(el => io.observe(el));

// ---------------- measured numbers for the intro slide ----------------
if (meta) {
  const mb = b => b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set("n-gauss", meta.n_gaussians >= 1e6 ? `${(meta.n_gaussians / 1e6).toFixed(1)} M` : `${Math.round(meta.n_gaussians / 1e3)} k`);
  set("s-ply", mb(meta.ply_bytes)); set("s-web", mb(meta.web_bytes)); set("s-fmt", meta.format);
  set("s-ratio", `${(meta.ply_bytes / meta.web_bytes).toFixed(0)}×`);
  set("s-min", meta.train_minutes.toFixed(0)); set("s-views", meta.n_views);
}

// ---------------- talk mode: step through [data-step] anchors ----------------
const steps = () => [...document.querySelectorAll("[data-step]")]
  .map(el => el.getBoundingClientRect().top + scrollY).sort((a, b) => a - b);
const stepnum = document.getElementById("stepnum");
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
  else if (e.key === "f" || e.key === "F") { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
});
addEventListener("scroll", () => { const [i, s] = current(); stepnum.textContent = `${i + 1} / ${s.length}`; }, { passive: true });
stepnum.textContent = `1 / ${steps().length}`;
