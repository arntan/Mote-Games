# Play logs
The game (mote-grow-mp) posts to https://mote-logs.arntan.workers.dev/log. D1 database `mote-logs` (02649c12-a83f-45f2-94c2-91cb74ec874d).
Read it through the Cloudflare connector. Never pull whole chunks: filter in SQL.
- `sessions`: one per app open; `summary` JSON, `build`, `dev`, `keep`, `last`.
- `chunks.data`: JSON lines `[kind, ms since session start, ...]`. Kinds: p (t,x,y,vx,vy,angle,hp), state, press, set, hit (part,target,dmg,hp left,closing,along,angle 90=straight,toughness,target toughness), hurt, w (columns, rows: every frame around hits), f (fps, busy ms, worst ms, creatures), toast, bench, error, picture, stress-start, stress-end.
- `pics.jpg`: base64 JPEG.
- The game's stamp shows the clock: session `started` + ms = clock time.
