# Supabase backend for shared leagues

Project: `marble-racer` (ref `bammwgeogdhtwscwfkay`, region ap-southeast-1).

The schema is append-only: `seasons` hold a schedule, `race_starts` hold the server time each race
began (first Start wins), and `results` hold finished races (first result wins). Standings, finals and
champions are derived by the client from those rows (`src/league/derive.ts`), so players can never
disagree or overwrite each other. Row-level security limits every table to league members; marbles
can only be edited by their owner.

Players sign in as guests (Supabase anonymous sign-in must be enabled under Authentication →
Sign In / Providers). Migrations in `migrations/` were applied in order.

Live races: the app syncs its clock with `server_time()`, and when a `race_starts` row appears it
runs the physics up to the server's "now", then stays in step with the server clock
(`Sim.advanceTo`). Because the physics is deterministic, every phone shows the same race.
