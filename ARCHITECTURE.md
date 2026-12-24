# Krikbuzz Live
PostgreSQL owns the match cursor and transactional event outbox. Redis distributes committed events to independent ws hubs. BullMQ runs deferred AI and push work. React derives views from a public current-cycle snapshot and ordered deliveries.
## Ownership and data

The SQL migration stores users and players separately. A single demo row carries the sequence, server deadline, cycle and score reducer state. Composite keys bind innings to cycles and balls to innings. Delivery attributes and the complete post-ball score live in balls.data JSONB. Striker, non-striker and bowler names are the fictional roster identifiers. This trades ad hoc SQL analysis for lossless event replay without joining mutable player records. Drizzle reads the public match projection through a separate pool. Postgres.js parameterized SQL owns transaction-heavy operations. Use both pools in connection budgeting.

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
