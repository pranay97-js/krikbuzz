# Krikbuzz Live

**Live Demo:** [https://krikbuzz-cpwq.onrender.com/](https://krikbuzz-cpwq.onrender.com/) · **Repo:** [github.com/pranay97-js/krikbuzz](https://github.com/pranay97-js/krikbuzz)

[QA results](docs/qa/README.md) | [Benchmarks](docs/benchmarks/README.md) | [Demo walkthrough](docs/DEMO_SCRIPT.md)

The Render demo can take about a minute to wake after an idle period. Wait for the Live indicator before testing replay.

[Project & Architecture Guide](docs/PROJECT_GUIDE.md) · [System Diagram](docs/diagrams/Architecture.png) · [HLD](docs/diagrams/HLD.png) · [LLD](docs/diagrams/LLD.png) · [API Docs](docs/API.md)

Watch Mumbai Meteors play Delhi Falcons in a continuous simulated T20. Each ball is written to PostgreSQL before publication. Sign in for next-over picks and moderated chat. Anyone can follow the score, inspect both innings and ask questions.

![Desktop match centre](docs/screenshots/1440.png)
[Mobile view](docs/screenshots/390.png)

## Architecture

![Krikbuzz Live system architecture](docs/diagrams/Architecture.png)

| High-Level Design | Low-Level Design (Delivery 124) |
|---|---|
| ![High-level design](docs/diagrams/HLD.png) | ![Low-level design](docs/diagrams/LLD.png) |

## Repository Structure

```text
apps/
  api/                 Fastify REST API, WebSocket replay hub, simulator, outbox publisher
  worker/              BullMQ worker (AI narration, chat moderation, summaries, Web Push)
  web/                 React 19 + Vite PWA match centre, scorecard, charts & fan tools
packages/
  cricket-engine/      Pure T20 scoring reducer, outcome draw, stats & over calculations
  shared/              Deterministic grounded Q&A engine & moderation screen
database/migrations/   PostgreSQL 17 schema, constraints & partial indexes
infra/                 Nginx & single-container Render deployment configs
scripts/               Integration checks, VAPID key generator & Windows monitor
tests/                 Unit, integration, load, restart, k6 & QA verification harnesses
e2e/                   Playwright browser & live wicket notification tests
docs/
  diagrams/            Architecture, HLD & LLD PNG diagrams (plus detailed sheets)
  screenshots/         Desktop (1440px) & mobile (390px) captures
  benchmarks/          Local latency samples, reconnect tests and k6 results
  qa/                  Browser, API and scoring evidence
  *.md, openapi.json   API spec, replay protocol, guardrails, scaling & runbooks
```

## Clean Windows checkout

Use Node 24 or newer with npm and Docker Desktop running Linux containers. For the existing local setup, see [Windows](docs/WINDOWS.md) and [integration settings](docs/LOCAL_INTEGRATIONS.md). From the repository root in PowerShell run

```powershell
npm.cmd ci
npm.cmd run setup
docker compose up -d --wait db redis
npm.cmd run dev
```

Open http://localhost:5173. Setup creates .env once with random local secrets. Dev migrates and seeds before starting the hub, BullMQ worker and Vite. Run npm.cmd run api in a second terminal with $env:PORT='4001' for another hub. The API binds to 127.0.0.1 by default. The native setup and full Docker stack have both been tested locally. If using native services, point DATABASE_URL and REDIS_URL at dedicated databases before starting dev.

For the installable PWA use npm.cmd run build and npm.cmd run preview with API and worker running. Add http://127.0.0.1:4173 to ORIGIN before launching the API. Reload after service worker installation. For a full container start see [deployment](DEPLOYMENT.md).

## Configuration
Copy [.env.example](.env.example) (or run `npm.cmd run setup`) to create `.env` locally. Never commit `.env` or `.local/`.

- POSTGRES_PASSWORD, DATABASE_URL, REDIS_URL, JWT_SECRET and ORIGIN are required. Use a comma-separated list of exact origins without trailing slashes. JWT_SECRET needs at least 32 characters. Set PORT and INTERVAL_MS as needed. The initial interval is persisted at seed time.
- Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters) before npm.cmd run db:seed. Public signup creates fans. The seed cannot promote an existing fan.
- Set AI_PROVIDER to groq or gemini and AI_KEY to your server key. Leave AI_COMMENTARY=off for on-demand commentary. In Admin, confirm **Run AI commentary for six deliveries** to use the configured provider for one short window. The setting leaves moderation, questions and innings summaries enabled. AI_MODEL overrides the model name. Without AI_KEY, public statistics remain available, commentary and summaries use labeled scorecard text, and chat stays closed.
- Setup generates VAPID_PUBLIC and VAPID_PRIVATE once. Add VAPID_CONTACT for background alerts. Without it, the bell enables notifications while the page is open.

## Try the demo

1. Open the [live match](https://krikbuzz-cpwq.onrender.com/) and note the score. Go offline for 30 seconds, reconnect and watch the missed deliveries arrive in order.
2. Ask [Who is the top scorer?](https://krikbuzz-cpwq.onrender.com/ask) and compare the answer with the cited over. Ask for ball speed to see how the app handles a statistic it doesn't record.
3. Choose **Sign in** and **Create an account** to make a fan account. Pick a run range before the first delivery of the next over. A wide or no-ball also locks the pick. Check the leaderboard after the over ends.

Guests can follow the match, read the scorecard and ask questions. Only fans who sign in can submit picks or messages. For local admin access, set the administrator credentials before seeding.

## What we tested

In the [two-hub load test](docs/benchmarks/README.md), 50 local clients received 2,350 of 2,350 expected events. Ten clients disconnected for 30 seconds. Each replayed 15 balls after switching hubs. The live p95 was 69 ms. The public Render demo runs one API process and has a separate [browser test](docs/qa/README.md).

The scorecard works offline after the first online visit. The demo supports open-tab wicket alerts. Closed-tab notifications and a real spoken question still need device testing.

## AI usage

The cricket engine computes the numbers. Gemini or Groq can choose a sentence from verified options, phrase an innings recap and moderate chat in English, Hindi or Hinglish. When moderation is unavailable, messages stay unpublished. The hosted demo uses local ball commentary by default. See [AI guardrails](docs/AI_GUARDRAILS.md) for the validation rules.

AI coding assistance helped with implementation, tests, review and documentation. The [test records](docs/qa/README.md) distinguish provider fixtures from observations on Render.

## Render deployment
For a single-container free deployment (Neon PostgreSQL + Redis Cloud + Render Free), use [Dockerfile.render](Dockerfile.render) with [infra/render.nginx.conf](infra/render.nginx.conf) and [infra/render-start.sh](infra/render-start.sh). Set `NODE_ENV=production`, `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `INTERVAL_MS=2000`, `AI_COMMENTARY=off`, and `LOCAL_INTEGRATIONS=0`. Use the exact HTTPS origin without a trailing slash. The API checks it for both HTTP and WebSocket traffic.

## Runbook
[Local credentials and alerts](docs/LOCAL_INTEGRATIONS.md) · [Windows fixture](docs/WINDOWS.md) · [API](docs/API.md) · [Architecture](ARCHITECTURE.md) · [Tests](TESTING.md) · [Coverage and limits](REQUIREMENTS.md) · [Demo](docs/DEMO_SCRIPT.md) · [Interview notes](docs/INTERVIEW_PREPARATION.md) · [Security](SECURITY.md)

## Local demo

For a live presentation, sign in as an administrator at the local preview at `http://127.0.0.1:4173/admin` and select **Keep screen awake for 30 minutes**. Leave the tab visible. This requests a temporary browser wake lock where available. Stop it from Admin or sign out. The app cannot prevent manual sleep or a closed laptop lid. Wicket alerts are configured for open tabs.

For a timed Windows demo, run the optional read-only monitor from the project root with the API already running.

```powershell
.\scripts\monitor-demo.ps1 -Minutes 15
```

The monitor checks each public delivery, reports once per minute and requests protection from idle sleep. Modern Standby can still interrupt it. It leaves display settings and the power plan unchanged. Keep the laptop open.
