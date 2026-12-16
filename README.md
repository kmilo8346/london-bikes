# London Bikes

Nuxt 4 app that shows live Santander Cycles availability in London and helps a
registered user plan a ride, suggesting stations to pick up and dock a bike with
a fill-risk indicator.

Live: https://london-bikes-production.up.railway.app

## Run locally

Requirements: Node 24+, pnpm 12+, Docker (for local Postgres and Mailpit).

```bash
pnpm install
pnpm dev        # starts Postgres + Mailpit (docker compose), migrates, seeds demo user, starts Nuxt on :3000
pnpm test       # unit + integration tests (vitest, uses the docker DB)
pnpm lint
pnpm type-check
```

`pnpm dev` auto-starts the Postgres and Mailpit containers, applies pending
migrations, and ensures a verified local demo account
(`demo@londonbikes.test` / `demo1234`) when `DATABASE_URL` points to localhost.
If `DATABASE_URL` is unset it points to the local container; copy
`.env.example` to `.env` to override (set `GOOGLE_MAPS_API_KEY` if you want
Google Places address autocomplete locally).

Useful DB commands:

```bash
pnpm migrate              # apply pending migrations (also runs on deploy)
pnpm prisma migrate dev   # create a new migration from schema changes
pnpm prisma studio        # DB GUI
```

## Architecture

```
Browser (Nuxt 4 · Vue 3 · Nuxt UI · MapLibre GL · Pinia)
   │
   ▼  HTTP / cookies
Nitro Server (server/api/* · server/services/*)
   ├── Scheduled tasks (nitro.experimental.tasks)
   │     ├── feed:sync (* * * * *) ──► api.tfl.gov.uk/BikePoint
   │     └── snapshots:prune (03:17 daily)
   ├── External APIs
   │     ├── Google Places API (address autocomplete & details)
   │     └── SendGrid API (prod) / Mailpit SMTP (local)
   ▼
PostgreSQL (Prisma)
   ├── station · station_snapshot · feed_sync_state
   └── users · email_verification_code · favorites
```

Directory layout:

```
app/        Nuxt pages, components, layouts, middleware, Pinia auth store
server/
  api/        Nitro routes (thin handlers)
  services/   business logic (feed sync, trip planner, favorites, Google Places)
  tasks/      periodic TfL feed fetch + nightly snapshot pruning
  utils/      session/password auth, verification codes, mailer
  database/   Prisma client (generated)
shared/     types + pure functions shared front/back (distance, walking time)
tests/      vitest: unit (pure functions) + integration (routes vs real DB)
prisma/     schema + migrations
scripts/    dev and test tooling (auto-start Postgres/Mailpit, dev seed)
```

### Data source: BikePoint instead of the XML feed

The brief asks for the [TfL `livecyclehireupdates.xml` feed](https://www.tfl.gov.uk/tfl/syndication/feeds/cycle-hire/livecyclehireupdates.xml), but that file stopped updating on 13 Nov 2026: TfL [migrated the Santander Cycles service](https://tfl.gov.uk/info-for/media/press-releases/2026/october/tfl-and-santander-to-make-bike-hire-quicker-and-easier-than-ever) ([newsroom release](https://tfl-newsroom.prgloo.com/news/tfl-and-santander-to-launch-brand-new-santander-cycles-app-with-major-upgrades-to-make-bike-hire-quicker-and-easier-than-ever)) between 13–17 Nov for their new app, and the XML has been frozen since.

We therefore use the official [`api.tfl.gov.uk/BikePoint`](https://api.tfl.gov.uk/BikePoint) JSON feed instead — it covers every field the brief lists (`id`, `terminalName`, `name`, `lat`, `long`, status flags, bike/dock counts) and additionally exposes a **per-station `modified` timestamp**, which we store on each station and use to snapshot only real changes. It is fetched server-side at most once per minute and snapshotted into Postgres for the risk model.

## Risk model and time estimation

All risk and trip-scoring logic lives in pure functions inside `server/services/trip-planner.ts` (with Haversine distance in `shared/distance.ts`) so it can be unit-tested without the feed or database (`tests/unit/trip-planner.test.ts`, `tests/unit/distance.test.ts`).

### Distance and ETA assumptions

- **Distance:** Straight-line Haversine distance between coordinates. Stations farther than `1500 m` from the origin or destination are excluded; trips shorter than `50 m` are rejected as same place.
- **Walking time:** `80 m/min` (~4.8 km/h) with a `1.3x` street-detour multiplier in trip planning (and `80 m/min` straight-line in the near-home station list).
- **Cycling time:** `250 m/min` (~15 km/h) with a `1.25x` street-detour multiplier.
- **Minimum leg duration:** `1 minute`. Arrival ETA at a drop-off station is `walkToPickupMinutes + bikeMinutes`.

### Fill-risk calculation (`assessDropoffRisk`)

1. **Snapshot projection (`riskCertainty: 'high'`):**
   - Queries `station_snapshot` rows for each candidate drop-off station over the last `30 minutes` (`SNAPSHOT_WINDOW_MINUTES = 30`).
   - Requires at least `2` snapshots spanning at least `10 minutes` (`MIN_SNAPSHOT_SPAN_MINUTES = 10`).
   - Because snapshots are deduplicated on `(station_id, captured_at)` when a station's `modified` timestamp does not change, the elapsed denominator includes any quiet time between the last snapshot and `now`:
     `ratePerMin = (currentEmptyDocks - firstEmptyDocks) / elapsedMinutes`.
   - Projects free docks on arrival: `estimatedFreeDocks = clamp(round(currentEmptyDocks + ratePerMin * etaMinutes), 0, nbDocks)`.
   - Maps the projection to a risk level:
     - **High:** `<= 1` free dock expected on arrival
     - **Medium:** `2–3` free docks expected on arrival
     - **Low:** `>= 4` free docks expected on arrival
2. **Cold-start fallback (`riskCertainty: 'low'`):**
   - When there is not enough history (e.g. just after startup or a quiet station with fewer than 2 snapshots in the window), falls back to current occupancy:
     - **High:** occupancy `>= 85%` or `<= 1` free dock now
     - **Medium:** occupancy `>= 65%` or `<= 3` free docks now
     - **Low:** otherwise
   - The UI flags this estimate as lower certainty.
3. **Retention:** Snapshots older than 24 hours are pruned nightly (`snapshots:prune`).

### Why this model is reasonable — and its limits

- **Reasonable:** Uses live directional trend (filling vs. emptying) rather than static counts alone, handles deduplicated quiet intervals without inflating the rate, degrades gracefully on cold start, and stays deterministic and fast to test.
- **Limits:**
  - **Linear extrapolation:** Assumes the recent fill rate continues steadily; misses sudden commute spikes, train arrivals, or TfL rebalancing trucks.
  - **Endpoint sensitivity:** Uses the first snapshot in the window and current state, so a single burst right at the start of the window can skew the slope.
  - **No seasonality or context:** Pruning at 24h prevents time-of-day / day-of-week baselines, and the model ignores weather or local events.
  - **Approximate ETA:** Straight-line detour factors do not reflect one-way streets, bridges, hills, or traffic lights.

## Decisions, trade-offs, and what was left out

- **No geospatial index / PostGIS (conscious trade-off for time and scale):** All ~800 Santander Cycles stations are fetched from Postgres and filtered/sorted with Haversine in Nitro. At ~800 rows this is fast and keeps the schema simple, though it scales linearly; for larger datasets or viewport-bounded DB queries, PostGIS (`geography(Point)` + GiST index) would be the right upgrade.
- **Synthetic stair-step routes & constant-speed ETAs instead of a routing API:** Due to time constraints, trip polylines use deterministic stair-step paths (`buildStreetPath`) and ETAs use Haversine + detour constants rather than integrating a real routing engine (OSRM or Google Directions).
- **In-process Nitro cron + Postgres lock instead of a dedicated worker:** Running `feed:sync` via `nitro.experimental.tasks` avoids provisioning a separate worker/Redis queue. Concurrency and the 1/min rate limit are enforced in Postgres via a single-row `feed_sync_state` lease (`locked_until` + `next_sync_at`), and writes run as one `jsonb_to_recordset` SQL statement (which also avoided a Prisma 7 memory leak when compiling ~800 queries per minute). A dedicated worker would better isolate background ingestion from web traffic.
- **Stateless encrypted cookie sessions (`h3` `useSession` + Node `scrypt`):** Simple, zero extra auth dependencies, `httpOnly` / `SameSite=Lax` cookies, trading off instant server-side session revocation before the 7-day expiry.
- **Pragmatic frontend state:** Pinia manages `auth` (`app/stores/auth.ts`), while explorer, favorites, and trip state live in page components (`index.vue`, `favorites.vue`, `plan.vue`). Faster to ship, at the cost of larger page files and less cross-page state sharing.
- **Left out / known caveats:** Real turn-by-turn routing, E2E test suite, custom authenticated sending domain for SendGrid (emails may land in spam), and multi-day historical risk modeling.

## Next steps (2 weeks, 3 developers)

- **End-to-end regression suite (Cypress):** Add Cypress E2E tests in CI covering the core journeys (explore/search, signup/verify/login, home & favorites, trip planning) to lock in the current UX and prevent regressions when iterating quickly—especially with AI-assisted changes.
- **Real routing & geospatial queries:** Replace synthetic stair-step paths and constant-speed ETAs with a real cycling/walking routing engine (OSRM or Google Directions), and introduce PostGIS + GiST indexes for spatial filtering and nearest-station queries.
- **Dedicated sync worker & stronger risk model:** Move TfL feed ingestion into a dedicated worker process, retain longer historical aggregates, and upgrade the risk model with time-of-day / day-of-week seasonality and weighted/regression trend estimation.
- **Frontend modularity:** Break the larger page components (`index.vue`, `favorites.vue`, `plan.vue`) into smaller composables and UI components, and move favorites and active trip state into Pinia stores.
- **Production readiness, observability & automated triage:** Authenticate a custom sending domain in SendGrid, add structured logging, metrics, and sync/error alerts, and wire an automated triage agent (e.g. a Devin bot/automation monitoring production errors to open fix PRs and notify for human approval).

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) runs on every PR and push to `main`:
lint, type-check, unit + integration tests, and build against a real Postgres service container.
Railway auto-deploys `main` after CI passes ("Wait for CI"). Deploy config is
declared in `railway.json`: `pnpm migrate` runs before the server starts, with
`/api/health` as the health check. `DATABASE_URL` is a Railway variable
referencing the Postgres service.

## Emails (signup verification)

Local: captured by Mailpit (UI at `http://localhost:8025`). Production: SendGrid
API (`SENDGRID_API_KEY`), From `kmilo8346@gmail.com`. Caveat: since no custom
domain is verified, verification emails may land in spam — expected until a
domain is authenticated.

## AI usage

Built with Devin (Cognition) as an engineering accelerator. I owned the
architecture, product decisions, Figma mockups (`DESIGN.md`), task breakdown
into small PRs, and code/UX review; Devin handled scaffolding, iterative
implementation, debugging, and writing unit and integration tests under my
direction.
