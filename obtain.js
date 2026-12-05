// "How we get the Gaussians" (draft 12/05). Numbers + media from assets/obtain.json (build_obtain.py; measured).
//   #optim  approach 1: two looped clips of the same frames (only the visible one plays; a swap seeks it) of real training snapshots (Rendering | Gaussians; G toggles here too)
//   #ff     approach 2: sticky 4-step pipeline (photos -> model -> Gaussians -> novel view), one column per click;
//           the Gaussians panel is a live Spark view of the predicted Gaussians (drag to look; G = Gaussians look),
//           falling back to a looped clip if WebGL / the .spz fails.
import * as THREE from "three";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";

const $ = id => document.getElementById(id);
const M = await fetch("assets/obtain.json").then(r => r.json()).catch(() => null);
const clamp01 = x => Math.min(1, Math.max(0, x));
const fmtN = n => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} M` : `${Math.round(n / 1e3)} k`);
const inView = el => { const r = el.getBoundingClientRect(); return r.top < innerHeight * 0.5 && r.bottom > innerHeight * 0.5; };
// H.264 first (Safari/Chrome/Edge), VP9 WebM second (Chromium builds without proprietary codecs, older Firefox)
const setSrc = (v, mp4, webm) => { [[mp4, "video/mp4"], [webm, "video/webm"]].forEach(([s, t]) => { if (!s) return; const e = document.createElement("source"); e.src = s; e.type = t; v.appendChild(e); }); v.load(); };
const thumbs = (el, list) => list.forEach(src => { const i = new Image(); i.src = src; i.alt = ""; i.loading = "lazy"; el.appendChild(i); });

let optimToggle = () => false, ffToggle = () => false;
// main.js's G key asks us first: returns true when one of these slides took it
window.obtainToggle = () => optimToggle() || ffToggle();

if (M?.a1) {
  const A = M.a1, vr = $("o-render"), vg = $("o-gauss");
  thumbs($("o-thumbs"), A.photos);
  $("o-views").textContent = A.n_views; $("o-min").textContent = A.minutes.toFixed(1); $("o-n").textContent = fmtN(A.n_final);
  document.querySelectorAll(".o-steps").forEach(e => { e.textContent = A.steps.toLocaleString("en-US"); });
  setSrc(vr, A.render, A.render_webm); setSrc(vg, A.gauss, A.gauss_webm); vr.poster = A.poster_render; vg.poster = A.poster_gauss;
  $("o-vid").style.setProperty("--poster-r", `url(${A.poster_render})`);
  let g = 0;
  const set = v => {
    g = v; const [show, hide] = g ? [vg, vr] : [vr, vg];
    // only the visible clip plays (one decoder; no drift): seek it to where the other was, then swap
    show.currentTime = hide.currentTime; show.play().catch(() => {}); hide.pause(); show.classList.remove("under"); hide.classList.add("under");
    $("o-t-render").setAttribute("aria-selected", String(!g)); $("o-t-gauss").setAttribute("aria-selected", String(!!g));
  };
  $("o-t-render").addEventListener("click", () => set(0)); $("o-t-gauss").addEventListener("click", () => set(1));
  optimToggle = () => (inView($("optim")) ? (set(g ? 0 : 1), true) : false);
  // play only while on screen (two 720p decoders); keep the pair in step
  new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) (g ? vg : vr).play().catch(() => {});
    else { vr.pause(); vg.pause(); }
  }), { threshold: 0.25 }).observe($("o-vid"));
}

if (M?.a2) {
  const B = M.a2, sec = $("ff"), cols = [...document.querySelectorAll("#pipe [data-k]")];
  const anchors = [...sec.querySelectorAll(".anchor")];
  thumbs($("f-thumbs"), B.inputs);
  $("f-views").textContent = B.n_views; $("f-n").textContent = fmtN(B.n);
  $("f-time").textContent = B.time_s < 1 ? `${Math.round(B.time_s * 1000)} ms` : `${B.time_s.toFixed(1)} s`;
  $("f-nv").src = B.novel.render; $("f-gt").src = B.novel.photo;
  $("f-live").style.setProperty("--poster-f", `url(${B.poster})`);
  $("f-foot").textContent = M.a1 ? `Optimized: ${fmtN(M.a1.n_final)} Gaussians from ${M.a1.n_views} photos in ${M.a1.minutes.toFixed(1)} GPU-min. ` +
    `Feed-forward: ${fmtN(B.n)} from ${B.n_views} photos in one pass${B.psnr ? `, ${B.psnr.toFixed(1)} dB on ${B.n_targets} held-out photos` : ""}.` : "";
  const nv = v => {
    $("f-nv").classList.toggle("under", v); $("f-gt").classList.toggle("under", !v);
    $("f-b-r").setAttribute("aria-pressed", String(!v)); $("f-b-p").setAttribute("aria-pressed", String(v));
  };
  $("f-b-r").addEventListener("click", () => nv(false)); $("f-b-p").addEventListener("click", () => nv(true));

  const place = () => { const span = sec.offsetHeight - innerHeight; anchors.forEach(a => { a.style.top = `${+a.dataset.p * span}px`; }); };
  place(); addEventListener("resize", place);
  const secP = () => { const r = sec.getBoundingClientRect(), span = sec.offsetHeight - innerHeight; return span > 0 ? clamp01(-r.top / span) : 1; };
  let shown = -1;
  const onScroll = () => {
    const p = secP(); let k = 0; anchors.forEach((a, i) => { if (p >= +a.dataset.p - 0.02) k = i; });
    if (innerWidth <= 760) k = 3;
    if (k !== shown) { shown = k; cols.forEach(c => c.classList.toggle("on", +c.dataset.k <= k)); $("f-foot").classList.toggle("on", k >= 3); if (k >= 1) startLive(); }
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  // ---- live view of the predicted Gaussians (lazy: built when the model column appears) ----
  let started = false, gaussLook = 0;
  ffToggle = () => (inView(sec) && started ? ((gaussLook = 1 - gaussLook), true) : false);
  const fallback = () => { $("f-live").classList.add("fallback"); const v = $("f-vid"); setSrc(v, B.video, B.video_webm); v.play().catch(() => {}); };
  function startLive() {
    if (started) return; started = true;
    const canvas = $("f-gs");
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) { fallback(); return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(B.cam.fov_deg, 16 / 9, 0.01, 500);
    const spark = new SparkRenderer({ renderer, preBlurAmount: 0.3, blurAmount: 0 }); scene.add(spark);
    const base = { falloff: spark.falloff ?? 1, maxStdDev: spark.maxStdDev ?? Math.sqrt(8) };
    const mesh = new SplatMesh({ url: B.spz }); scene.add(mesh);
    let gmesh = null;
    mesh.initialized.then(() => {
      gmesh = new SplatMesh({ constructSplats: (splats) => {
        const s = new THREE.Vector3();
        mesh.forEachSplat((i, c, sc, q, o, col) => { if (i % 4 || o < 0.3) return; splats.pushSplat(c, s.copy(sc).multiplyScalar(0.6), q, 1.0, col); });
      } });
      gmesh.opacity = 0; scene.add(gmesh);
    }).catch(fallback);
    const C = B.cam, tgt = new THREE.Vector3(0, C.look_y, 0);
    let drag = 0, down = null, t = 0, mix = 0;
    canvas.addEventListener("pointerdown", e => { down = { x: e.clientX, d: drag }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener("pointermove", e => { if (down) drag = down.d - (e.clientX - down.x) * 0.3; });
    canvas.addEventListener("pointerup", () => { down = null; });
    const resize = () => { renderer.setSize(canvas.clientWidth, canvas.clientHeight, false); camera.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight); camera.updateProjectionMatrix(); };
    new ResizeObserver(resize).observe(canvas); resize();
    const still = new URLSearchParams(location.search).has("still");
    renderer.setAnimationLoop(() => {
      const r = sec.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
      if (!still) t += 1 / 60;
      if (!down) drag *= 0.97;
      mix += (gaussLook - mix) * 0.12;
      const yaw = THREE.MathUtils.degToRad(C.yaw_deg + C.amp_deg * Math.sin(2 * Math.PI * t / 16) + drag);
      camera.position.set(Math.sin(yaw) * C.radius, C.height, Math.cos(yaw) * C.radius); camera.lookAt(tgt);
      mesh.opacity = 1 - mix; if (gmesh) gmesh.opacity = mix;
      spark.falloff = base.falloff + (0.25 - base.falloff) * mix; spark.maxStdDev = base.maxStdDev + (2 - base.maxStdDev) * mix;
      renderer.render(scene, camera);
    });
  }
}
