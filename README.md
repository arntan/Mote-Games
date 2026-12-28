# Mote Games

Small games, one folder each, served as one site by Cloudflare Pages (no build step).

- `mote-grow/` : Mote Grow, an underwater evolution game.

Saves live on the device and, once connected, in the player's Google Drive under `Apps/Mote Games/<game>` (`drive.file` scope), with a `History` folder.

Adding a game: new folder, a link in the root `index.html`, and its own storage-key and cache-name prefix (all games share one web address).
