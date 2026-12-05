# Wugang: Lantern Run · 雾港灯行

Pilot a canopy sampan along three twilight river legs. Chain lotus lanterns, carve around reefs, skim whirlpools, and reach Wugang Harbor before 90 seconds. Taking damage breaks your combo; a clean bridge crossing can restore one heart.

## Run and test

```sh
cd game
python3 -m http.server 8000
```

Open `localhost:8000` in a WebGL 2 browser. Serve over HTTP rather than opening `index.html` as a file. No install or build step is required. From `game/`, run `node test_logic.mjs` or `npm test` (tested with Node 24).

## Controls

| Action | Keyboard | Mouse or touch |
| --- | --- | --- |
| Sail | `Enter`, `Space`, or a direction key | Tap **Sail** or press the river |
| Steer | `A`/`D` or `←`/`→` | Drag left/right relative to where you pressed |
| Surge / slow | `W`/`S` or `↑`/`↓` | Drag up/down |
| Brake | Hold `Space` during a voyage | Drag down more than 45 px |
| Pause / resume | `P` or `Esc` | Pause button / **Resume voyage** |
| Mute / rematch | `M` / `R` on results | Speaker button / **Sail Again** |

## Routes and results

- **Daily** uses the current UTC date, with a repeatable `WG-YYYYMMDD` code. Standalone mode also reads `?seed=WG-20261205` or `#seed=WG-20261205`; **Sail Again** keeps that exact route and seed.
- **East Gate**, **Twin Arches**, and **Moonlit Mist** are fixed practice routes. Results show each completed leg’s grade and best score for the route or Daily seed. If browser storage is blocked, preferences and records last for the current page session.
- **Copy Result** omits the river layout. Standalone runs can also save a `1200×630` PNG and copy a Daily challenge link. Portal detection disables download and challenge-link controls. SDK hooks are local mocks; no real ads or rewards run.

## Portal upload

Package the following exact paths with `index.html` at the archive root:

```text
index.html
style.css
client.js
logic.js
routes.js
scene.js
audio.js
sdk.js
share.js
vendor/three.module.min.js
vendor/LICENSE-three.txt
assets/icon.svg
```

Do not package `shots/`, `design/`, `render_previews.cjs`, `test_logic.mjs`, archived reports, or unused vendor modules. The reference image is not a game asset. Configure and verify any real portal SDK in a separate integration pass.

`window.__omGame` exposes `getState()`, `getStats()`, `getSdkLog()`, `runSelfTests()`, and `sendAction(action)` for local verification.
