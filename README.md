# Krikbuzz Live

**Live Demo:** [https://krikbuzz-cpwq.onrender.com/](https://krikbuzz-cpwq.onrender.com/) · **Repo:** [github.com/pranay97-js/krikbuzz](https://github.com/pranay97-js/krikbuzz)

> *Note: Hosted on Render's free tier (Neon PostgreSQL + Redis Cloud + single container). After 15 minutes of inactivity, the first load may take ~50 seconds to wake up; live updates resume automatically.*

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
  benchmarks/          k6, load, restart & Redis-outage JSON/TXT reports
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

## Test Logins & Access
- **Guest (no login required):** Watch `/`, `/scorecard`, `/leaderboard`, and ask questions on `/ask`.
- **Fan account:** Click **Sign in → Create an account** to register any test fan email and password (8+ characters). Public signup always assigns the `fan` role.
- **Administrator account:** No hardcoded password is committed to the repository. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12+ characters) in your `.env` (or host secret store) before running `npm.cmd run db:seed` / container startup, then sign in on `/admin`.

## Feature Status

| Area | Status | Notes |
|---|---|---|
| Live T20 scoring & match cycling | **PASS** | Continuous 2 s feed, combined `Nb+1..6`, free hits, tie/win results, match-wide `seq`. |
| Real-time WebSockets & cross-hub replay | **PASS** | 2 hubs, Redis Pub/Sub, 256-row replay, 0 gaps across 50-client load, `k6`, and fault drill. |
| Scorecard, charts & responsive UI | **PASS** | Both innings, Momentum & worm charts, 320–1920 px, 0 axe WCAG violations. |
| Predictions & leaderboard | **PASS** | 10/3/0 scoring, first-delivery (`Wd`/`Nb`) lock, transactional races, live ranks. |
| Authentication & RBAC | **PASS** | Argon2id, 1 h JWT, HttpOnly `SameSite=Strict` cookie, server-side admin checks. |
| Grounded Q&A (`/ask`) | **PASS** | 37/37 deterministic engine answers + SQL evidence cursor + safe refusals. |
| Offline PWA & wicket alerts | **PARTIAL** | Offline scorecard reload & open-tab alerts verified; closed-tab Web Push requires `VAPID_CONTACT`. |
| Moderated chat & AI commentary | **PARTIAL** | Fail-closed moderation, UUID retry dedup, 16-job queue cap & 6-ball window verified via test double; live `AI_COMMENTARY` defaults to `off`. |
| Voice input (`/ask`) | **PARTIAL** | Typed fallback & mocked recognition/denial verified; live microphone transcription left untested. |
| Live Render deployment (`Dockerfile.render`) | **PASS** | Live at [krikbuzz-cpwq.onrender.com](https://krikbuzz-cpwq.onrender.com/) — `/api/health`, `Origin` check, `wss://` live updates, `/scorecard`, and `/ask` verified (0 console/network errors). |

## AI Usage Log
- **Runtime AI (inside the app):** Optional `gemini` (`gemini-3.1-flash-lite`) or `groq` (`openai/gpt-oss-20b`) integration used strictly for (1) fail-closed English, Hindi, and Hinglish chat moderation (`{"safe": boolean}`), (2) editorial sentence selection from precomputed verified cricket facts (`{"line": "..."}`), and (3) innings summary phrasing. All numerical match facts are computed deterministically in `packages/cricket-engine` and `packages/shared/answers.ts`.
- **Development tooling:** AI coding assistance was used to accelerate test authoring, code review, and documentation formatting. All scoring logic, API contracts, real-time recovery, and deployment checks were executed and verified locally against PostgreSQL, Redis, Chromium, k6, and Docker.

## Free Cloud Deployment
For a single-container free deployment (Neon PostgreSQL + Redis Cloud + Render Free), use [Dockerfile.render](Dockerfile.render) with [infra/render.nginx.conf](infra/render.nginx.conf) and [infra/render-start.sh](infra/render-start.sh). Set `NODE_ENV=production`, `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `INTERVAL_MS=2000`, `AI_COMMENTARY=off`, and `LOCAL_INTEGRATIONS=0`. Render free tier sleeps after 15 minutes of inactivity (~50 s wake-up).

## Runbook
[Local credentials and alerts](docs/LOCAL_INTEGRATIONS.md) · [Windows fixture](docs/WINDOWS.md) · [API](docs/API.md) · [Architecture](ARCHITECTURE.md) · [Tests](TESTING.md) · [Coverage and limits](REQUIREMENTS.md) · [Demo](docs/DEMO_SCRIPT.md) · [Interview notes](docs/INTERVIEW_PREPARATION.md) · [Security](SECURITY.md)

Open the live match before sign-in. Check /scorecard, /predict, /leaderboard, /chat and /ask. Admins have /admin. Live preview runs on [Render](https://krikbuzz-cpwq.onrender.com/) with open-tab wicket alerts. Closed-tab push, spoken recognition and high-scale remote load tests are outside the current setup.

## Local demo

The complete isolated Compose stack built and passed HTTP, WebSocket, security-header, and restart checks on temporary ports (`db`, `api`, `api2` healthy, `migrate` exited 0, contiguous sequence across stop/start). The native preview remains the active local entry point.

For a live presentation, sign in as an administrator at the [local preview](http://127.0.0.1:4173/admin) and select **Keep screen awake for 30 minutes**. Leave the tab visible. This requests a temporary browser wake lock where available. Stop it from Admin or sign out. The app cannot prevent manual sleep or a closed laptop lid. Wicket alerts are configured for open tabs.

For a timed Windows demo, run the optional read-only monitor from the project root with the API already running.

```powershell
.\scripts\monitor-demo.ps1 -Minutes 15
```

The monitor checks each public delivery, reports once per minute and requests protection from idle sleep. Modern Standby can still interrupt it. It leaves display settings and the power plan unchanged. Keep the laptop open.
