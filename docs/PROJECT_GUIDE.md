# Krikbuzz Live

A project and architecture guide for fans, developers and operators

Krikbuzz Live runs a continuous simulated T20 match between the Mumbai Meteors and Delhi Falcons at Marine Oval, Mumbai. Open the home page to watch the next delivery, inspect both innings or ask a question about the score. The teams are fictional and the simulator supplies the deliveries.

![Desktop match centre from the repository](screenshots/1440.png)

### A first visit

Start at `/`, then open `/scorecard`. An over contains six legal deliveries. A wide adds a run without using a legal delivery, so the feed can show more than six events in an over. Try “How many extras?” in `/ask` and compare the evidence with the same innings.

Sign in to submit a pick at `/predict` or post in `/chat` when moderation is available. Anyone can view `/leaderboard`. A seeded administrator can manage the simulation at `/admin`.

### Choose a reading path

| Your goal | Read these sections |
|---|---|
| Understand a match | 2–3. The system map and a worked over |
| Develop a feature | 4–8. Technology, scoring, data, replay and the browser |
| Explore the API | 9–12. Fan actions, access, background jobs and Q&A |
| Contribute or deploy | 13–17. GitHub, local setup, verification and scaling |
| Trace the architecture | 18–20. Deployment, data ownership and publication |
| Follow the code | 21–25. Scoring, picks, replay, queues and chat |

## 2. The system at a glance

Think of the scorecard as a shared record. PostgreSQL holds the official score, Redis tells every connected server that something changed, and each browser keeps a copy for display. A separate worker adds commentary without delaying play.

![Krikbuzz Live architecture showing live traffic, database access and background jobs](diagrams/Architecture.png)

Green arrows show live traffic, blue arrows show database access and dashed amber arrows show background jobs. The sample score comes from delivery 124 in section 3.

<details>
<summary>View the service connections in Mermaid</summary>

```mermaid
flowchart TD
 B[Browser: React and local cache] <-->|HTTP and WebSocket| G[Gateway: Vite or nginx]
 G <--> H[Fastify API and WebSocket hubs]
 H <--> P[(PostgreSQL: score and outbox)]
 H <--> R[(Redis: broadcasts and queues)]
 P <--> W[BullMQ worker]
 R <--> W
 W --> M[Optional AI and push providers]
```

</details>

### Three paths through the diagram

| If you want to… | Follow this path |
|---|---|
| Open a scorecard | The browser requests a snapshot over HTTP. The API reads the current game from PostgreSQL. React can display the result even before the first live update. |
| Watch the next ball | The simulator commits a score and an outbox row together. The publisher reads that row and broadcasts it over Redis. Each hub sends the ball to its own viewers. |
| Read a new line of commentary | The worker picks up a queued delivery, saves a verified sentence and creates a new outbox row. The browser matches that sentence to the earlier ball by sequence number. |

### Why two communication channels?

HTTP lets a fan ask for history or submit a pick and receive a direct reply. A WebSocket stays open so the server can send the next ball immediately. Many fans can share one match while each browser maintains its own position in the stream.

## 3. One over, from pick to points

Imagine Mumbai at 24 runs for one wicket after three overs. A fan has picked 6–10 runs for over four. The following scripted example uses the engine’s outcome tokens. Sequence 120 is the last stored ball before this over.

### Watch the delivery count and the legal ball count

| Sequence and token | Result | Score | Overs |
|---|---|---|---|
| 121    Wd | Wide, one extra. Picks lock. | 25/1 | 3.0 |
| 122    1 | Single, batters swap ends. | 26/1 | 3.1 |
| 123    0 | Dot ball, no run. | 26/1 | 3.2 |
| 124    4 | Boundary, four to the batter. | 30/1 | 3.3 |
| 125    1 | Single, strike changes again. | 31/1 | 3.4 |
| 126    0 | Another dot ball. | 31/1 | 3.5 |
| 127    2 | Six legal balls complete the over. | 33/1 | 4.0 |

The over adds nine runs from seven deliveries. The fan earns 10 points. The over display counts completed overs and legal balls, so 3.5 means three overs and five balls. The run rate is 33 × 6 ÷ 24 = 8.25 runs per over.

### Inside delivery 124

```json
{
  "type": "ball", "matchId": "demo", "seq": 124, "cycle": 2,
  "innings": 1, "over": 4, "delivery": 4, "token": "4",
  "runs": 4, "batterRuns": 4, "extras": 0, "isLegal": true,
  "score": { "runs": 30, "wickets": 1, "overs": "3.3" }
}
```

This excerpt shows selected fields. The fourth event in the over is only its third legal ball. The engine calculates the post-ball score once. PostgreSQL stores that result and the browser displays it. Receiving 124 twice cannot add four more runs because the client ignores an already applied sequence.

### Try a different outcome

A scripted Nb+4 adds five runs, including one extra, and sets a free hit without advancing the legal count. A subsequent W on the free hit becomes a dot in this model. The normal draw uses the sequence as its seed. Combined no-ball outcomes are available through scenarios.

## 4. Technology stack and implementation

The browser talks to a Fastify API over HTTP and receives live events over a WebSocket. Each API instance can run the simulator. PostgreSQL decides which instance writes a delivery and preserves enough history for any instance to restore a disconnected viewer.

### How a score reaches a viewer

```mermaid
flowchart LR
 A[Simulator] --> B[PostgreSQL] --> C[Publisher] --> D[Redis Pub/Sub]
 D[Redis Pub/Sub] --> E[API hubs] --> F[WebSocket] --> G[React view]
```

A hub is the part of an API process that manages open sockets. Redis distributes events to all hubs. A separate worker handles slower tasks. If a commentary request stalls, the next score can still appear.

### Technology choices and implementation

| Layer | How the project uses it |
|---|---|
| Runtime | Node.js 24 or newer runs TypeScript through tsx. npm workspaces share one lockfile. TypeScript checks the project before Vite 7 builds the web app. |
| Web interface | React 19 and React Router 7 render the match and fan pages. React Hook Form handles forms. Tailwind CSS 4 and custom CSS style the layout. Lucide supplies icons and Motion animates updates. |
| Browser state | Zustand stores the live view. TanStack Query 5 manages fetched lists such as chat and picks. Score.tsx loads Momentum.tsx on demand for Recharts visualizations. |
| API | Fastify 5 handles HTTP, Zod validates input and ws manages sockets. Both the Vite proxy and the container gateway expose /api and /ws on the web origin. |
| Storage | PostgreSQL 17 stores match history. Drizzle reads the public projection. Postgres.js runs parameterized transactions. Count both connection pools when sizing replicas. |
| Messaging | ioredis connects to Redis 7. Pub/Sub broadcasts events, Lua enforces chat limits and BullMQ 6 schedules work for the worker process. |

### Where the boundaries are defined

See `package.json` for declared dependencies and `package-lock.json` for pinned versions. Follow `apps/web/src/live.ts` into `apps/api/server.ts` for HTTP or `apps/api/hub.ts` for the live stream. Queue setup lives in `apps/api/bus.ts`.

## 5. Scoring and database design

The demo match has one permanent identifier, `demo`. A cycle is one game under that identifier. Each cycle has up to two innings. The delivery sequence, or `seq`, increases across the entire match, even when a new cycle starts or an administrator resets the game.

### One scoring transaction

```mermaid
flowchart LR
 A[Lock due match] --> B[Apply outcome] --> C[Save and settle] --> D[Commit]
```

Each API timer checks the stored deadline. PostgreSQL’s FOR UPDATE SKIP LOCKED lets one timer claim the due match while others skip a busy row. The simulator takes the next sequence number and calls `deliver` in `packages/cricket-engine/index.ts` with the previous state and a drawn or scripted outcome.

The engine calculates runs, extras, strike, wickets and legal balls. An innings ends at 120 legal balls, ten wickets or a successful chase. The second team needs one more run than the first side scored. This simplified model uses bowled dismissals.

In one transaction, `apps/api/simulator.ts` updates the score and deadline, saves the delivery and innings, settles eligible picks and records events for publication. A rollback discards those changes together.

### Relations in database/migrations/001.sql

| Records | Identity and purpose |
|---|---|
| matches, match_cycles | matches holds latest_seq, the deadline and simulation_state. The pair (match_id, cycle) identifies a game and its result. |
| innings, balls | An innings adds its number to the cycle key. Each ball references that innings but uses (match_id, seq) as its primary key. JSONB preserves participants, outcome and post-ball score. |
| players, users | Players describe the fictional squads. Users hold fan or admin accounts. Recorded player names let old deliveries render independently of roster edits. |
| predictions | Each user can have one pick per match, cycle, innings and over. Status, actual runs and points support settlement and ranking. |
| chat_messages, push_subscriptions | A message UUID identifies a post by a user in a match. A push endpoint identifies a subscription linked to a user. |
| commentaries, innings_summaries | Commentary references a ball. A summary and its highlights reference one innings. Both record the provider. |
| event_outbox | Each row holds a payload for later delivery. published_at tracks broadcast and queued_at tracks the separate dispatch of ball jobs. |

## 6. How the tables fit together

Read each arrow from parent to dependent record. A match owns many cycles, a cycle contains innings, and an innings contains deliveries. The same user can participate in many cycles without creating another account.

### Match history and fan activity

```mermaid
erDiagram
 matches ||--o{ match_cycles : contains
 match_cycles ||--o{ innings : contains
 innings ||--o{ balls : records
 balls ||--o| commentaries : describes
 innings ||--o| innings_summaries : summarizes
 matches ||--o{ event_outbox : publishes
 matches ||--o{ chat_messages : receives
 match_cycles ||--o{ predictions : scopes
 users ||--o{ predictions : submits
 users ||--o{ chat_messages : writes
 users ||--o{ push_subscriptions : registers
```

### Find the records behind the example

| Question | Lookup for the fourth over |
|---|---|
| Which ball made it 30/1? | Look up balls by match_id = demo and seq = 124. Its data field gives the full delivery, including cycle 2 and innings 1. |
| Where does its text belong? | Join commentaries on match_id and ball_seq = 124. A missing row means narration has not arrived. The score remains valid. |
| Who won points? | Filter predictions by demo, cycle 2, innings 1 and over_number 4. Only settled rows contribute to the cycle leaderboard. |
| Did the score reach Redis? | Inspect published_at for the ball in event_outbox. A timestamp records publication, not receipt by every browser. queued_at tracks background dispatch separately. |

### Two design trade-offs

The players table holds the roster separately. Ball JSON stores player names together with the score, so replay avoids extra joins. Cross-match player analytics would need consistent identifiers or a separate reporting model.

The cycle_balls index supports current-innings reads. Partial indexes cover unpublished and unqueued events. The outbox ID orders publication across event types. Only the ball sequence belongs in a viewer’s replay cursor.

## 7. Live delivery and recovery

A cursor records the last ball the browser has applied. This makes the recovery question precise. If the last ball was 120, the browser needs every ball after 120, even if it reconnects to a different hub.

### Worked example of a dropped connection

```mermaid
flowchart LR
 A[Applied 120] --> B[Offline] --> C[Replay 121–123] --> D[Drain 124]
```

| Stage | What happens |
|---|---|
| Initial load | GET /api/matches/demo/snapshot returns the current cycle, its balls, the sequence and recent summaries. The browser can render the saved score before following new balls. |
| Reconnect | The browser opens /ws?matchId=demo&since=120. The hub registers the peer and announces the latest sequence, say 123, in match_snapshot. That announcement alone cannot advance the cursor. |
| Catch up | The hub reads ordered pages of up to 256 balls through 123. If 124 arrives over Redis during this read, the hub buffers it by sequence. A second drop after applying 121 resumes from 121. |
| Resume live play | The hub sorts buffered balls, skips duplicates and repairs gaps. The client applies 124 after 123. If 124 starts a new cycle, the score and leaderboard restart while the cursor continues to 124. |

### Delivery guarantees

The outbox publisher takes a database advisory lock and publishes committed rows in ID order. A crash after publication but before acknowledgment can repeat an event. Hubs deduplicate balls. A shared check every 400 ms on an active hub detects a missing final broadcast even when no newer ball arrives.

Only balls advance the stream cursor. Commentary attaches by sequence. Chat, summaries and rankings can refresh separately after reconnect. Clients can also request `GET /api/matches/demo/balls?since=120` for an ascending history across cycles.

### Offline use and socket errors

Vite PWA and Workbox cache the application shell. IndexedDB stores a public snapshot. The offline score can be stale, so check its timestamp. Reconnect restores the missing deliveries. Slow peers can be paused or disconnected to bound buffering.

The socket is read-only. Invalid cursors and client writes can close it with code 1008. Replay failure uses 1011. Inspect the error before retrying and retry from the last applied cursor for recoverable failures. See `docs/RECONNECT.md` and `apps/web/src/live.ts`.

## 8. How the interface stays in sync

The live page combines three kinds of state. The score changes every ball, the fan’s pick changes occasionally, and the installed app needs a public copy when offline. Each has a different owner.

### From the network to the screen

```mermaid
flowchart TD
 A[HTTP snapshot and WebSocket] --> B[Live event handler]
 B --> C[Zustand live store]
 B --> D[TanStack Query cache]
 B --> E[IndexedDB public snapshot]
 C --> F[Score and momentum charts]
 D --> G[Chat, picks and ranks]
 E --> H[Offline scorecard]
```

### Open the feature that you want to change

| Screen | Implementation in apps/web/src |
|---|---|
| Live and scorecard | main.tsx selects the route. Score.tsx reads the current balls and renders the score, innings and feed. A new cycle replaces the ball list and resets cycle-specific components. |
| Momentum chart | Momentum.tsx filters by innings. The engine’s stats function supplies over totals. Bars show runs by over. The line chart compares cumulative totals using the last score in each over. |
| Chat and competition | Fans.tsx reads server data through TanStack Query. A chat event triggers a new history request. A leaderboard event can replace cached rows directly. A prediction result refreshes personal picks. |
| Offline return | live.ts tries the HTTP snapshot first. If that fails, IndexedDB can restore the public balls, summaries, venue, cycle and sequence. The service worker supplies the static app files. |

### What a reconnect looks like

The client closes a silent socket after 32 seconds. Retry delays start at 400 ms, double to a 12-second cap and add up to 400 ms of randomness. This spreads reconnects across time. After recovery the browser refreshes predictions, chat and ranks and merges missing commentary for the same cycle.

A gap closes the socket so replay can resume from the last applied ball. INVALID_CURSOR clears the local sequence and triggers a fresh snapshot. That recovery affects only this browser. The server’s match-wide sequence keeps increasing.

## 9. Fan features and API contracts

The API accepts JSON. Match routes below use the prefix `/api/matches/demo/`. The browser uses a first-party session cookie. Other clients can send a bearer token. See `docs/API.md` for event fields and `docs/openapi.json` for the HTTP schemas.

### Identity and access

Public signup creates a fan. Fastify validates credentials against Argon2id hashes and issues a one-hour JWT. The session cookie is HttpOnly and SameSite Strict. Its Secure flag follows the first configured origin. Use exact allowed origins and put HTTPS first when deploying.

Under `/api/auth/`, POST signup or login establishes a session. GET session returns null for guests, GET me requires authentication and POST logout clears the cookie. A 401 prompts sign-in. A fan attempting an admin action receives 403.

### Predicting an over

| Request | Behavior |
|---|---|
| GET predictions | Returns the signed-in fan’s picks for this cycle. The UI uses the engine’s upcoming function to identify the eligible over. |
| POST predictions | Send innings, over, bucket and preferably cycle. The server locks the match row and rechecks eligibility. Duplicate, stale or closed picks return 409. |
| GET leaderboard | Ranks settled picks for the current cycle by total points, then exact hits, then user UUID for stable ties. |

For example, a fan picks `6-10` for over 4. A wide as the first delivery closes entry immediately. If the over ends on 9 runs including extras, that fan receives 10 points. A neighboring bucket earns 3 points. Opposite extremes earn zero.

| Pick / actual runs | 0–5 | 6–10 | 11+ |
|---|---|---|---|
| 0–5 | 10 | 3 | 0 |
| 6–10 | 3 | 10 | 3 |
| 11+ | 0 | 3 | 10 |

A partial final over settles on the runs actually scored. An over that never starts is void. A development reset voids pending picks. Only pending rows can settle, preventing double credit.

### Operator controls

Admin POST `simulate` supports start, advance, speed (100–3,000 ms), scripted scenarios, commentary windows and regeneration by sequence. Reset is development-only. GET `ops` exposes local hub metrics, the last ball and queue health. See `apps/api/server.ts`, `simulator.ts` and `store.ts`.

## 10. Access, security and privacy

A viewer can read the live match without a session. The API verifies identity before accepting a pick, chat post or subscription. Operator actions also require the admin role.

### How a protected request reaches the handler

```mermaid
flowchart TD
 A[Browser request] --> B[Check origin and match]
 B --> C[Verify JWT]
 B --> D[Reject origin or match]
 C --> E[Check role if required]
 C --> F[401 Sign in]
 E --> G[Validate and execute]
 E --> H[403 Insufficient role]
```

### Access matrix

| Capability | Guest | Fan | Admin |
|---|---|---|---|
| Watch, ask, read chat and rankings | Yes | Yes | Yes |
| Post chat and make picks | No | Yes | Yes |
| Register a push subscription | No | Yes | Yes |
| Inspect ops or run scenarios | No | No | Yes |
| Reset in production | No | No | No |

Signup and login each have a limit of 15 requests per minute per process under the Fastify limiter. Ask has a limit of 30. The API caps request bodies at 8 KiB. Invalid Zod input returns 400. Rejected browser origins return 403 and an unknown match ID returns 404.

### What leaves the browser

The browser submits credentials to the API. Logs redact cookies and authorization headers. Logout clears the cookie, but an issued bearer token remains usable until it expires. Keep tokens out of local storage. Store only public scores in the offline cache.

Chat text and selected match facts may reach the configured model provider. Treat push endpoints and keys as private. Before public launch, review consent, provider retention, edge rate limits and database access. See `SECURITY.md` and `apps/api/integrations.ts`.

## 11. Background jobs and AI

The scoreboard can run without a hosted model. Configure Groq or Gemini on the server to enable hosted features. The worker reads recorded facts and limits the text that can reach the user.

### Two independent queues

```mermaid
flowchart LR
 A[Published ball] --> B[Job dispatcher] --> C[Commentary] --> D[Saved text]
 E[Fan request] --> F[General queue] --> G[Worker] --> H[API reply]
```

The dispatcher claims published ball rows with SKIP LOCKED and uses deterministic job IDs. The general `stadium` queue has eight worker slots for questions, moderation, summaries and push. The separate `stadium-commentary` queue has four slots and a limit of 16 active or pending jobs. A database lock serializes capacity checks across producers.

### What happens when a service is slow

| Feature | Normal path and fallback |
|---|---|
| Commentary | The model selects a verified sentence. At capacity, the dispatcher records fallback text. Regeneration can replace it for the same ball. Saved lines return through the outbox. |
| On-demand mode | With AI_COMMENTARY=off and a key configured, an admin can enable the next six sequence numbers for up to 60 seconds. Wides and no-balls count. Hosted replies can still time out. |
| Questions | POST ask with {"question":"How many extras?"}. The API fixes the cycle, innings and sequence before querying. packages/shared/answers.ts computes the number. The response includes the evidence. Unsupported questions receive a refusal. |
| Innings summaries | The worker derives highlights from stored deliveries. It can use verified scorecard text when the provider fails. Summaries are stored separately from the score. |
| Moderated chat | GET chat returns up to 60 approved posts. Signed-in fans POST chat with text and an optional UUID. Redis permits five attempts per rolling ten seconds. Blocked text returns 422, excess traffic 429 and unavailable moderation 503. |
| Wicket alerts | The browser can notify while open with permission. Background delivery uses /api/push, VAPID credentials, web-push and public/push.js. Notification tags identify the ball. |

### Retrying a chat post

If acknowledgment is lost, repeat the same UUID and trimmed text as the same fan. A saved post returns without another broadcast. Reusing the ID for another user or text returns 409. See `apps/worker/index.ts`, `apps/worker/ai.ts` and `apps/api/bus.ts`.

## 12. Trace a question through the code

Return to delivery 124. Mumbai are 30/1 after 3.3 overs. The only extra in this example was the opening wide of over four. A viewer asks “How many extras?” while the next delivery is about to arrive.

### How the answer stays tied to one score

```mermaid
sequenceDiagram
 participant Fan
 participant API
 participant Database
 participant Worker
 Fan->>API: POST ask
 API->>Database: Read current match position
 Database-->>API: Cycle 2, innings 1, sequence 124
 API->>Worker: Question and position
 Worker->>Database: Read innings through 124
 Database-->>Worker: Ordered balls
 Worker-->>API: 1 extra.
 API-->>Fan: Answer and evidence
```

### Try the public endpoint

With the development server running, paste these lines into PowerShell. Your answer will reflect the current score of your local match.

```powershell
$url = 'http://localhost:5173/api/matches/demo/ask'
$body = @{ question = 'How many extras?' } | ConvertTo-Json
Invoke-RestMethod -Uri $url -Method Post -ContentType 'application/json' -Body $body
```

### Why the number is trustworthy

The API reads the current cycle, innings, overs and sequence together. The worker selects balls from that innings through the captured sequence. A later ball cannot change this answer. The shared answer function sums extras and returns “1 extra.” for the example.

With a provider configured, the model can select only an approved phrasing. Invalid output falls back to the computed fact. Without a key, or if the queue request fails, the API runs the calculation directly. A question outside the supported set receives a refusal.

To add another statistic, implement the calculation in `packages/shared/answers.ts`, reuse engine statistics and cover empty innings, ties and unsupported wording with unit tests. Check the returned evidence against the same sequence.

## 13. GitHub and repository structure

This checkout is a single Git repository on `main`. Its base commit is `d5bf10d`. The guide includes local changes beyond that commit. No remote or GitHub Actions workflow was configured here. A hosted repository, its access settings and its branch rules cannot be verified from this checkout.

### Where to make a change

| Repository path | Responsibility and starting point |
|---|---|
| apps/web/src/ | main.tsx assembles routes. Score.tsx and Momentum.tsx present match data. Fans.tsx contains fan and admin tools. live.ts manages requests, caching and reconnection. |
| apps/api/ | server.ts handles routes, db.ts migrates and seeds, store.ts owns database access, simulator.ts advances play, bus.ts publishes events and hub.ts handles replay. |
| apps/worker/ | index.ts consumes jobs. ai.ts implements provider calls, timeouts and response checks. |
| packages/cricket-engine/ | Keep cricket rules, delivery transitions and score statistics here. Both the simulator and web app consume this package. |
| packages/shared/ | Keep supported statistical answers and highlight selection in answers.ts. Update question tests when adding an intent. |
| database/ and infra/ | migrations/001.sql defines the tables and indexes. nginx.conf defines browser routing. Dockerfile and both Compose files live at the root. |
| tests/ and e2e/ | Unit rules, integration cases, load and restart probes, plus Playwright browser journeys. scripts/ holds integration checks and local utilities. |
| docs/ and root guides | API contracts, screenshots and QA records supplement README.md, ARCHITECTURE.md, SECURITY.md, TESTING.md and REQUIREMENTS.md. |

### Preparing a pull request

Branch from main. Explain the behavior change, migration impact and replay implications. Include the test results and screenshots for UI changes. Keep .env, .local, dependencies, browser state and test results out of commits. Review untracked files individually before staging.

## 14. From a code change to a release

The source tree already defines the relationships below. Arrows point from a consumer to the code it imports. The review and release steps in the lower half are recommendations for a future GitHub repository.

### Dependencies inside the monorepo

```mermaid
flowchart TD
 W[apps/web] --> E[packages/cricket-engine]
 A[apps/api] --> E
 A --> S[packages/shared]
 S --> E
 J[apps/worker] --> S
 J --> E
 J --> T[API store, bus and integrations]
 A --> T
```

A change to the scoring engine can affect the simulator, the charts and a question answer. The worker imports database and queue helpers from the API directory, so a change in that directory can also affect background jobs. Check both processes when reviewing those changes.

### Proposed GitHub Actions checks

```mermaid
flowchart TD
 P[Pull request] --> U[Lint, unit tests and build]
 P --> I[Isolated integration tests]
 U --> R[Review results]
 I --> R
 R --> M[Merge to main]
```

Use a fresh database and Redis instance for each service job. Set test-only secrets, seed an admin, start the API and worker and wait for live progress before integration checks. Browser tests should use a separate fixture so that picks and resets do not interfere with other suites.

### Release checklist

After review, tag the commit and build the web and application images from that revision. Back up the database, verify compatible migrations and test the release on a staging stack. Confirm that the score advances, a disconnected fan catches up and commentary jobs finish.

If a release fails, drain the affected instance and restore the previous compatible images while retaining volumes. Check schema compatibility before rollback. No automatic deployment or hosted environment is configured by this guide.

## 15. Local setup and deployment

For a clean Windows checkout, use PowerShell at the repository root with Node.js 24 or newer, npm and Docker Desktop running Linux containers. Use dedicated local data services. The simulator starts writing as soon as the API runs.

### Start the development environment

```powershell
npm.cmd ci
npm.cmd run setup
docker compose up -d --wait db redis
npm.cmd run dev
```

Setup creates a local .env once. Dev runs the migration and seed script, then starts the API, worker and Vite. Open `http://localhost:5173`. Vite proxies HTTP and sockets to 127.0.0.1:4000. The base Compose file maps PostgreSQL to 5447 and Redis to 6397 on loopback.

| Settings | How to configure them |
|---|---|
| Core services | POSTGRES_PASSWORD, DATABASE_URL and REDIS_URL must point to the intended fixture. JWT_SECRET needs at least 32 characters. ORIGIN accepts comma-separated exact origins without trailing slashes. |
| Seed and timing | Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters) before seeding. An existing fan cannot be promoted this way. INTERVAL_MS defaults to 2,000 at first seed. Change an existing game through Admin. |
| Optional services | Set AI_PROVIDER, AI_KEY and optionally AI_MODEL on the server. Setup generates VAPID_PUBLIC and VAPID_PRIVATE. Add VAPID_CONTACT for background push. Keep private values out of Git. |

### Run the full container stack

Stop the local dev processes first so port 5173 and the data services are available. Keep the same base Compose project if you intend to reuse its volumes.

```powershell
docker compose -f docker-compose.yml -f compose.app.yml up -d --build
docker compose -f docker-compose.yml -f compose.app.yml ps
```

```mermaid
flowchart LR
 A[Browser] --> B[nginx] --> C[api or api2] --> D[Shared services]
```

The overlay migrates once, starts two API replicas and one worker, then serves the web build through nginx. nginx selects the upstream with fewer connections and forwards WebSocket upgrades. PostgreSQL and Redis use named volumes.

For an internet deployment, terminate TLS upstream, preserve Host, Origin and upgrade headers, allow at least 75 seconds idle time and keep data ports private. Test backups and restoration before upgrades. See `DEPLOYMENT.md` and `infra/nginx.conf`.

## 16. Verification and troubleshooting

After starting the app, check `GET /api/health` for process liveness. Read `GET /api/matches` twice several seconds apart and verify that seq rises. Watch a delivery, disconnect briefly and confirm the browser fills the gap. Check a commentary line against its ball.

### Which checks to run

| Windows command | What it checks |
|---|---|
| npm.cmd test | Runs the Vitest unit suite. During this documentation pass, 40 tests passed across four files. |
| npm.cmd run build | Runs tsc --noEmit and the Vite production build. This pass transformed 3,389 modules and generated a service worker with 31 precache entries. |
| npm.cmd run lint | Checks formatting with Prettier. Run before opening a pull request. |
| npm.cmd run test:integration | Exercises service behavior and advances the match. Use a separate seeded fixture with isolated database, Redis and ports. Follow TESTING.md before starting. |
| npm.cmd run test:e2e | Runs Playwright browser journeys. Use the isolated environment and avoid saving browser state in Git. |
| Load and recovery | The test:load, test:k6 and test:restart scripts exercise traffic and reconnection. Run only against an authorized test target. |

### What earlier tests established

The 27 December 2026 report in `docs/qa/CONTEST.md` recorded 2,350 of 2,350 expected events across 50 local clients. Ten reconnecting clients each recovered 15 missed deliveries. An installed Chrome app recovered four balls after offline use. These runs were not repeated during documentation.

The measurements cover a local demo. They do not establish production capacity. Windows standby interrupted longer observations. Real closed-tab push and a spoken question through speech recognition remain unverified.

### When something looks wrong

| Symptom | First checks |
|---|---|
| Healthy API, frozen score | Compare seq and the latest ball in admin ops. Check database availability, the stored deadline and host sleep. If seq rises, inspect /ws and the browser cursor. |
| Scores move, narration lags | Check Redis, worker logs, commentary depth, oldestMs and overflow in ops. Confirm the provider key and commentary mode. Metrics are local to each process. |
| Offline reload fails | Build the app and run npm.cmd run preview with API and worker running. Add http://127.0.0.1:4173 to ORIGIN before starting the API. Visit online and reload after service worker installation. |

## 17. Operating and scaling the demo

The local stack runs one simulated match. Adding API replicas lets more viewers connect. All replicas still share the same PostgreSQL match row and Redis channel. The 50-client tests establish local behavior only.

### Recognize the failure by what still works

| Failure | Visible effect and recovery |
|---|---|
| A hub stops | Clients on that hub reconnect. Another replica can replay committed balls from PostgreSQL. Drain one replica at a time and refresh nginx upstream resolution after replacement. |
| Redis is unavailable | Publication and queued work pause. The hub can still find committed balls through its database check. Moderation cannot approve new chat. Check for pending outbox rows after recovery. |
| PostgreSQL is unavailable | The simulator cannot commit the next ball. A cached public score may remain visible. Restore database access, verify the sequence and check that the next ball advances it once. |
| A client reads too slowly | Replay pauses above 512 KiB of buffered output. The hub terminates a socket above 2 MiB on send. A busy peer with more than 2,000 queued items also disconnects. |
| The host sleeps | No process can keep ticking during sleep. After a delay, automatic scheduling allows at most 10% catch-up per interval. At a two-second setting the next tick is at least 1.8 seconds away. |

### What to measure before adding replicas

The main database pool allows 12 connections and the Drizzle read pool allows three per importing process. Two API processes alone can therefore be configured for up to 30 connections. Leave room for workers, migrations and operational access.

Measure delivery delay, missed sequences, reconnect time, memory, socket buffers, database wait time and the age of the oldest queued job. Compare each hub separately. A healthy HTTP response alone cannot show a stalled simulator.

### What would change at larger scale?

At 10,000 connected fans, even a 1 KiB event produces about 9.8 MiB of outbound payload per broadcast before protocol overhead. This is an illustration. Measure actual message sizes and rates before choosing capacity.

Prioritize smaller leaderboard updates, insert approved chat events into the browser cache and combine overlapping replay reads. Supporting several matches would also require replacing hard-coded demo IDs and isolating channels, queries, browser state and notification routing by match. See `docs/SCALABILITY.md` for planning assumptions.

## 18. HLD-01 — Deployment and service boundaries

A browser can reach either API replica. Follow the request through nginx and compare what each hub keeps locally with what both hubs read from PostgreSQL and Redis.

[![Deployment and service boundaries](design/HLD-01.png)](High_Level_Design.pdf#page=1)

## 19. HLD-02 — Database keys and ownership

Start with demo, cycle 2 and innings 1. Follow the primary keys (PK) and foreign keys (FK) to ball 124, then find the commentary and fan records. A 1 : N arrow means one parent can have many dependent records.

[![Database keys and ownership](design/HLD-02.png)](High_Level_Design.pdf#page=2)

## 20. HLD-03 — Outbox and publication guarantees

Read the top row from left to right to see how the outbox timestamps change. Follow each column down to see who processes the row, what happens on failure and how commentary returns to the viewer.

[![Outbox and publication guarantees](design/HLD-03.png)](High_Level_Design.pdf#page=3)

## 21. LLD-01 — Scoring transaction

The worked boundary in section 3 begins with 26/1. The shaded rows show the writes that must succeed together before the ball can be published.

[![Scoring transaction](design/LLD-01.png)](Low_Level_Design.pdf#page=1)

## 22. LLD-02 — Prediction lock and settlement

Follow both outcomes of a fan trying to submit a pick just as the first wide is bowled. Only the accepted branch reaches the points calculation.

[![Prediction lock and settlement](design/LLD-02.png)](Low_Level_Design.pdf#page=2)

## 23. LLD-03 — Replay during a live match

The viewer switches hubs after ball 123. Watch how the server holds back 127 until the browser has received 124 through 126.

[![Replay during a live match](design/LLD-03.png)](Low_Level_Design.pdf#page=3)

## 24. LLD-04 — Worker queues and AI fallback

Follow the capacity decision for commentary. The separate general queue handles interactive requests, innings summaries and wicket alerts.

[![Worker queues and AI fallback](design/LLD-04.png)](Low_Level_Design.pdf#page=4)

## 25. LLD-05 — Chat moderation and retries

Read down the left column for the successful path. The right column shows where a failed or duplicate request leaves the flow.

[![Chat moderation and retries](design/LLD-05.png)](Low_Level_Design.pdf#page=5)
