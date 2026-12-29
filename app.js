// Playback, playlist, history
const $ = id => document.getElementById(id);
const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem("mr:" + key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem("mr:" + key, JSON.stringify(value)); } catch {} },
};
const params = new URLSearchParams(location.search);
const validList = s => /^[\w-]{10,64}$/.test(s || "");
const LIST = validList(params.get("list")) ? params.get("list") : PLAYLISTS[0].id;
const thumb = id => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

const titles = store.get("titles", {});
const durations = {};
const favorites = new Set(store.get("fav", []));
const hidden = new Set(store.get("hidden", []));
const counts = store.get("counts", {});
let recent = store.get("recent", []);
let fresh = new Set();           // songs added since the last visit
// Songs already played in this round of shuffle, oldest first. Saved between visits.
let heard = store.get("heard:" + LIST, [...recent].reverse());

let songs = [], current = "";
let queue = [], back = [], fwd = [];
let shuffle = store.get("shuffle", true), repeat = store.get("repeat", false), radio = false;
let player, bg, apiReady = false, playerReady = false, bgReady = false, bgId = "";
let loadTimer, pending = false, counted = false, errors = 0, needsSound = false, lastSeek = 0;
let sleepTimer, sleepAfterSong = false;
const broken = new Set();

const lite = navigator.connection?.saveData || matchMedia("(prefers-reduced-motion: reduce)").matches;
const name = id => titles[id] || `Track ${songs.indexOf(id) + 1}`;
const playable = () => songs.filter(id => !hidden.has(id) && !broken.has(id));
const playerOpen = () => !$("w-player").classList.contains("closed");   // may be minimized
const playerVisible = () => !$("w-player").classList.contains("closed") && !$("w-player").classList.contains("min");
const say = text => {
  const el = $("now");
  if (el.textContent === text) return;
  el.textContent = text;
  el.classList.remove("scroll");
  requestAnimationFrame(() => el.classList.toggle("scroll", el.scrollWidth > el.parentElement.clientWidth));
};

/* ---------- loading the playlist ---------- */
async function fromFile() {
  try {
    const data = await (await fetch("playlist.json", { cache: "no-store" })).json();
    const items = data.playlists?.[LIST]?.items;
    if (!items?.length) return null;
    for (const t of items) { titles[t.id] = t.title; durations[t.id] = t.duration; }
    return items.map(t => t.id);
  } catch { return null; }
}

// A throwaway hidden player reads the playlist, then is destroyed
function fromProbe() {
  return new Promise(resolve => {
    const box = document.createElement("div"), slot = document.createElement("div");
    box.className = "probe";
    box.append(slot);
    document.body.append(box);
    let done = false, probe;
    const finish = ids => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      setTimeout(() => { probe.destroy(); box.remove(); });
      resolve(ids);
    };
    const timeout = setTimeout(() => finish(null), 15000);
    probe = new YT.Player(slot, {
      width: 200, height: 200,
      events: {
        onReady: e => e.target.cuePlaylist({ listType: "playlist", list: LIST }),
        onStateChange: e => { const ids = e.target.getPlaylist(); if (ids?.length) finish(ids.slice()); },
        onError: () => finish(null),
      },
    });
  });
}

let lastCheck = 0, checking = false;
async function refresh() {
  if (checking || !apiReady) return;
  checking = true;
  lastCheck = Date.now();
  const ids = await fromFile() || await fromProbe();
  checking = false;
  if (!ids) {
    if (!songs.length) say("Couldn’t load the playlist. Is it public or unlisted?");
  } else if (ids.join() !== songs.join()) {
    const first = !songs.length;
    const seen = store.get("seen:" + LIST, null);
    if (seen) ids.filter(id => !seen.includes(id)).forEach(id => fresh.add(id));
    store.set("seen:" + LIST, [...new Set([...(seen || []), ...ids])]);
    songs = ids;
    queue = queue.filter(id => songs.includes(id));
    $("radio").disabled = !songs.every(id => durations[id]);
    $("radio").title = $("radio").disabled ? "Needs playlist.json (see README)" : "Everyone hears the same thing";
    render();
    if (first) start();
  }
}
setInterval(() => { if (!document.hidden) refresh(); }, 5 * 60 * 1000);
// Retry soon if the first load failed
setInterval(() => { if (!songs.length && !document.hidden) refresh(); }, 30000);

/* ---------- players ---------- */
function onYouTubeIframeAPIReady() { apiReady = true; refresh(); }

function start() {
  // A shared link picks the song once; reloading afterwards gives a new one
  const shared = params.get("v");
  if (shared) {
    const url = new URL(location);
    url.searchParams.delete("v");
    window.history.replaceState(null, "", url);
  }
  const last = store.get("last:" + LIST, "");
  if (songs.includes(shared)) current = shared;
  else if (shuffle) current = unheard(last);
  else { current = last; current = inOrder(1); }   // the song after the last one
  current ||= songs[0];
  show();
  player = new YT.Player("player", {
    videoId: current,
    playerVars: { playsinline: 1 },
    events: {
      onReady: () => {
        playerReady = true;
        // Another song may have been picked while the player was loading
        if (player.getVideoData?.().video_id !== current) player.loadVideoById(current);
        player.playVideo();
        checkAutoplay();
      },
      onStateChange: onState,
      onError: onError,
    },
  });
  if (lite) {
    $("bg").className = "still";
    $("back").classList.add("on");
    show();
  } else {
    bg = new YT.Player("bg", {
      width: 320, height: 180, videoId: current,
      playerVars: { mute: 1, controls: 0, disablekb: 1, playsinline: 1 },
      events: { onReady: () => { bg.mute(); bgReady = true; follow(); } },
    });
  }
}

// Browsers may block sound until the visitor taps or presses a key
function checkAutoplay() {
  setTimeout(() => {
    const state = player.getPlayerState();
    if (state === 1 || state === 3 || state === 2 || !playerOpen()) return; // playing, buffering or paused on purpose
    needsSound = true;
    player.mute();
    player.playVideo();
    say("Tap anywhere for sound");
  }, 2500);
}
["click", "keydown"].forEach(type => addEventListener(type, e => {
  if (!needsSound) return;
  needsSound = false;
  player.unMute();
  player.playVideo();
  show();
  if (e.target.id === "play") e.stopPropagation();
}, true));

function onState(e) {
  if (pending) return;
  if (e.data === 1) {
    errors = 0;
    if (!playerOpen()) { player.pauseVideo(); return; }
    player.setPlaybackRate(Number($("speed").value));
    const data = player.getVideoData?.();
    if (data?.video_id === current && data.title) { titles[current] = data.title; store.set("titles", titles); }
    if (!counted) {
      counted = true;
      heard = [...heard.filter(id => id !== current), current];
      store.set("heard:" + LIST, heard);
      counts[current] = (counts[current] || 0) + 1;
      recent = [current, ...recent].slice(0, 30);
      store.set("counts", counts);
      store.set("recent", recent);
      renderHistory();
    }
    show();
  }
  if (e.data === 0) ended();
  $("play").textContent = e.data === 1 ? "Pause" : "Play";
  $("viz").classList.toggle("on", e.data === 1);
  follow();
}

function ended() {
  if (sleepAfterSong) { sleepAfterSong = false; $("sleep").value = ""; return say("Sleep timer: stopped"); }
  if (radio) return tune();
  if (repeat) { counted = false; player.seekTo(0, true); player.playVideo(); return; }
  next();
}

function onError() {
  broken.add(current);
  if (radio) { say("This song can’t be played here. Radio resumes with the next one."); return; }
  if (++errors >= 5) return say("Several songs in a row couldn’t be played. Press Next to try again.");
  say("Can’t play that one, skipping…");
  setTimeout(next, 1200);
}

// Blurred background video
function follow() {
  if (!bgReady || !playerReady) return;
  const state = player.getPlayerState();
  const on = state === 1 && !document.hidden && playerOpen();
  if (!on) {
    bg.pauseVideo();
    if (state !== 3) $("back").classList.remove("on");
    return;
  }
  $("back").classList.add("on");
  const time = player.getCurrentTime();
  bg.mute();
  if (current !== bgId) { bgId = current; lastSeek = Date.now(); bg.loadVideoById(current, time); return; }
  const s = bg.getPlayerState();
  if (s === 3) return;
  if (s !== 1) bg.playVideo();
  bg.setPlaybackRate(Number($("speed").value));
  if (Math.abs(bg.getCurrentTime() - time) > 3 && Date.now() - lastSeek > 8000) {
    lastSeek = Date.now();
    bg.seekTo(time, true);
  }
}
setInterval(follow, 1000);
document.addEventListener("visibilitychange", () => {
  follow();
  if (!document.hidden && Date.now() - lastCheck > 60000) refresh();
});

/* ---------- choosing songs ---------- */
function load(id, seconds = 0) {
  current = id;
  counted = false;
  pending = true;
  clearTimeout(loadTimer);
  show();
  loadTimer = setTimeout(() => {
    pending = false;
    if (!playerReady) return;
    if (playerOpen()) player.loadVideoById(id, seconds);
    else player.cueVideoById(id, seconds);
  }, 400);
}

function pick(id) {                       // chosen by hand
  setRadio(false);
  errors = 0;
  broken.delete(id);
  if (current && current !== id) back.push(current);
  fwd = [];
  queue = queue.filter(q => q !== id);
  load(id);
}

function inOrder(step) {
  const all = songs.length, from = songs.indexOf(current);
  for (let n = 1; n <= all; n++) {
    const id = songs[((from + step * n) % all + all) % all];
    if (!hidden.has(id) && !broken.has(id)) return id;
  }
}

// A random song that hasn't played yet in this round
function unheard(avoid) {
  const others = playable().filter(id => id !== avoid);
  let pool = others.filter(id => !heard.includes(id));
  if (!pool.length) {
    // Every song has had a turn: start over, still holding back the latest quarter
    const keep = Math.floor(others.length / 4);
    heard = keep ? heard.filter(id => songs.includes(id)).slice(-keep) : [];
    store.set("heard:" + LIST, heard);
    pool = others.filter(id => !heard.includes(id));
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

function next() {
  if (!songs.length) return;
  setRadio(false);
  let id = queue.shift();
  if (!id) id = fwd.pop();
  if (!id && shuffle) id = unheard(current);
  id ||= inOrder(1);
  if (!id) return say("Nothing left to play. Check your hidden songs.");
  if (current) back.push(current);
  back = back.slice(-200);
  load(id);
  if ($("filter").value === "queue") render();
}

function prev() {
  if (!songs.length) return;
  setRadio(false);
  const id = back.pop() || inOrder(-1);
  if (!id) return;
  fwd.push(current);
  load(id);
}

/* ---------- radio: position comes from the clock ---------- */
function onAir() {
  const total = songs.reduce((sum, id) => sum + durations[id], 0);
  let at = (Date.now() / 1000) % total;
  for (const id of songs) {
    if (at < durations[id]) return [id, at];
    at -= durations[id];
  }
  return [songs[0], 0];
}
function tune() {
  const [id, at] = onAir();
  load(id, at);
}
function setRadio(on) {
  radio = on;
  $("radio").setAttribute("aria-pressed", on);
  if (on) { $("speed").value = "1"; tune(); }
  $("speed").disabled = on;
}
// After a broken song, rejoin when the station moves on
setInterval(() => { if (radio && broken.has(current) && onAir()[0] !== current) tune(); }, 3000);

/* ---------- display ---------- */
function show() {
  if (!current) return;
  if (!needsSound) say(titles[current] || name(current));
  store.set("last:" + LIST, current);
  document.title = `${titles[current] || name(current)} - My rotation`;
  $("saverimg").src = thumb(current);
  if (lite) $("bg").style.backgroundImage = `url(${thumb(current)})`;
  markCurrent(true);
}

function markCurrent(scroll) {
  $("list").querySelectorAll("li").forEach(li => {
    const on = li.dataset.id === current;
    li.firstChild.setAttribute("aria-pressed", on);
    if (on && scroll) {
      const ol = $("list"), top = li.offsetTop - ol.offsetTop;
      if (top < ol.scrollTop || top + li.offsetHeight > ol.scrollTop + ol.clientHeight)
        ol.scrollTop = top - ol.clientHeight / 2;
    }
  });
}

const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
setInterval(() => {
  if (playerReady && !document.hidden)
    $("time").textContent = `${clock(player.getCurrentTime() || 0)} / ${clock(player.getDuration() || 0)}`;
}, 500);

// Titles are fetched only when needed, then cached
const asked = new Set();
async function fetchTitle(id) {
  if (titles[id] || asked.has(id)) return;
  asked.add(id);
  try {
    const d = await (await fetch(`https://noembed.com/embed?url=https://www.youtube.com/watch?v=${id}`)).json();
    if (!d.title) return;
    titles[id] = d.title;
    store.set("titles", titles);
    document.querySelectorAll(`li[data-id="${id}"] .t`).forEach(el => el.textContent = d.title);
    if (id === current) show();
  } catch { asked.delete(id); }
}
const watcher = new IntersectionObserver(entries => entries.forEach(e => {
  if (!e.isIntersecting) return;
  watcher.unobserve(e.target);
  fetchTitle(e.target.dataset.id);
}));

function button(label, title, onclick, pressed) {
  const b = document.createElement("button");
  b.textContent = label;
  b.title = title;
  b.setAttribute("aria-label", title);
  if (pressed !== undefined) b.setAttribute("aria-pressed", pressed);
  b.onclick = onclick;
  return b;
}

function row(id, extra) {
  const li = document.createElement("li"), b = document.createElement("button");
  const img = new Image(), label = document.createElement("span");
  li.dataset.id = id;
  b.className = "song";
  img.loading = "lazy";
  img.alt = "";
  img.src = thumb(id);
  label.className = "t";
  label.textContent = name(id);
  b.append(img, label);
  if (fresh.has(id)) b.insertAdjacentHTML("beforeend", '<em>New</em>');
  if (extra) b.append(extra);
  b.onclick = () => pick(id);
  li.append(b);
  watcher.observe(li);
  return li;
}

function toggle(set, key, id) {
  set.has(id) ? set.delete(id) : set.add(id);
  store.set(key, [...set]);
  render();
}

function render() {
  const view = $("filter").value, q = $("search").value.trim().toLowerCase();
  let ids = view === "queue" ? queue : songs.filter(id =>
    view === "hidden" ? hidden.has(id) : !hidden.has(id) &&
    (view !== "fav" || favorites.has(id)) && (view !== "new" || fresh.has(id)));
  if (q) ids = ids.filter(id => name(id).toLowerCase().includes(q));
  const top = $("list").scrollTop;
  $("list").replaceChildren(...ids.map(id => {
    const li = row(id);
    const queued = queue.includes(id);
    li.append(
      button(queued ? "−" : "+", queued ? "Remove from queue" : "Play next", () => {
        queue = queued ? queue.filter(x => x !== id) : [...queue, id];
        render();
      }, queued),
      button("★", "Favorite", () => toggle(favorites, "fav", id), favorites.has(id)),
      button(hidden.has(id) ? "↺" : "✕", hidden.has(id) ? "Unhide" : "Hide", () => toggle(hidden, "hidden", id)),
    );
    return li;
  }));
  if (!ids.length && songs.length) $("list").innerHTML = "<li class='empty'>Nothing here yet.</li>";
  $("list").scrollTop = top;
  markCurrent(false);
}

function renderHistory() {
  if ($("w-history").classList.contains("closed")) return;
  const here = id => songs.includes(id);
  $("recent").replaceChildren(...recent.filter(here).slice(0, 10).map(id => row(id)));
  const most = songs.filter(id => counts[id]).sort((a, b) => counts[b] - counts[a]).slice(0, 10);
  $("top").replaceChildren(...most.map(id => {
    const n = document.createElement("small");
    n.textContent = `×${counts[id]}`;
    return row(id, n);
  }));
}

/* ---------- controls ---------- */
$("prev").onclick = prev;
$("next").onclick = () => { errors = 0; next(); };
$("play").onclick = () => {
  if (!playerReady) return;
  player.getPlayerState() === 1 ? player.pauseVideo() : player.playVideo();
};
const flag = (id, value) => $(id).setAttribute("aria-pressed", value);
flag("shuffle", shuffle);
flag("repeat", repeat);
$("shuffle").onclick = () => { shuffle = !shuffle; store.set("shuffle", shuffle); flag("shuffle", shuffle); };
$("repeat").onclick = () => { repeat = !repeat; store.set("repeat", repeat); flag("repeat", repeat); };
$("radio").onclick = () => setRadio(!radio);
$("radio").disabled = true;
$("speed").value = store.get("speed", "1");
$("speed").onchange = () => {
  store.set("speed", $("speed").value);
  if (playerReady) player.setPlaybackRate(Number($("speed").value));
};
$("sleep").onchange = () => {
  const v = $("sleep").value;
  clearTimeout(sleepTimer);
  sleepAfterSong = v === "song";
  if (Number(v)) sleepTimer = setTimeout(() => {
    player?.pauseVideo();
    $("sleep").value = "";
    say("Sleep timer: paused");
  }, v * 60000);
};
$("share").onclick = async () => {
  const url = `${location.origin}${location.pathname}?list=${LIST}&v=${current}`;
  try {
    await navigator.clipboard.writeText(url);
    $("share").textContent = "Copied!";
    setTimeout(() => $("share").textContent = "Copy link", 1500);
  } catch { prompt("Copy this link:", url); }
};
$("filter").onchange = render;
$("search").oninput = render;
// Searching needs every title, so fetch the rest a few at a time
$("search").onfocus = async () => {
  const todo = songs.filter(id => !titles[id]);
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) await fetchTitle(todo.shift()); }));
  if ($("search").value) render();
};

addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input,textarea,select")) return;
  const key = e.key.toLowerCase();
  if (key === " " && !e.target.closest("button")) { e.preventDefault(); $("play").click(); }
  if (key === "arrowright") { e.preventDefault(); $("next").click(); }
  if (key === "arrowleft") { e.preventDefault(); prev(); }
  if (key === "s") $("shuffle").click();
});

/* ---------- playlist discs ---------- */
function discs() {
  const extra = store.get("discs", []);
  if (!PLAYLISTS.concat(extra).some(p => p.id === LIST)) {
    extra.push({ id: LIST, name: `Disc ${PLAYLISTS.length + extra.length + 1}` });
    store.set("discs", extra);
  }
  const open = id => location.search = "?list=" + id;
  $("discs").replaceChildren(
    ...PLAYLISTS.concat(extra).map(p => button("💿 " + p.name, p.name, () => open(p.id), p.id === LIST)),
    button("＋ Add", "Add a playlist", () => {
      const text = prompt("Paste a YouTube playlist link:")?.trim();
      if (!text) return;
      const id = text.match(/[?&]list=([\w-]+)/)?.[1] || text;
      validList(id) ? open(id) : alert("That doesn’t look like a playlist link.");
    }),
  );
}
discs();
