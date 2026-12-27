# Requirement coverage

[Architecture guide](docs/PROJECT_GUIDE.md) | [System diagram](docs/diagrams/Architecture.png) | [High-level design](docs/diagrams/HLD.png) | [Low-level design](docs/diagrams/LLD.png)

The [QA report](docs/qa/README.md) links each measurement to its evidence. See [TESTING.md](TESTING.md) for reproduction steps.

| Scope | Implementation | Evidence and status |
|---|---|---|
| 01–05 and 47 foundation | npm workspaces, strict TS, Dockerfiles, ARCHITECTURE.md and TASKS.md | Built locally. Windows native services used for runtime tests. |
| 06 API contracts | apps/api/server.ts, hub.ts and docs/openapi.json | Health, signup, login, matches, balls, WS, picks, board, ask, simulate and rejected chat exercised. Provider-backed chat previously verified. UUID retry and conflict tests added. |
| 07 database | database/migrations/001.sql, store.ts and db.ts | Seed and repeated migration executed. Event details and innings aggregates are JSONB. |
| M1 / 08 authentication | Fastify JWT, Argon2id, cookie, seed and Auth | Signup, normalized duplicate, invalid login, fan 403, missing and expired token, admin scenario and restored session exercised. |
| M2 / 09–10 live feed | packages/cricket-engine, simulator.ts | Unit rules, automatic cycling, score persistence and increasing sequence exercised. Simplified synthetic model uses bowled wickets, byes, leg byes and combined no-ball batting runs. |
| M3 / 11–12 replay | bus.ts, hub.ts, live.ts | 50 clients, two hubs, interrupted replay and restart passed. An isolated hub with Redis unreachable recovered 815–821 across restart. Two observers recovered through sequence 1009 after service interruptions. |
| M4 / 13 competition | server.ts, simulator.ts, Arena and Board | Eight concurrent submissions produced one accepted pick. Illegal first ball, settlement and rank endpoint exercised. Multi-user settlement and rank updates exercised in Chromium. |
| M5 / 14 chat | Redis Lua limiter, moderation worker, chat_messages and Chat | Rolling sixth 429, abuse 422 and unavailable-provider 503 verified. Gemini accepted safe chat, rejected a threat in the provider check and approved a message that persisted and reached a WebSocket. Multilingual accuracy still needs evaluation. |
| M6-A / 15 commentary | apps/worker, BullMQ and outbox | Stored fallback per sequence observed. Model selects a verified sentence. The [six-ball fixture](docs/qa/evidence/window.json) checked the delivery window and event count. |
| M6-B / 16 questions | packages/shared/answers.ts and Ask | Numeric answer checked against persisted innings, unsupported requests and fabricated names refused. Scope is an allowlist of current-innings questions. |
| G1 / 17 horizontal scaling | two processes, Redis, nginx | Local fan-out and restart passed. Nginx container passed. The public browser connected over HTTPS and WSS. |
| G2 / 17 summaries | highlights and worker summary job | Three highlights from stored innings checked. Gemini selection confirmed in the previous hosted verification. |
| Bonus 1 / 18 push | Alerts, push.js, push_subscriptions and web-push | Implemented with explicit consent. Requires VAPID keys and supported browser. Open-tab notifications confirmed with an actual simulated wicket in full Chromium. Signed Web Push request creation and invalid subscription rejection unit tested. Background delivery requires a contact and device verification. |
| Bonus 2 / 18 offline | vite-plugin-pwa, public icon, IndexedDB and live.ts | Chromium offline scorecard reload and recovery passed. Chrome installed and launched the scorecard offline in standalone mode and recovered four balls. |
| Bonus 3 / 18 voice | Ask and browser recognition/synthesis | Typed fallback tested with speech recognition disabled. Microphone signal verified. Live spoken transcription remains untested. |
| 19-36 / interface | React, Motion, charts, keyboard controls and session handling | [29 browser states](docs/qa/evidence/browser.json) and [reduced motion](docs/qa/evidence/motion.json) checked. |
| M7 / 37-43 engineering | Vitest, Playwright, k6, Docker, Redis, PostgreSQL | 45 unit tests, 134 contract checks, four browser tests and a [50-client run](docs/benchmarks/README.md). |
| 44-50 / delivery | [Deployment](DEPLOYMENT.md), [API](docs/API.md), [demo](docs/DEMO_SCRIPT.md) | [Public app](https://krikbuzz-cpwq.onrender.com/) and local Compose checks are documented separately. |

## Limits

The local audit tested 50 clients across two API processes. The Render demo runs one API process. The [scaling plan](docs/SCALABILITY.md) describes work beyond the tested load. Longer laptop runs encountered standby. Real speech recognition and closed-tab push still need device tests.
