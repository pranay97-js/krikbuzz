# Krikbuzz Live
Every Ball. Every Second. Together.

Watch Mumbai Meteors play Delhi Falcons in a continuous simulated T20. Each ball is written to PostgreSQL before publication. Sign in for next-over picks and moderated chat. Anyone can follow the score, inspect both innings and ask questions.

![Desktop match centre](docs/1440.png)
[Mobile view](docs/390.png)

## Clean Windows checkout

Use Node 24 or newer with npm and Docker Desktop running Linux containers. For the existing local setup, see [Windows](docs/WINDOWS.md) and [integration settings](docs/LOCAL_INTEGRATIONS.md). From the repository root in PowerShell run

```powershell
npm.cmd ci
npm.cmd run setup
docker compose up -d --wait db redis
npm.cmd run dev
```

Open http://localhost:5173. Setup creates .env once with random local secrets. Dev migrates and seeds before starting the hub, BullMQ worker and Vite. Run npm.cmd run api in a second terminal with $env:PORT='4001' for another hub. The API binds to 127.0.0.1 by default. This checkout was tested with native Windows PostgreSQL and Redis after Docker pulls stalled. If using native services, point DATABASE_URL and REDIS_URL at dedicated databases before starting dev.

For the installable PWA use npm.cmd run build and npm.cmd run preview with API and worker running. Add http://127.0.0.1:4173 to ORIGIN before launching the API. Reload after service worker installation. For a full container start see [deployment](DEPLOYMENT.md).

## Configuration
- POSTGRES_PASSWORD, DATABASE_URL, REDIS_URL, JWT_SECRET and ORIGIN are required. Use a comma-separated list of exact origins without trailing slashes. JWT_SECRET needs at least 32 characters. Set PORT and INTERVAL_MS as needed. The initial interval is persisted at seed time.
- Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters) before npm.cmd run db:seed. Public signup creates fans. The seed cannot promote an existing fan.
- Set AI_PROVIDER to groq or gemini and AI_KEY to your server key. Set AI_COMMENTARY=off before adding a key to avoid a hosted request every delivery. AI_MODEL overrides the default. Without it, public statistics remain available, commentary and summaries use labeled scorecard text, and chat stays closed.
- Setup generates VAPID_PUBLIC and VAPID_PRIVATE once. Add VAPID_CONTACT for background alerts. Without it, the bell enables notifications while the page is open.

## Runbook
[Local credentials and alerts](docs/LOCAL_INTEGRATIONS.md) · [Windows fixture](docs/WINDOWS.md) · [API](docs/API.md) · [Architecture](ARCHITECTURE.md) · [Tests](TESTING.md) · [Coverage and limits](REQUIREMENTS.md) · [Demo](docs/DEMO_SCRIPT.md) · [Interview notes](docs/INTERVIEW_PREPARATION.md) · [Security](SECURITY.md)

Open the live match before sign-in. Check /scorecard, /predict, /leaderboard, /chat and /ask. Admins have /admin. No production service has been provisioned. Provider availability, real device permissions, remote latency and the full container build still require validation.
