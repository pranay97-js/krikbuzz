# Requirement and verification matrix

Local evidence is scoped to TESTING.md. The brief groups commentary and questions under M6 and lists engineering quality separately. This table uses M7 for that engineering category.

| Scope | Implementation | Evidence and status |
|---|---|---|
| 01–05 and 47 foundation | npm workspaces, strict TS, Dockerfiles, ARCHITECTURE.md and TASKS.md | Built locally. Windows native services used for runtime tests. |
| 06 API contracts | apps/api/server.ts, hub.ts and docs/openapi.json | Health, signup, login, matches, balls, WS, picks, board, ask, simulate and rejected chat exercised. Positive provider-backed chat outstanding. |
| 07 database | database/migrations/001.sql, store.ts and db.ts | Seed and repeated migration executed. Event details and innings aggregates are JSONB. |
| M1 / 08 authentication | Fastify JWT, Argon2id, cookie, seed and Auth | Signup, normalized duplicate, invalid login, fan 403, missing and expired token, admin scenario and restored session exercised. |
| M2 / 09–10 live feed | packages/cricket-engine, simulator.ts | Unit rules, automatic cycling, score persistence and increasing sequence exercised. Simplified synthetic model uses bowled wickets, one-run extras and no combined no-ball batting runs. |
| M3 / 11–12 replay | bus.ts, hub.ts, live.ts | 50 clients, two hubs, interrupted replay and restart passed. An isolated hub with Redis unreachable recovered 815–821 across restart. Full cluster outage testing pending. |
| M4 / 13 competition | server.ts, simulator.ts, Arena and Board | Eight concurrent submissions produced one accepted pick. Illegal first ball, settlement and rank endpoint exercised. Movement and streak rendering need multi-user visual review. |
| M5 / 14 chat | Redis Lua limiter, moderation worker, chat_messages and Chat | Rolling sixth 429, abuse 422 and unavailable-provider 503 verified. Successful moderation, multilingual model accuracy and accepted broadcast unverified. |
| M6-A / 15 commentary | apps/worker, BullMQ and outbox | Stored fallback per sequence observed. Model selects a verified sentence. No live model call verified. |
| M6-B / 16 questions | packages/shared/answers.ts and Ask | Numeric answer checked against persisted innings, unsupported requests and fabricated names refused. Scope is an allowlist of current-innings questions. |
| G1 / 17 horizontal scaling | two processes, Redis, nginx | Local fan-out and restart passed. nginx container and remote TLS pending. |
| G2 / 17 summaries | highlights and worker summary job | Three highlights from stored innings checked. External selection unverified. |
| Bonus 1 / 18 push | Alerts, push.js, push_subscriptions and web-push | Implemented with explicit consent. Requires VAPID keys and supported browser. Open-tab notifications confirmed with an actual simulated wicket in full Chromium. Signed Web Push request creation and invalid subscription rejection unit tested. Background delivery requires a contact and device verification. |
| Bonus 2 / 18 offline | vite-plugin-pwa, public icon, IndexedDB and live.ts | Chromium offline scorecard reload and recovery passed. Device installation pending. |
| Bonus 3 / 18 voice | Ask and browser recognition/synthesis | Typed fallback tested with speech recognition disabled. Real microphone and spoken answers unverified. |
| 19–24 identity and live page | main.tsx, Score.tsx, style.css and original SVGs | Desktop and mobile screenshots, live commentary and score observed. |
| 25–30 scorecard, charts and fan tools | Score.tsx and Fans.tsx | Secondary routes at 360 px, predictions and evidence tested. No invented shot directions. |
| 31–36 sessions, operations, recovery and motion | Auth, Admin, ticker, Motion and CSS | Guest prompt and session expiry exercised. Width checks at all nine targets. Complete motion, accessibility and admin UI audit pending. |
| M7 / 37–43 testing, scale and operations | tests, e2e, metrics, Docker, SECURITY.md and docs/SCALABILITY.md | Typecheck, Prettier, build, Vitest, browser, k6 and custom load checks. Metrics are process-local last samples or counters. No 100k or production claim. |
| 44–50 handoff | README, guides, reports, test commands and demo script | Local delivery only. Public deployment, provider and device validation remain open. |
