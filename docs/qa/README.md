# Krikbuzz Live verification · 27 December 2026

[Open the demo](https://krikbuzz-cpwq.onrender.com/) · [Reproduce the tests](../../TESTING.md) · [Inspect the benchmarks](../benchmarks/README.md) · [Review feature coverage](../../REQUIREMENTS.md)

## What happens after a disconnect?

Chrome received ball 1294 on Render, went offline for 30 seconds and reconnected with that cursor. The server reported 15 missed balls. The browser received 1295–1309 in order, then 1310 and 1311 live. All 17 sequence numbers matched the history API. Both WebSocket handshakes returned 101. A 390 px scorecard also reloaded offline.

The [browser record](evidence/render-replay.json) includes the sequence lists and deployed JavaScript hash. The reconnect snapshot arrived 553 ms after restoring connectivity. An earlier attempt produced no replay within a 6.5-second observation window. The repeat waited for the live indicator and required a nonempty ordered replay. Reconnect times can vary.

## Local verification

The [suite output](evidence/suites.txt) combines the latest unit, formatting and build checks with selected lines from the isolated integration and Playwright runs. The [50-client tests](../benchmarks/README.md) used two local API processes. The public demo runs a single API process.

| Check | Observation | Record |
|---|---|---|
| Build | TypeScript and Prettier passed. The production build matched the deployed main script. | [Suite output](evidence/suites.txt) |
| Unit and integration | 45 unit tests passed. With the provider disabled and again with a test double, 11 integration tests passed and one mode-specific case skipped per run. | [Suite output](evidence/suites.txt) |
| HTTP and sockets | 134 checks passed, covering access control, validation, replay and settlement. | [Contracts](evidence/contracts.json) |
| Cricket and questions | 2,400 innings, 267,951 deliveries, 37 correct answers and refusals out of 37. | [Expected and actual answers](evidence/facts-initial.json) |
| Predictions | When a wide acquired the lock first, the pick returned 409. When the pick won the lock, exactly one row was stored. | [Six races](evidence/races.json) |
| Storage | The audit checked 581 balls and four recaps, found no duplicate picks or missing commentary and verified rollback. | [Integrity](evidence/integrity.json) |
| Chat and queue capacity | A lost response and a retry produced one message and one broadcast. Of 23 deliveries, 16 waited in the queue and seven received local lines. The overflow counter is cumulative. | [Retry and overload](evidence/remaining.json) |
| Commentary window | A simulated provider handled six consecutive balls. The older queued ball and two later balls used local text. Provider names here are simulated. | [Window test](evidence/window.json) |
| Browser | Four Playwright cases passed. Eight multi-user journeys completed without recorded errors. | [Journeys](evidence/journeys.json) |
| Layout and accessibility | 29 views had no horizontal overflow. Automated checks found no violations in ten states. The offline test deliberately caused connection errors. | [Browser](evidence/browser.json) · [Motion](evidence/motion.json) |
| Offline use | The scorecard opened offline and repeated simulated push messages produced one notification. | [Service worker](evidence/pwa-check.json) |
| Operations | The scheduler resumed after a delayed tick. The Docker stack retained the sequence across restart. | [Timing](evidence/cadence-test.json) · [Docker](evidence/docker-verify.json) |

## Scope and limitations

The public check used a guest session. It did not create accounts, send chat messages or generate paid commentary. The two latest stored innings recaps identified Gemini and contained three highlights each. Recent ball commentary used the local fallback.

The demo uses open-tab wicket alerts. The browser tests simulated voice input and push delivery. A spoken question through a real microphone and closed-tab delivery still need device testing. Laptop standby interrupted longer timing runs. The measured latencies apply to the recorded test windows.

The attached files are the shareable portion of the audit. Raw machine logs, credentials, browser profiles and local paths are excluded.
