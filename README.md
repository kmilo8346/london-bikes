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

## Risk model

All risk and trip-scoring logic lives in pure functions inside `server/services/trip-planner.ts` (with Haversine distance in `shared/distance.ts`) so it can be unit-tested without the feed or database (`tests/unit/trip-planner.test.ts`, `tests/unit/distance.test.ts`).

**Distance and ETA assumptions:**
- Straight-line Haversine distance (`<= 1500 m` max walk to a station; trips `< 50 m` rejected as same place).
- Walking: `80 m/min` (~4.8 km/h) with a `1.3x` detour factor in trip planning (`80 m/min` straight-line in the near-home list). Cycling: `250 m/min` (~15 km/h) with a `1.25x` detour factor. Minimum leg duration is `1 min`, and drop-off ETA is `walkToPickupMinutes + bikeMinutes`.

**Fill-risk calculation (`assessDropoffRisk`):**
- **Snapshot projection (`riskCertainty: 'high'`):** Uses `station_snapshot` rows from the last `30 minutes` (`SNAPSHOT_WINDOW_MINUTES = 30`) when at least `2` snapshots span `>= 10 minutes` (`MIN_SNAPSHOT_SPAN_MINUTES = 10`). Because snapshots are deduplicated on `(station_id, captured_at)`, the elapsed denominator includes quiet time up to `now`: `ratePerMin = (currentEmptyDocks - firstEmptyDocks) / elapsedMinutes`. Projects `estimatedFreeDocks = clamp(round(currentEmptyDocks + ratePerMin * etaMinutes), 0, nbDocks)` → **High** (`<= 1`), **Medium** (`2–3`), **Low** (`>= 4`).
- **Cold-start fallback (`riskCertainty: 'low'`):** Without enough history, falls back to current occupancy → **High** (`>= 85%` occupied or `<= 1` free dock), **Medium** (`>= 65%` or `<= 3` free docks), **Low** otherwise, and flags lower certainty in the UI.
- **Retention:** Snapshots older than 24 hours are pruned nightly (`snapshots:prune`).

**Why it is reasonable and where it can be wrong:**
- **Reasonable:** Uses live directional trend (filling vs. emptying) rather than static counts alone, accounts for deduplicated quiet periods, degrades gracefully on cold start, and stays pure and deterministic to unit-test.
- **Limits:** Assumes a linear fill rate (misses commute spikes, train arrivals, or TfL rebalancing trucks); relies on first-to-now endpoints (sensitive to a single noisy snapshot); has no multi-day/time-of-day baseline (24h retention) or weather/event context; and depends on approximate Haversine ETAs rather than street-network routing.

## Decisions, trade-offs, and what was left out

- **No geospatial index / PostGIS (conscious trade-off for time and scale):** All ~800 Santander Cycles stations are fetched from Postgres and filtered/sorted with Haversine in Nitro. At ~800 rows this is fast and keeps the schema simple, though it scales linearly; for larger datasets or viewport-bounded DB queries, PostGIS (`geography(Point)` + GiST index) would be the right upgrade.
- **Synthetic stair-step routes & constant-speed ETAs instead of a routing API:** Due to time constraints, trip polylines use deterministic stair-step paths (`buildStreetPath`) and ETAs use Haversine + detour constants rather than integrating Google Directions API.
- **In-process Nitro cron + Postgres lock instead of a dedicated worker:** Running `feed:sync` via `nitro.experimental.tasks` avoids provisioning a separate worker/Redis queue. Concurrency and the 1/min rate limit are enforced in Postgres via a single-row `feed_sync_state` lease (`locked_until` + `next_sync_at`), and writes run as one `jsonb_to_recordset` SQL statement (which also avoided a Prisma 7 memory leak when compiling ~800 queries per minute). A dedicated worker would better isolate background ingestion from web traffic.
- **No E2E test suite (Cypress):** Due to time constraints, coverage relies on unit tests and API integration tests against a real Postgres DB, leaving out browser end-to-end tests.
- **SendGrid without a verified custom domain:** Production verification emails work through SendGrid, but without an authenticated sending domain they may land in spam.

## Next steps (2 weeks, 3 developers)

### Backlog

1. **AI coding conventions (`AGENTS.md`):** Document clear project conventions and structure guidelines for AI tools to keep generated code consistent and readable.
2. **Verified SendGrid domain:** Authenticate a custom sending domain so verification emails do not land in spam.
3. **Observability & Sentry:** Add structured logging, metrics, and production error/sync alerts.
4. **Automated error triage (Devin bot on Sentry):** Connect Sentry production alerts to a Devin automation/bot that investigates errors, opens fix PRs, and notifies the team for human approval.
5. **Dedicated TfL sync worker:** Move the periodic feed sync out of the Nitro web server into an independent worker process.
6. **PostGIS + GiST spatial index:** Replace in-memory Haversine filtering with spatial queries in Postgres.
7. **Cypress E2E suite in CI:** Cover the core user flows (explore/search, auth/verify, home & favorites, trip planning) to lock in the UX and prevent regressions when iterating quickly with AI.
8. **Real routing with Google Directions API:** Replace stair-step polylines and constant-speed estimates with real cycling/walking routes, ETAs, and turn-by-turn steps.
9. **Risk model v2:** Feed real Google Directions ETAs into the projection and add pickup-station risk (chance of running out of bikes while walking to pick up).
10. **Live trip mode ("Start trip"):** Real-time geolocation tracking with turn-by-turn guidance powered by Google Directions steps.

### 2-week execution plan (Tech Lead + 2 Fullstack devs)

| Role | Week 1 (Days 1–5) | Week 2 (Days 6–10) |
|---|---|---|
| **Tech Lead** | AI conventions in `AGENTS.md` (D1) · Verified SendGrid domain (D2) · Observability & Sentry (D3–5) · PR reviews | Devin bot on Sentry with human-in-the-loop PR approval (D6–8) · Final integration, QA & release (D9–10) |
| **Dev 1 (Fullstack)** | Dedicated TfL sync worker (D1–2) · PostGIS + GiST spatial index (D3–5) | Risk model v2: Google Directions ETAs + pickup-station risk (D6–9) · Integration support (D10) |
| **Dev 2 (Fullstack)** | Cypress E2E suite in CI to lock in current UX (D1–3) · Google Directions API integration: routes, ETAs & steps (D4–5) | Live "Start trip" mode with geolocation & turn-by-turn guidance (D6–9) · Expand Cypress E2E for new flows (D10) |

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

Built with **Devin (Cognition)** as part of a structured, human-in-the-loop workflow:

- **Planning & implementation:** I owned the architecture, product decisions, Figma mockups (`DESIGN.md`), and task breakdown into small PRs. Devin assisted with planning, implementation, debugging, and writing unit and integration tests under my direction.
- **Verification & review:** Devin ran manual browser end-to-end checks and delivered screen recordings for me to review alongside my own manual QA. Every PR was also reviewed by **Devin Review** in addition to GitHub Actions CI.
- **Automated deploy verification:** Once CI and Devin Review passed, a custom `deploy` skill I built monitored the Railway production deployment and validated that the live app and core flows were working properly.
