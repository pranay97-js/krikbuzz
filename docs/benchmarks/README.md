# WebSocket benchmarks

On 27 December 2026, 50 clients connected to two local Fastify processes sharing PostgreSQL and Redis. During the mixed run, ten clients went offline for 30 seconds and reconnected through the other process. Each received 15 missed deliveries in order.

| Run | Expected | Received | Live samples | Median | p95 | p99 | Maximum |
|---|---:|---:|---:|---:|---:|---:|---:|
| [30 deliveries, 50 clients](stream-full.json) | 1,500 | 1,500 | 1,500 | 41 ms | 69 ms | 76 ms | 76 ms |
| [47 deliveries with reconnects](load.json) | 2,350 | 2,350 | 2,200 | 44 ms | 69 ms | 79 ms | 79 ms |

Neither run recorded a missing, duplicate or out-of-order ball. The mixed run includes 150 replayed deliveries in its receipt count. Only the other 2,200 observations contribute to the live latency figures. All ten reconnects caught up in 27–30 ms.

## Reading the measurements

Latency starts at the delivery timestamp inside the scoring transaction and ends when the Node client processes the event on the same machine. It includes persistence and publication. It excludes browser rendering and internet transit. The [Render check](../qa/README.md) used one browser.

The [steady test](../../tests/qa/stream.mjs) also records smaller runs. Look for the row with `size: 50`. The [mixed test](../../tests/load.ts) compares the score of every received ball with the persisted history.

## Recovery and independent checks

- [Cross-hub replay](stream-recovery.json) covered nine clients offline for 10, 30 or 60 seconds. They recovered 5, 15 or 30 deliveries respectively in 3–11 ms.
- [k6](k6.txt) completed 50 sessions and 1,600 checks for upgrade, order and completion. Each session checks multiple conditions.
- [API restart](restart.json) shows the sequence continuing from 45 through 51 across a restart.
- [Service interruptions](fault.json) show both observers recovering through 1009, with no pending outbox rows or commentary backlog. The timestamps include long interruptions. This tests recovery, not continuous availability.
- [Earlier Redis isolation test](no-redis.json) shows a temporary hub recovering 815–821 from PostgreSQL while other hubs continued publishing.

[How to reproduce the tests](../../TESTING.md)
