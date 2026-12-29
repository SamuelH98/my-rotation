# my-rotation

A retro, grainy web player for my YouTube playlist. The video that's playing also fills the background, heavily blurred.

## Features

**Listening:** shuffle that goes through the whole playlist before repeating, even across visits, real Previous history, repeat one, play-next queue, favorites, hidden songs, search, sleep timer, slowed / sped up, recently and most played, automatic skipping of unplayable videos.

**Desktop:** draggable, resizable windows with minimize, expand and close, a taskbar, desktop icons, a Notepad, five skins (each with light and dark modes), CRT scanlines, a screensaver and an LCD display (the visualizer is decorative).

**Sharing:** copy a link to a song, "New" badges, several playlists, radio mode, installable on a phone's home screen.

Keyboard: `Space` play/pause, `←` `→` previous/next, `S` shuffle.

Favorites, history, notes and settings are saved in your browser only.

## Use your own playlist

Edit `config.js`. Add more lines to get more "discs". The playlist must be public or unlisted.

Visitors can also open any playlist with `?list=PLAYLIST_ID`, or add one with the **＋ Add** button.

## Host it on GitHub Pages

1. Upload all the files to a public repo, keeping the folders.
2. Open **Settings → Pages** and choose **Deploy from a branch**.
3. Pick `main` and `/ (root)`, then save.

## Optional: more than 200 songs, and radio mode

Without this, the page reads the playlist from YouTube's embedded player, with no API key.

1. Create a key for the **YouTube Data API v3** in Google Cloud Console.
2. In the repo, open **Settings → Secrets and variables → Actions** and add it as `YT_API_KEY`.
3. Open **Actions → Update playlist → Run workflow**.

This writes `playlist.json` and refreshes it hourly. Changes to your playlist then appear on that schedule. GitHub can pause scheduled workflows in repos with no activity for 60 days.

To go back, delete `playlist.json` and the secret.

## Limitations

- Without `playlist.json`, only 200 songs load.
- Some videos can't be played on other sites.
- Opening the file directly from your computer may show a YouTube error.
- The blurred background loads a second video. It is replaced by a still image if your device asks to save data or reduce motion.
- Closing the player window pauses the video. Minimizing it keeps the music playing.
- Installed as an app, it still needs a connection to play.
