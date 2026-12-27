# Krikbuzz Live

![Krikbuzz Live system architecture](docs/diagrams/Architecture.png)

Detailed visual references: [Project guide](docs/PROJECT_GUIDE.md) · [High-level design](docs/diagrams/HLD.png) · [Low-level design](docs/diagrams/LLD.png) · [Diagram sheets](docs/diagrams/). The diagrams trace deployment, data ownership, scoring transactions, prediction races, replay, worker queues, and moderated chat.

PostgreSQL owns the match cursor and transactional event outbox. Redis distributes committed events to independent ws hubs. BullMQ runs deferred AI and push work. React derives views from a public current-cycle snapshot and ordered deliveries.
## Ownership and data

The SQL migration stores users and players separately. A single demo row carries the sequence, server deadline, cycle and score reducer state. Composite keys bind innings to cycles and balls to innings. Delivery attributes and the complete post-ball score live in balls.data JSONB. Striker, non-striker and bowler names are the fictional roster identifiers. This trades ad hoc SQL analysis for lossless event replay without joining mutable player records. Drizzle reads the public match projection through a separate pool. Postgres.js parameterized SQL owns transaction-heavy operations. Use both pools in connection budgeting.

| Table | Key | Purpose |
|---|---|---|
| `matches` | `id` | Authoritative `latest_seq`, `current_cycle`, `due` deadline, `interval_ms`, and `simulation_state` JSONB |
| `match_cycles` | `(match_id, cycle)` | Individual simulated T20 game lifecycle and result |
| `innings` | `(match_id, cycle, innings)` | Batting/bowling team and latest innings state JSONB |
| `balls` | `(match_id, seq)` | Immutable ordered delivery log with full post-ball score JSONB |
| `players` | `id` | Fictional Mumbai Meteors & Delhi Falcons rosters |
| `users` | `id` (unique lowercase `email`) | Fan and seeded admin accounts (Argon2id hashes) |
| `predictions` | `(user_id, match_id, cycle, innings, over_number)` | Pending, settled (`10/3/0`), or void next-over picks |
| `chat_messages` | `id` (client UUID) | Idempotent approved fan chat messages (1–280 chars) |
| `commentaries` | `(match_id, ball_seq)` | Verified AI or fallback narration per delivery |
| `innings_summaries` | `(match_id, cycle, innings)` | Completed-innings recap and 3 grounded highlights |
| `event_outbox` | `id bigserial` | Transactional publication log (`published_at`, `queued_at`) |
| `push_subscriptions` | `endpoint` | Allowlisted Web Push subscriptions scoped by `user_id` |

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

## High-Level & Low-Level Views

![High-level design](docs/diagrams/HLD.png)
![Low-level design](docs/diagrams/LLD.png)

## Key Design Trade-offs

| Decision | Trade-off | Rationale |
|---|---|---|
| **JSONB ball snapshots vs normalized joins** | Harder ad hoc cross-match SQL analytics | Guarantees lossless, join-free replay and exact historical scores even if rosters change. |
| **PostgreSQL outbox + Redis Pub/Sub vs Kafka** | Pub/Sub has no built-in replay buffer | PostgreSQL already provides ACID durability and ordered replay; fewer moving parts for a local/single-match deployment. |
| **Advisory lock + `SKIP LOCKED` single writer** | Serializes ticks for one match | Prevents double scoring across replicas with zero external leader-election system. |
| **Separate `stadium-commentary` queue (cap 16)** | Excess narration falls back to local text | Keeps slow/stalled LLM calls from ever blocking live scoring, chat moderation, or Q&A. |
| **Allowlist Q&A + verbatim option selection** | Refuses unsupported paraphrases | Eliminates hallucinated scores, players, or match outcomes completely. |
| **Dual DB pools (`sql` + `readPool`)** | Must sum both pools per replica | Isolates Drizzle public reads from long-running scoring/replay transactions. |
| **Local match-wide cursor + snapshot refresh for side events** | Chat/commentary don't carry per-client cursors | Keeps ball stream ordering strict and simple while side events converge via REST refresh on reconnect. |

## Delivery lifecycle

```mermaid
sequenceDiagram
  participant S as Simulator
  participant P as PostgreSQL
  participant R as Redis
  participant H as Hubs
  participant C as Fans
  participant W as BullMQ worker
  S->>P: Lock demo, check due, apply reducer
  S->>P: Commit score, ball, picks and outbox
  P->>R: Publisher relays committed events
  R->>H: Pub/Sub
  H->>C: Ordered JSON
  W->>P: Claim published delivery for queue
  W->>W: Validate narration or use score facts
  W->>P: Save text by sequence and new event
```

Every API instance runs the timer. A row lock and persisted due time elect one writer per tick. Cycle changes preserve the sequence. The publisher serializes outbox claims with a PostgreSQL advisory lock. A failure between publish and acknowledgment may redeliver an event. Hubs filter ball duplicates. Side events have weaker delivery guarantees and refresh via REST on reconnect. See docs/RECONNECT.md.

## Competition

The prediction handler locks the same match row, computes eligibility using deliveries in the current over, and inserts a unique fan/cycle/innings/over row. The first event including a wide closes eligibility. Settlement happens in the ball transaction. A partial final over earns points on its actual runs including extras. A future over never started is void. An administrative reset voids pending picks. Settled points cannot be updated by another settlement. Rank uses points, correct count and stable user UUID. A new cycle has an independent board.

## Deferred work

The worker claims only published ball rows with SKIP LOCKED and submits deterministic BullMQ job IDs. Commentary and summaries write through the outbox. Push jobs deliver wicket notices with a sequence-specific notification tag. Chat is admitted only after an atomic Redis limit and moderation. Ask uses a cursor-bounded query and deterministic facts. See docs/AI_GUARDRAILS.md. The browser keeps a public snapshot in IndexedDB and uses TanStack Query for competition and chat history.

## Commentary isolation

The stadium-commentary queue has four worker slots. Producers serialize admission with a PostgreSQL transaction advisory lock and allow at most 16 active or pending jobs. A full queue writes a verified fallback through the outbox, leaving moderation, questions, push and summaries on the original queue. Regeneration can replace fallback text without duplicating the delivery. Interactive answers use 3 s and 2 s timeout budgets. Background narration and summaries use 8 s and 4 s. Non-timeout failures may receive a BullMQ retry. The scoreboard never waits for narration.
