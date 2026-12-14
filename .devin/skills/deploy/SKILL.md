---
name: deploy
description: Merge a PR and verify the production deploy end-to-end (CI + Railway + health check + functional validation)
argument-hint: "[pr-number]"
allowed-tools:
  - read
  - exec
  - grep
  - glob
---

Deploy a pull request to production and validate it landed correctly.

Production URL: https://london-bikes-production.up.railway.app
Deploy pipeline: push to `main` → GitHub Action `check` → Railway auto-deploy (`pnpm migrate && node .output/server/index.mjs`, see `railway.json`). `main` is protected — always go through a PR, never push directly.

## 1. Verify the PR is green

```bash
gh pr checks <pr>
```

BOTH checks must be `pass` before merging:
- `check` — GitHub Actions (lint, typecheck, tests, build vs real Postgres)
- `Devin Review` — automated code review

If pending, keep polling (`gh pr checks <pr> --watch`). If `check` fails: `gh run view <run-id> --log-failed`, fix, push, re-check.

## 2. Merge (squash, matching repo history)

```bash
gh pr merge <pr> --squash
git checkout main && git pull
```

Note the new merge commit's short sha — you'll need it in step 5.

## 3. Watch the main-branch CI

```bash
gh run list --branch main --limit 2
gh run watch <run-id> --exit-status
```

Railway only deploys after this `check` succeeds ("Wait for CI"). Do not wait on Railway before CI is green.

## 4. Monitor the Railway deploy

`RAILWAY_API_TOKEN` is a Railway account token (machine/org-level, not stored in `.env`). Never print its value. Because it is account-scoped, pass this project and environment explicitly (`-p 5b379c65-7baf-46cd-9a8d-19aa5d429b3a -e production`).

- **Devin (remote):** use the org secret — bind it in the command env (`RAILWAY_API_TOKEN=secret:org:RAILWAY_API_TOKEN`); it is not injected into the shell automatically.
- **Local dev:** export `RAILWAY_API_TOKEN` in your shell or sign in once with `npx -y @railway/cli login`.

```bash
unset RAILWAY_TOKEN   # prevents a stale project token from overriding RAILWAY_API_TOKEN
npx -y @railway/cli status -p 5b379c65-7baf-46cd-9a8d-19aa5d429b3a -e production   # service should be Online
npx -y @railway/cli logs -p 5b379c65-7baf-46cd-9a8d-19aa5d429b3a -e production --service server --lines 200
```

In the logs look for `prisma migrate deploy` (migrations applying or "No pending migrations"), then the server starting. A full build+deploy takes ~5-8 min. A short `502 Application failed to respond` during cutover is normal.

If `RAILWAY_API_TOKEN` is missing/expired, ask the user to create a new Account Token at https://railway.com/account/tokens and update the org secret `RAILWAY_API_TOKEN`.

## 5. Verify the deployed version via /api/health

`/api/health` returns `{"status":"ok","commit":"<short sha>"}` (sha from `RAILWAY_GIT_COMMIT_SHA`). Poll until `commit` equals the merge sha from step 2:

```bash
for i in $(seq 1 16); do
  sleep 30
  curl -sS https://london-bikes-production.up.railway.app/api/health
done
```

Do NOT try to detect the deploy via client asset hashes — server-only changes produce an identical frontend bundle.

## 6. Functional validation

- Check prod logs for feature evidence, e.g. the feed sync prints `[feed:sync] 796 stations, N new snapshots` every minute:
  `npx -y @railway/cli logs -p 5b379c65-7baf-46cd-9a8d-19aa5d429b3a -e production --service server --lines 300 | grep "feed:sync"`
- Or exercise the feature in the integrated browser against the production URL (open the site, trigger the affected flow).
- `/api/users` returns a count — quick DB-connectivity smoke test.

## Report

Summarize: merge sha, CI result, deploy result (migrate output + commit in /api/health), and the functional evidence found — or exactly which step failed and why.
