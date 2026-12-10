# Marble Racer

A mobile-first marble racing league. You build and name one marble; 24 rivals with their own personalities make up the rest of a 25-marble league. Watch (or simulate) every race of every season, and dig into the stats.

## How a season works

- **Tracks:** five tracks — Sunset Speedway, Glacier Pass, Jungle Run, and the two long ones, Hammer Falls and Clockwork Canyon, built from their own obstacles: side-swinging wedge-head hammers, tumble drums, piston floors, paddle wheels, pinball flippers and mogul jumps. Each season uses 3 of them, rotating so every track sits out in turn.
- **Schedule:** 90 races in 18 matchdays of 5. The 25 marbles are the points of the affine plane over Z5: its 30 lines are the groups of five, and its 6 parallel classes are the matchdays, so every marble races once per matchday and every pair meets once per round. Each matchday is on one track, the track changes every matchday, and each group's three meetings land on three different tracks, so every pair meets once on each track.
- **Scoring:** 5 / 3 / 1 / 0 / 0. Ties break on wins, 2nds, 3rds, then average finish.
- **Championship:** the top 5 race until one marble has 3 wins, cycling through that season's 3 tracks.
- **Physics stars:** every marble has six stats rated 1-5 stars (Weight, Bounce, Grip, Aero, Spin, Core), each a very small change to mass, restitution, friction, linear damping, angular damping and moment of inertia. The user can tune any marble. More stars is not simply better (`npm run test:stats`).
- **Determinism and replays:** physics only runs after Start, in fixed 1/120 s steps on Rapier's cross-platform deterministic build. Every race stores its seed and each racer's stars, so watching, skipping, simulating and replaying a race all give the identical result (`npm run test:determinism`). Races from before star stats replay with the racing styles they ran with.

Runs in the browser and installs to your phone's home screen as an app (PWA). Works offline after the first visit, and progress is saved on the device.

## Shared leagues

Friends join a league with a 6-letter invite code (guest sign-in, Supabase backend; see `supabase/`).
Each member builds and tunes one marble; computer marbles fill the field to 25. Members who join
mid-season race from the next season.

Live races: tapping Start asks the server to record a start time (first tap wins) and broadcasts it
to everyone on that race's screen. Each phone syncs its clock with the server, runs the physics up to
the server's "now" (`Sim.advanceTo`) and then stays in step with it, so a phone that opens the race
late or comes back from the background lands on exactly the same frame as everyone else. Results,
seasons and starts are append-only rows; standings, finals and champions are derived from them
(`src/league/derive.ts`). Add `?mockserver` to the URL to use an in-browser stand-in backend shared
by tabs, for testing without Supabase.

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
    types.ts         marble types, star stats and their physics values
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
  statbalance.ts     average finish for all-1 to all-5 star marbles
  determinism.ts     watched / skipped / simulated / replayed races must be identical (runs in CI)
```

The simulation (`sim.ts`) knows nothing about rendering, so races can run headless — in tests now, and later on a server to verify tournament results or to replay a race from its seed.

## Adding a track

Tracks live in `src/game/tracks.ts` as data: a theme (colours), a list of sections (`st(len, width, slope)`, `ar(degrees, radius, slope)`, `mk('name')`) and obstacles placed relative to named marks. Add it to `TRACKS`, then run `npm run test:tracks` to check it never runs into itself and every marble can finish. Obstacle kinds include bumpers, spinners, wedges, gates, boosts, dividers, `hammer` (a pendulum swinging wall to wall; its wedge head shoves marbles toward the tip), `drum` (a rotating barrel over an open section, with seeded random fins and notches in its exit rim), `pistons` (blocks popping out of the floor in a pattern), `wheel` (a paddle wheel; forward wheels span the track, backward ones have staggered paddles) and `flipper`. Sections can be `open` (no floor or walls) or have a `wave` of mogul humps. A marble that makes no progress for 9 s is moved 3 m ahead, and `test:tracks` prints how often that happens (`unstick=`); keep it near zero. Note that changing a track changes how its old races replay.

## Scripts

```
npm run dev               dev server (open the network URL on your phone)
npm run build             type-check and build to dist/
npm run test:tracks -- 3  3 headless races per track, plus a layout overlap check
npm run test:season       full season + championship, schedule checks, sample stats
npm run test:stats -- 60  how much stars matter, over 60 races
npm run test:determinism  watched, skipped, simulated and replayed races must match
npm run test:livesync     phones joining late or backgrounded stay frame-identical
npm run test:derive       a season rebuilt from results alone plays out correctly
```

Add `?debug` to the URL to expose `window.__mr` (fast-forward a race, inspect state).

## Deploying

Pushing to `main` runs `.github/workflows/deploy.yml`: type-check, 2 races on every track (one with extreme stars), the determinism check, build, and publish to GitHub Pages.
