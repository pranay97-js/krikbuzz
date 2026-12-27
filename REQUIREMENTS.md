# Requirement and verification matrix

The [complete guide](docs/Krikbuzz_Live_Complete_Guide.pdf) has 25 pages, 25 bookmarks and six verified reading-path links. Pages 18–25 rendered identically to all eight pages of the [architecture diagrams](docs/Architecture_Explained.pdf) at the comparison resolution. The separate [HLD](docs/High_Level_Design.pdf) and [LLD](docs/Low_Level_Design.pdf) documents contain three and five pages respectively. All eight PNG exports measure 2,400 × 1,650 pixels.

The expanded guide’s worked over was checked directly against the TypeScript engine and shared answer function. Sequences 121–127 took 24/1 to 33/1 in seven deliveries, six legal, at 8.25 runs per over. A 6–10 pick earned 10 points. At sequence 124 the answer was “1 extra.” This was an in-memory example with no database writes.

The [project guide](docs/PROJECT_GUIDE.md) maps the architecture, repository and runtime checks. During guide preparation, `npm.cmd test` passed 40 tests in four files. `npm.cmd run build` passed type checking, transformed 3,389 modules and generated 31 PWA precache entries. Integration, browser and load results below come from earlier runs.

See the [latest measured results](docs/qa/CONTEST.md) and [reproduction guide](TESTING.md). The brief groups commentary and questions under M6 and lists engineering quality separately. This table uses M7 for that engineering category.

| Scope | Implementation | Evidence and status |
|---|---|---|
| 01–05 and 47 foundation | npm workspaces, strict TS, Dockerfiles, ARCHITECTURE.md and TASKS.md | Built locally. Windows native services used for runtime tests. |
| 06 API contracts | apps/api/server.ts, hub.ts and docs/openapi.json | Health, signup, login, matches, balls, WS, picks, board, ask, simulate and rejected chat exercised. Provider-backed chat previously verified. UUID retry and conflict tests added. |
| 07 database | database/migrations/001.sql, store.ts and db.ts | Seed and repeated migration executed. Event details and innings aggregates are JSONB. |
| M1 / 08 authentication | Fastify JWT, Argon2id, cookie, seed and Auth | Signup, normalized duplicate, invalid login, fan 403, missing and expired token, admin scenario and restored session exercised. |
| M2 / 09–10 live feed | packages/cricket-engine, simulator.ts | Unit rules, automatic cycling, score persistence and increasing sequence exercised. Simplified synthetic model uses bowled wickets, byes, leg byes and combined no-ball batting runs. |
| M3 / 11–12 replay | bus.ts, hub.ts, live.ts | 50 clients, two hubs, interrupted replay and restart passed. An isolated hub with Redis unreachable recovered 815–821 across restart. Full cluster outage testing pending. |
| M4 / 13 competition | server.ts, simulator.ts, Arena and Board | Eight concurrent submissions produced one accepted pick. Illegal first ball, settlement and rank endpoint exercised. Multi-user settlement and rank updates exercised in Chromium. |
| M5 / 14 chat | Redis Lua limiter, moderation worker, chat_messages and Chat | Rolling sixth 429, abuse 422 and unavailable-provider 503 verified. Gemini accepted safe chat, rejected a threat in the provider check and approved a message that persisted and reached a WebSocket. Multilingual accuracy still needs evaluation. |
| M6-A / 15 commentary | apps/worker, BullMQ and outbox | Stored fallback per sequence observed. Model selects a verified sentence. Gemini regeneration stored a verified line for sequence 1450. |
| M6-B / 16 questions | packages/shared/answers.ts and Ask | Numeric answer checked against persisted innings, unsupported requests and fabricated names refused. Scope is an allowlist of current-innings questions. |
| G1 / 17 horizontal scaling | two processes, Redis, nginx | Local fan-out and restart passed. Nginx container passed. Remote TLS out of scope. |
| G2 / 17 summaries | highlights and worker summary job | Three highlights from stored innings checked. Gemini selection confirmed in the previous hosted verification. |
| Bonus 1 / 18 push | Alerts, push.js, push_subscriptions and web-push | Implemented with explicit consent. Requires VAPID keys and supported browser. Open-tab notifications confirmed with an actual simulated wicket in full Chromium. Signed Web Push request creation and invalid subscription rejection unit tested. Background delivery requires a contact and device verification. |
| Bonus 2 / 18 offline | vite-plugin-pwa, public icon, IndexedDB and live.ts | Chromium offline scorecard reload and recovery passed. Chrome installed and launched the scorecard offline in standalone mode and recovered four balls. |
| Bonus 3 / 18 voice | Ask and browser recognition/synthesis | Typed fallback tested with speech recognition disabled. Microphone signal verified. Live spoken transcription remains untested. |
| 19–24 identity and live page | main.tsx, Score.tsx, style.css and original SVGs | Desktop and mobile screenshots, live commentary and score observed. |
| 25–30 scorecard, charts and fan tools | Score.tsx and Fans.tsx | Secondary routes at 360 px, predictions and evidence tested. No invented shot directions. |
| 31–36 sessions, operations, recovery and motion | Auth, Admin, ticker, Motion and CSS | Guest prompt and session expiry exercised. Width checks at all nine targets. Complete motion, accessibility and admin UI audit pending. |
| M7 / 37–43 testing, scale and operations | tests, e2e, metrics, Docker, SECURITY.md and docs/SCALABILITY.md | Typecheck, Prettier, build, Vitest, browser, k6 and custom load checks. Metrics are process-local last samples or counters. No 100k or production claim. |
| 44–50 handoff | README, guides, reports, test commands and demo script | Local delivery only. The local Gemini demo and Chrome installation are covered in the latest report. |

## Local verification · 27 December 2026

The [contest report](docs/qa/CONTEST.md) records 40 unit passes, 134 contract passes, two integration configurations with 11 passes each and four passing browser tests. The final 50-client run received 2,350/2,350 events. Each of ten reconnecting clients replayed 15 missed deliveries. A six-ball Gemini window delivered five hosted lines immediately and one verified fallback, subsequently regenerated through Gemini. The installed PWA recovered four deliveries. The longest uninterrupted sample covered 332 balls, with a maximum gap of 2,056 ms before Windows standby. Both longer runs were interrupted. Open-tab alerts and a microphone signal test remain the selected scope.

## Historical regression records

The dated records below reflect earlier builds. The [contest report](docs/qa/CONTEST.md) supersedes them.

### Independent local regression

The [earlier audit](docs/qa/MASTER_QA_REPORT.md) and [requirement matrix](docs/qa/REQUIREMENT_MATRIX.md) supplement the original results above. The final run checked 1,500/1,500 live receipts on 50 clients, 49 ms maximum, zero missing, duplicate, reordered or incorrect events. All nine cross-hub replay cases recovered. The API suite passed 132 checks, and direct Q&A scored 37/37. Four of six Gemini probes completed successfully. Two timed out. One simulator stall occurred during a 15-minute observation. The repeat exceeded five minutes with all intervals below 2.066 seconds. Local notifications and offline reload passed. Background delivery, installed-device behavior, real speech and containers remain unverified. See the [defect ledger](docs/qa/BUG_REPORT.md) and [judge walkthrough](docs/qa/HACKATHON_EVALUATION.md).

### Verification · 26 December 2026

The [updated local preview](http://127.0.0.1:4173) and the isolated Docker entry point passed the same Chromium checks and served matching production JavaScript. Two native hubs, 34 unit tests, 134 contracts, 37 direct AI answers and 1,500/1,500 live receipts passed. English and Hinglish moderation now returned valid decisions. A direct hosted summary probe timed out once, followed by a verified Gemini summary through the real worker. An observed host interruption affected all three clusters at once. Recovery without duplicate scoring was verified. Open-tab alerts only are intended. See [current evidence](docs/qa/CURRENT_VERIFICATION.md) for measured limits and the deployment status, which supersede earlier observations.

The Windows kernel power log linked in the [current report](docs/qa/CURRENT_VERIFICATION.md) confirms that the original and repeated multi-second gaps coincided with Modern Standby. The new optional Admin wake lock mitigates idle sleep in supported visible tabs. It is time limited and does not change the Windows power plan.

## Provider timeout follow-up · 27 December 2026

[Previous verification](docs/qa/CURRENT_VERIFICATION.md) recorded 40 passing unit tests, six passing live Gemini probes, a verified score and a stored Gemini summary with three highlights. Narration now retries one timeout within a bounded budget before using validated fallback text. A real microphone signal was confirmed in Chrome. Spoken recognition was intentionally left untested.

## Final independent audit · 27 December 2026

The [final audit folder](docs/qa/final-audit/01_EXECUTIVE_SUMMARY.md) records independent verification against a fresh isolated copy of the working tree (`PG 5570`, `Redis 6570`, `API 4700/4701`, `UI 4770`, Docker `krikfinal27` on `5683`). Measured results:

- **Checks & suites:** `typecheck` exit 0, `lint` exit 0, **45/45** unit tests (5 new regression tests in `tests/unit/audit-regression.test.ts`), production Vite PWA build (`index-Cwx78EAR.js`, 31 precache entries), **11/11** integration (no AI key) + **11/11** (AI fixture) + **11/11** post-fix, **134/134** contract checks, **4/4** Playwright E2E, `test:restart` (45–51 contiguous), `cadence` (8 ms recovery, +1 lateTick), `races` (6/6 lock races + slow reader 1..98), `integrity` (581 balls, 9 cycles, 4 recaps, rollback ok), `remaining` (lost-ack UUID retry 1 row/1 broadcast, 16/16 queue cap, 35 ms chat+ask during pause), `window` (`710–715` exact 6-ball window).
- **Load, recovery & faults:** `stream.mjs` 1–50 clients (**1,500/1,500** at 50 clients, p50/p95/p99/max **41/69/76/76 ms**), 9/9 cross-hub recoveries (**3–11 ms**), `test:load` (**2,350/2,350**, max **79 ms**, 10× 30 s replays in **27–30 ms**), **k6** (**1,600/1,600** checks), multi-component fault drill (Redis/worker/API2/PG restarts + 2× duplicate publish; **981→1009**, **0 gaps**, **0 pending outbox**, **0 backlog**).
- **Browser, PWA & security:** 29/29 states (320–1920 px incl. 414 px) with **0 overflow, 0 broken images, 0 targets < 44 px**, **10/10** clean axe scans, **8/8** multi-context journeys, motion/reduced-motion/replay suppression, PWA manifest/installability clean with push tag deduplication, **0 critical/high** advisories (4 moderate build-time advisories in `vite-plugin-pwa`).
- **Docker (`krikfinal27`):** `db`, `api`, `api2` healthy, `migrate` exited 0, SPA 200 with `CSP`/`nosniff`/`Referrer-Policy`/`Permissions-Policy`, WS upgrade ok, stop/start continuity **5→8→17** (`contiguous: true`).
- **Fixes applied:** Admin interval Cancel guard, `Nb+N` pre-commentary fallback labels, `Hero` partial-innings guard, HTTPS `Secure` cookie + matching logout attributes, `match_id='demo'` SQL scoping, positive-int prediction `cycle`, IndexedDB save on commentary WS event, Nginx security/proxy headers, and `API.md`/`AI_GUARDRAILS.md` alignment.
- **Remaining limits:** Live Gemini probes, uninterrupted 15-minute wall-clock soak, closed-tab background Web Push, headed standalone cold launch, and spoken voice transcription were not executed in this session.
- **Live Render deployment (`https://krikbuzz-cpwq.onrender.com/`):** Deployed via `Dockerfile.render` with Neon PostgreSQL and Redis Cloud. Verified `/api/health` (`ok`), `Origin` session check (`200`), `wss://` live balls (`seq=514`, `515`), browser auto-updates (`41/3 (5.2)` → `75/4 (9.4)`), `/scorecard`, `/ask` (`200`, `"Kunal Rao leads with 22 runs from 14 balls."` · `Innings 1 · 9.3 overs · #548`), all 4 security headers, `0` console errors, and `0` failed requests across 35 requests.
