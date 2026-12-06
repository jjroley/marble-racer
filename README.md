# Marble Racer

A mobile-first marble racing game. Customize your marble, race four rivals down a 356 m course full of spinners, barriers, boost pads and bumpers, and build up your record over time.

Runs in the browser and installs to your phone's home screen as an app (PWA). Works offline after the first visit, and progress is saved on the device.

## Stack

| Part | Choice | Why |
| --- | --- | --- |
| Build | Vite + TypeScript | Fast dev server, simple static output |
| Rendering | three.js | 3D scene, cameras, materials |
| Physics | Rapier (`rapier3d-deterministic-compat`) | Fast WASM physics, continuous collision detection, and identical results on every device for the same seed |
| Install / offline | `vite-plugin-pwa` (Workbox) | Home-screen install, offline cache, auto-update |
| Saves | IndexedDB (localStorage fallback) | Survives restarts; backup/restore to a JSON file |

## Layout

```
src/
  main.ts            app flow: home → garage → race → results, game loop, saving
  core/
    rng.ts           seeded random numbers (same seed = same race)
    save.ts          save format, IndexedDB storage, validation, stats
    types.ts         marble look types
  game/
    tracks.ts        track definitions — pure data (sections + obstacles)
    path.ts          turns a track's sections into a sampled centreline
    sim.ts           Rapier world, obstacles, race rules — no rendering
    view.ts          three.js scene, track meshes, camera rig
    marbles.ts       marble textures, previews, rival roster
  ui/
    hud.ts           in-race standings, countdown, camera controls
    screens.ts       home, garage and results screens
scripts/
  simtest.ts         headless races for tuning and CI
  determinism.ts     checks a seed replays identically
```

The simulation (`sim.ts`) knows nothing about rendering, so races can run headless — in tests now, and later on a server to verify tournament results or to replay a race from its seed.

## Adding a track

Tracks live in `src/game/tracks.ts` as data. A track is a list of sections (`st(len, width, slope)`, `ar(degrees, radius, slope)`, `mk('name')`) and a list of obstacles placed relative to named marks. Run `npm run sim` after changes to make sure every marble can finish.

## Scripts

```
npm run dev               dev server (open the network URL on your phone)
npm run build             type-check and build to dist/
npm run sim -- 10         run 10 headless races and report times, lead changes, stalls
npm run sim:determinism   confirm the same seed gives the same result
```

Add `?debug` to the URL to expose `window.__mr` (fast-forward a race, inspect state).

## Deploying

Pushing to `main` runs `.github/workflows/deploy.yml`: type-check, a 3-race physics smoke test, build, and publish to GitHub Pages.
