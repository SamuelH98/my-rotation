// Writes playlist.json from the YouTube Data API. Needs the YT_API_KEY variable.
import { readFile, writeFile } from "node:fs/promises";

const key = process.env.YT_API_KEY;
if (!key) { console.log("No YT_API_KEY set, nothing to do."); process.exit(0); }

const config = await readFile("config.js", "utf8");
const lists = [...config.matchAll(/^\s*\{\s*id:\s*["']([\w-]+)["']/gm)].map(m => m[1]);

async function api(path, params) {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key })}`);
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}
const seconds = iso => {
  const [, d = 0, h = 0, m = 0, s = 0] = iso.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/) || [];
  return +d * 86400 + +h * 3600 + +m * 60 + +s;
};

const playlists = {};
for (const list of lists) {
  const ids = [];
  let pageToken = "";
  do {
    const page = await api("playlistItems", { part: "contentDetails", playlistId: list, maxResults: 50, pageToken });
    ids.push(...page.items.map(i => i.contentDetails.videoId));
    pageToken = page.nextPageToken || "";
  } while (pageToken);

  const found = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const page = await api("videos", { part: "snippet,contentDetails,status", id: ids.slice(i, i + 50).join() });
    for (const v of page.items) {
      const duration = seconds(v.contentDetails.duration);
      if (v.status.embeddable && v.status.privacyStatus !== "private" && duration)
        found.set(v.id, { id: v.id, title: v.snippet.title, duration });
    }
  }
  playlists[list] = { items: [...new Set(ids)].map(id => found.get(id)).filter(Boolean) };
  console.log(`${list}: ${playlists[list].items.length} songs`);
}
await writeFile("playlist.json", JSON.stringify({ playlists }, null, 1) + "\n");
