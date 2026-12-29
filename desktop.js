// Windows, taskbar, looks, screensaver
const root = document.documentElement;
const wins = [...document.querySelectorAll(".win")];
const saved = store.get("wins", {});
let topZ = 1;

function state(win) {
  return saved[win.id] ||= { closed: win.id === "w-history" || win.id === "w-notes" };
}
function apply(win) {
  const s = state(win), list = win.querySelector("#list"), wide = innerWidth > 900;
  win.classList.toggle("closed", !!s.closed);
  win.classList.toggle("min", !!s.min);
  win.inert = !!s.min;             // keeps the keyboard out of an off-screen window
  win.style.translate = wide && s.x != null ? `${s.x}px ${s.y}px` : "";
  win.style.width = wide && s.w ? s.w + "px" : "";
  if (list) list.style.height = list.style.maxHeight = wide && s.h ? s.h + "px" : "";
  clamp(win);
}
// A dragged window's titlebar always stays on screen, so it can be grabbed again
function clamp(win) {
  const s = state(win), bar = win.querySelector("h1,h3");
  if (innerWidth <= 900 || s.x == null || win.matches(".closed,.min,.max")) return;
  const r = bar.getBoundingClientRect(), floor = innerHeight - $("taskbar").offsetHeight;
  const dx = r.left < 0 ? -r.left : Math.min(0, innerWidth - r.right);
  const dy = r.top < 0 ? -r.top : Math.min(0, floor - r.bottom);
  if (!dx && !dy) return;
  s.x += dx;
  s.y = (s.y || 0) + dy;
  win.style.translate = `${s.x}px ${s.y}px`;
}
function expand(win, on) {
  win.classList.toggle("max", on);
  win.scrollTop = 0;
  if (!on) clamp(win);
}
function update(win, changes) {
  if (changes.min || changes.closed) win.classList.remove("max");
  Object.assign(state(win), changes);
  store.set("wins", saved);
  apply(win);
  taskbar();
  // Closing the player pauses it; minimizing keeps the music going
  if (win.id === "w-player" && changes.closed) { player?.pauseVideo?.(); follow(); }
  if (win.id === "w-history") renderHistory();
}
function taskbar() {
  $("taskbar").replaceChildren(...wins.filter(w => !state(w).closed).map(w =>
    button(w.dataset.name, "Show or minimize " + w.dataset.name, () => update(w, { min: !state(w).min }), !state(w).min)));
}

function drag(handle, begin) {
  handle.addEventListener("pointerdown", e => {
    if (e.target.closest("button") || handle.closest(".max") || innerWidth <= 900) return;
    e.preventDefault();
    const move = begin(), x = e.clientX, y = e.clientY;
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove = m => move(m.clientX - x, m.clientY - y);
    handle.onlostpointercapture = () => { handle.onpointermove = null; store.set("wins", saved); };
  });
}

wins.forEach(win => {
  const bar = win.querySelector("h1,h3"), list = win.querySelector("#list");
  win.addEventListener("pointerdown", () => win.style.zIndex = ++topZ);
  drag(bar, () => {
    const { x = 0, y = 0 } = state(win);
    return (dx, dy) => { Object.assign(state(win), { x: x + dx, y: y + dy }); apply(win); };
  });
  const grip = document.createElement("div");
  grip.className = "grip";
  win.append(grip);
  drag(grip, () => {
    const w = win.offsetWidth, h = list?.offsetHeight;
    return (dx, dy) => {
      Object.assign(state(win), { w: Math.max(260, w + dx) });
      if (list) state(win).h = Math.max(120, h + dy);
      apply(win);
    };
  });
  const tools = document.createElement("div");
  tools.className = "tools";
  tools.append(
    button("_", "Minimize window", () => update(win, { min: true })),
    button("□", "Expand window", () => expand(win, !win.classList.contains("max"))),
    button("×", "Close window", () => update(win, { closed: true })),
  );
  bar.append(tools);
  bar.addEventListener("dblclick", e => { if (!e.target.closest("button")) expand(win, !win.classList.contains("max")); });
  apply(win);
});
document.querySelectorAll("#icons button").forEach(b => b.onclick = () => {
  const win = $("w-" + b.dataset.open);
  update(win, { closed: false, min: false });
  win.style.zIndex = ++topZ;
  if (innerWidth <= 900) win.scrollIntoView({ block: "nearest" });
});
taskbar();
wins.forEach(clamp);

addEventListener("keydown", e => { if (e.key === "Escape") wins.forEach(w => expand(w, false)); });
let width = innerWidth;
addEventListener("resize", () => {
  if (innerWidth !== width) { width = innerWidth; wins.forEach(apply); }
  wins.forEach(clamp);
});

/* ---------- notepad ---------- */
$("notes").value = store.get("notes", "");
$("notes").oninput = () => store.set("notes", $("notes").value);

/* ---------- looks ---------- */
const system = matchMedia("(prefers-color-scheme: dark)");
function looks() {
  const choice = store.get("theme", null);
  const dark = choice ? choice === "dark" : system.matches;
  root.classList.toggle("dark", dark);
  $("theme").textContent = dark ? "Light mode" : "Dark mode";
  const skin = store.get("skin", "");
  root.dataset.skin = skin;
  $("skin").value = skin;
}
$("theme").onclick = () => { store.set("theme", root.classList.contains("dark") ? "light" : "dark"); looks(); };
$("skin").onchange = () => { store.set("skin", $("skin").value); looks(); };
system.addEventListener("change", looks);
looks();

// Scanlines and screensaver are cut out around the video so nothing covers it
let cutting = false;
function cutout() {
  cancelAnimationFrame(cutting);
  const layers = [$("crtlayer"), $("saver")].filter(l => !l.hidden);
  if (!layers.length) return;
  let clip = "";
  if (playerVisible()) {
    const r = document.querySelector(".screen").getBoundingClientRect();
    const [l, t, x, y] = [r.left, r.top, r.right, r.bottom].map(n => Math.round(n) + "px");
    clip = `polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,${l} ${t},${l} ${y},${x} ${y},${x} ${t},${l} ${t})`;
  }
  layers.forEach(layer => layer.style.clipPath = clip);
  cutting = requestAnimationFrame(cutout);
}
function crt(on) {
  $("crtlayer").hidden = !on;
  $("crt").setAttribute("aria-pressed", on);
  store.set("crt", on);
  if (on) cutout();
}
$("crt").onclick = () => crt($("crtlayer").hidden);
crt(store.get("crt", false));

let idle;
function awake() {
  $("saver").hidden = true;
  clearTimeout(idle);
  idle = setTimeout(() => {
    if (!current || lite) return;
    $("saver").hidden = false;
    cutout();
  }, 3 * 60 * 1000);
}
["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach(t =>
  addEventListener(t, awake, { capture: true, passive: true }));
awake();

// Visualizer bars are decorative: the page can't hear YouTube's audio
for (let i = 0; i < 20; i++) {
  const bar = document.createElement("i");
  bar.style.animationDelay = `${-Math.random()}s`;
  bar.style.animationDuration = `${0.5 + Math.random() * 0.7}s`;
  $("viz").append(bar);
}

// Keep the blurred video covering the screen
const fit = () => $("back").style.setProperty("--s", Math.max((innerWidth + 160) / 320, (innerHeight + 160) / 180));
addEventListener("resize", fit);
fit();

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
