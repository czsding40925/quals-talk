// "How much storage does it take?" (#sizes): one horizontal bar per way of storing the garden scene, linear in bytes,
// each labelled with its size and its held-out PSNR. Data = assets/codecs.json (measured; see its "note").
//   kind: raw = a file format for the Gaussians we trained | post = a codec run post hoc on that same .ply (FCGS)
//         retrain = a codec that trains its own (anchor-based) 3DGS from the photos (HAC): a different 3DGS
//   status "pending" = its job had not finished when the page was built: drawn as a dashed placeholder, no number.
// Hover / focus / tap a row for the detail line under the chart.
const $ = id => document.getElementById(id);
const data = await fetch("assets/codecs.json").then(r => r.json()).catch(() => null);
const chart = $("chart");
if (data && chart) {
  const KIND = { raw: "File format, our Gaussians", post: "Codec on our .ply (post hoc)", retrain: "Codec that retrains its own 3DGS" };
  const mb = b => (b >= 1e8 ? `${(b / 1e6).toFixed(0)} MB` : b >= 1e7 ? `${(b / 1e6).toFixed(1)} MB` : `${(b / 1e6).toFixed(2)} MB`);
  const rows = data.rows, max = Math.max(...rows.filter(r => r.bytes).map(r => r.bytes));
  const ply = rows.find(r => r.id === "ply");
  const frag = document.createDocumentFragment();
  const tip = Object.assign(document.createElement("p"), { className: "tip", id: "c-tip" });
  const detail = r => {
    if (r.status === "pending") return `<b>${r.name}</b>: ${r.pending_note || "job still running when this page was built."}`;
    const bits = [`<b>${r.name}</b> · ${KIND[r.kind]}`, `${r.bytes.toLocaleString()} bytes`];
    if (ply && r.id !== "ply") bits.push(`${(ply.bytes / r.bytes).toFixed(1)}× smaller than the .ply`);
    if (r.psnr != null) bits.push(`${r.psnr.toFixed(2)} dB held-out PSNR` + (ply && r.id !== "ply" ? ` (${(r.psnr - ply.psnr >= 0 ? "+" : "−")}${Math.abs(r.psnr - ply.psnr).toFixed(2)} vs the .ply)` : ""));
    if (r.n) bits.push(`${r.n >= 1e5 ? (r.n / 1e6).toFixed(2) + " M" : Math.round(r.n / 1e3) + " k"} ${r.kind === "retrain" ? "anchors" : "Gaussians"}`);
    if (r.extra) bits.push(r.extra);
    return bits.join(" · ");
  };
  const els = [];
  for (const r of rows) {
    const row = document.createElement("div"); row.className = "row"; row.tabIndex = 0;
    const pend = r.status === "pending";
    row.setAttribute("aria-label", pend ? `${r.name}: pending` : `${r.name}: ${mb(r.bytes)}, ${r.psnr?.toFixed(2)} dB`);
    row.innerHTML = `<div class="who">${r.name}<small>${r.sub || ""}</small></div>
      <div class="track"><div class="bar ${pend ? "pending" : r.kind}"></div><div class="lab"></div></div>`;
    const bar = row.querySelector(".bar"), lab = row.querySelector(".lab");
    const w = pend ? (r.guess_frac ?? 0.06) : r.bytes / max;
    lab.innerHTML = pend ? `<span class="ps">pending</span>`
      : `<b>${mb(r.bytes)}</b><span class="ps">${r.psnr != null ? r.psnr.toFixed(2) + " dB" : ""}</span>`;
    if (w > 0.72) lab.classList.add("inside");   // a near-full bar carries its label inside
    els.push({ bar, lab, w });
    const show = () => { tip.innerHTML = detail(r); chart.querySelectorAll(".row").forEach(x => x.classList.toggle("dimmed", x !== row)); };
    row.addEventListener("mouseenter", show); row.addEventListener("focus", show); row.addEventListener("click", show);
    row.addEventListener("mouseleave", () => chart.querySelectorAll(".row").forEach(x => x.classList.remove("dimmed")));
    frag.append(row);
  }
  const rowsBox = document.createElement("div"); rowsBox.className = "rows"; rowsBox.append(frag);
  // axis: linear MB ticks
  const axis = document.createElement("div"); axis.className = "axis";
  const step = max > 2e8 ? 50e6 : max > 5e7 ? 10e6 : 5e6, ticks = [];
  for (let v = 0; v <= max * 1.001; v += step) ticks.push(`<span style="left:${(100 * v / max).toFixed(2)}%">${v / 1e6}</span>`);
  axis.innerHTML = `<div class="unit">MB on disk (linear) →</div><div class="ticks">${ticks.join("")}<span style="left:100%;transform:translateX(-100%)"></span></div>`;
  const legend = document.createElement("div"); legend.className = "legend";
  const used = [...new Set(rows.map(r => r.kind))];
  legend.innerHTML = used.map(k => `<span><i class="bar-${k}"></i>${KIND[k]}</span>`).join("")
    + (rows.some(r => r.status === "pending") ? `<span><i class="bar-pending"></i>pending</span>` : "");
  // the numbers as a table (accessibility / print)
  const tbl = document.createElement("details"); tbl.className = "numbers";
  tbl.innerHTML = `<summary>Numbers</summary><table><thead><tr><th>Method</th><th>Type</th><th>Bytes</th><th>PSNR (dB)</th></tr></thead><tbody>${
    rows.map(r => `<tr><td>${r.name} <span class="dim">${r.sub || ""}</span></td><td>${KIND[r.kind]}</td><td>${r.status === "pending" ? "pending" : r.bytes.toLocaleString()}</td><td>${r.status === "pending" || r.psnr == null ? "" : r.psnr.toFixed(2)}</td></tr>`).join("")}</tbody></table>`;
  chart.append(rowsBox, axis, legend, tip, tbl);
  tip.innerHTML = data.tip_default || "Hover a bar for its details.";
  if (data.note) $("c-note").innerHTML = data.note;
  if (data.credit) $("c-credit").textContent = data.credit;
  // grow the bars when the chart comes into view (or at once for print / reduced motion)
  const grow = () => els.forEach(({ bar, lab, w }) => { bar.style.width = `${(100 * w).toFixed(2)}%`; lab.style.left = `${(100 * w).toFixed(2)}%`; });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("print").matches) grow();
  else new IntersectionObserver((es, o) => es.forEach(e => { if (e.isIntersecting) { grow(); o.disconnect(); } }), { threshold: 0.25 }).observe(chart);
  addEventListener("beforeprint", grow);
}
