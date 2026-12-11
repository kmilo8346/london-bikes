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

`pnpm dev` auto-starts the Postgres container and waits for it to be healthy.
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

Data source: TfL `livecyclehireupdates.xml`, fetched server-side every ~60s and
snapshotted into Postgres for the risk model.

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) on every PR and push to `main`:
lint, type-check, tests and build against a real Postgres service container.
Railway auto-deploys `main` after CI passes ("Wait for CI"). Deploy config is
declared in `railway.json`: migrate runs before the server starts, with
`/api/health` as the health check. `DATABASE_URL` is a Railway variable
referencing the Postgres service.

## AI usage

Built with Devin (Cognition) for scaffolding, implementation and review.
