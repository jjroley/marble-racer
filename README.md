# Marble Racer

A mobile-first marble racing league. You build and name one marble; 24 rivals with their own personalities make up the rest of a 25-marble league. Watch (or simulate) every race of every season, and dig into the stats.

## How a season works

- **Schedule:** 90 races across 3 rounds, one round per track. The 25 marbles are the points of the affine plane over Z5, so in each round every pair of marbles meets exactly once, five at a time, grouped into 6 matchdays where every marble races once. Each marble races 18 times; every pair meets 3 times, once per track.
- **Scoring:** 5 / 3 / 1 / 0 / 0. Ties break on wins, 2nds, 3rds, then average finish.
- **Championship:** the top 5 race until one marble has 3 wins, cycling through the tracks.
- **Traits:** each marble has a racing style (All-rounder, Heavyweight, Featherweight, Bouncer, Grinder, Slider) that slightly changes its physics. They are tuned to be roughly even (`npm run test:traits`).
- **Replays:** every race stores its seed, so any past race can be replayed exactly.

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
    save.ts          save format (v2), IndexedDB storage, validation
    types.ts         marble types and physical traits
  league/
    roster.ts        the 24 rival marbles and their personalities
    league.ts        season schedule, scoring, championship, archive
    runner.ts        builds and simulates races for fixtures
    stats.ts         standings, records, head-to-head, aggregates
  game/
    tracks.ts        track definitions — pure data (sections + obstacles)
    path.ts          turns a track's sections into a sampled centreline
    sim.ts           Rapier world, obstacles, race rules — no rendering
    view.ts          three.js scene, track meshes, camera rig
    marbles.ts       marble textures, previews, rival roster
  ui/
    pages.ts         season hub, standings, stats, history, race and marble pages
    screens.ts       garage, post-race sheet, simulation progress
    hud.ts           in-race standings, countdown, camera controls, skip
scripts/
  tracktest.ts       every track: no self-overlap, every marble finishes (runs in CI)
  seasontest.ts      plays a full season + championship headless and checks the schedule
  traitbalance.ts    average finish by trait
  determinism.ts     checks a seed replays identically
```

The simulation (`sim.ts`) knows nothing about rendering, so races can run headless — in tests now, and later on a server to verify tournament results or to replay a race from its seed.

## Adding a track

Tracks live in `src/game/tracks.ts` as data: a theme (colours), a list of sections (`st(len, width, slope)`, `ar(degrees, radius, slope)`, `mk('name')`) and obstacles placed relative to named marks. Add it to `TRACKS`, then run `npm run test:tracks` to check it never runs into itself and every marble can finish. Note that changing a track changes how its old races replay.

## Scripts

```
npm run dev               dev server (open the network URL on your phone)
npm run build             type-check and build to dist/
npm run test:tracks -- 3  3 headless races per track, plus a layout overlap check
npm run test:season       full season + championship, schedule checks, sample stats
npm run test:traits -- 60 trait balance over 60 races
npm run sim:determinism   confirm the same seed gives the same result
```

Add `?debug` to the URL to expose `window.__mr` (fast-forward a race, inspect state).

## Deploying

Pushing to `main` runs `.github/workflows/deploy.yml`: type-check, 2 races on every track, build, and publish to GitHub Pages.
