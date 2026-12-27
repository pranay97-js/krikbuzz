# Implementation log

| Phase | Changed areas and commands | Evidence and follow-up |
|---|---|---|
| 01 Foundation | Root workspaces, npm install, git init, setup.js | Lockfile generated. Local Docker build verified. |
| 02 Scoring and storage | packages/cricket-engine, database, apps/api/db.ts, npm run db:migrate | Native PostgreSQL seeded. Scoring covered in unit suite. |
| 03 API | apps/api/server.ts and store.ts, npm run api | Auth, health, admin and public routes exercised locally. |
| 04 Replay | hub.ts, bus.ts, simulator.ts, tests/load.ts, npm run test:load and test:restart | Two-hub timing and interrupted replay reports saved. Staging run pending. |
| 05 Competition and chat | API, simulator, tests/integration, npm run test:integration | Concurrent picks, settlement, rolling limits and safe rejection passed. Provider-backed chat and retry deduplication verified. |
| 06 AI | apps/worker and packages/shared, npm run worker and npm test | Fallback text, refusal and grounded facts tested. Gemini demo verified with one regeneration. |
| 07 UI | apps/web/src, npm run build | Responsive match centre and fan tools built. |
| 08 Bonus | public/push.js, live.ts, Fans.tsx and Vite config | Installed offline launch and recovery verified. Open-tab wicket notification verified in full Chromium. Device speech and closed-tab push delivery pending. |
| 09 QA | e2e, tests, docs reports, npm run test:e2e, k6 run tests/k6.js | See TESTING.md for numbers and remaining coverage. |
| 10 Delivery | Dockerfile, Compose overlay, nginx and docs, docker compose config -q | Config validated. Container stack passed. Public HTTPS outside local scope. |
