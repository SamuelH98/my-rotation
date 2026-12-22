# my-rotation

A retro, grainy web player for my YouTube playlist. The video that's playing also fills the background, heavily blurred.

## Features

- The track list rechecks the playlist every 5 minutes, with no code edits or API key
- Previous, play/pause, next and shuffle
- Clickable track list with thumbnails
- Works on desktop and mobile layouts

## Use your own playlist

In `index.html`, change this line to your playlist ID (the part after `list=` in the link):

```js
const PLAYLIST_ID = "PLZROa_JLOcu8";
```

The playlist must be public or unlisted.

## Host it on GitHub Pages

1. Upload `index.html` to a public repo.
2. Open **Settings → Pages** and choose **Deploy from a branch**.
3. Pick `main` and `/ (root)`, then save.

## Limitations

- YouTube's embedded player loads up to 200 songs from a playlist.
- Some videos can't be played on other sites.
- Opening the file directly from your computer may show a YouTube error.
- The blurred background loads a second video, so it uses extra data and battery.
