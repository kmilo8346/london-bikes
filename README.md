# London Bikes

Nuxt 4 app that shows live Santander Cycles availability in London and helps a
registered user plan a ride, suggesting stations to pick up and dock a bike with
a fill-risk indicator.

Live: https://london-bikes-production.up.railway.app

## Run locally

Requirements: Node 24+, pnpm 12+, Docker (for local Postgres).

```bash
pnpm install
pnpm dev        # starts Postgres (docker compose) + Nuxt on :3000
pnpm test       # unit + integration tests (vitest, uses the docker DB)
pnpm lint
pnpm type-check
```

`pnpm dev` auto-starts the Postgres and Mailpit containers, applies pending
migrations, and ensures a verified local demo account
(`demo@londonbikes.test` / `demo1234`) when `DATABASE_URL` points to localhost.
If `DATABASE_URL` is unset it points to the local container; copy
`.env.example` to `.env` to override.

Useful DB commands:

```bash
pnpm migrate              # apply pending migrations (also runs on deploy)
pnpm prisma migrate dev   # create a new migration from schema changes
pnpm prisma studio        # DB GUI
```

## Architecture

```
app/        Nuxt pages, components, Pinia stores
server/
  api/        Nitro routes
  services/   business logic (feed sync, trip planning)
  tasks/      periodic TfL feed fetch
  database/   Prisma client (generated) + migrations
shared/     types + pure functions shared front/back (distance, risk model)
tests/      vitest: unit (pure functions) + integration (routes vs real DB)
prisma/     schema + migrations
scripts/    dev tooling (auto-start Postgres)
```

### Data source: BikePoint instead of the XML feed

The brief asks for the [TfL `livecyclehireupdates.xml` feed](https://www.tfl.gov.uk/tfl/syndication/feeds/cycle-hire/livecyclehireupdates.xml), but that file stopped updating on 13 Nov 2026: TfL [migrated the Santander Cycles service](https://tfl.gov.uk/info-for/media/press-releases/2026/october/tfl-and-santander-to-make-bike-hire-quicker-and-easier-than-ever) ([newsroom release](https://tfl-newsroom.prgloo.com/news/tfl-and-santander-to-launch-brand-new-santander-cycles-app-with-major-upgrades-to-make-bike-hire-quicker-and-easier-than-ever)) between 13–17 Nov for their new app, and the XML has been frozen since.

We therefore use the official [`api.tfl.gov.uk/BikePoint`](https://api.tfl.gov.uk/BikePoint) JSON feed instead — it covers every field the brief lists (`id`, `terminalName`, `name`, `lat`, `long`, status flags, bike/dock counts) and additionally exposes a **per-station `modified` timestamp**, which we store on each station and use to snapshot only real changes. It is fetched server-side every ~60s and snapshotted into Postgres for the risk model.

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) on every PR and push to `main`:
lint, type-check, tests and build against a real Postgres service container.
Railway auto-deploys `main` after CI passes ("Wait for CI"). Deploy config is
declared in `railway.json`: migrate runs before the server starts, with
`/api/health` as the health check. `DATABASE_URL` is a Railway variable
referencing the Postgres service.

## Emails (signup verification)

Local: captured by Mailpit (UI at `http://localhost:8025`). Production: SendGrid
API (`SENDGRID_API_KEY`), From `kmilo8346@gmail.com`. Caveat: since no custom
domain is verified, verification emails may land in spam — expected until a
domain is authenticated.

## AI usage

Built with Devin (Cognition) for scaffolding, implementation and review.
