# Test record

The test environment used Windows, Node 26.15, PostgreSQL 17.12, Redis 8.12.2, two Fastify instances, a BullMQ worker and local headless Chromium. Native loopback services were used because Docker Desktop image pulls stalled. No hosted AI key or external push service was used. Local VAPID keys were generated and a test message was signed and encrypted offline. All results below are local.

| Check | Observed |
|---|---|
| npm run typecheck and npm run build | Strict TypeScript and production Vite PWA build passed. Main JS about 935 kB before gzip. |
| npm test | 28 passed covering T20, buckets, answers, refusal, malformed model output, moderation filter and simulated timeout |
| npm run test:integration | 8 passed and 1 skipped. The skipped positive moderation and broadcast test needs AI_KEY. |
| npm run test:e2e | 4 Chromium scenarios including a live wicket notification, public offline reload, reconnect, authentication, scorecard, picks, rejection, Q&A and width checks |
| npm run test:restart | Disposable hub killed and restarted. Received 442 through 448 in order across interruption. See [report](docs/restart.json). |
| npm run test:load | [Two-hub report](docs/load.json) with 50 connected and 2,300/2,300 expected events, zero missing, duplicate, reordered or mismatched scores |
| k6 | [Raw output](docs/k6.txt) with 50 sessions and 1,600 of 1,600 checks passing |
| Compose | Merged configuration validated. Container build and startup unverified. |

## Reproduce

Start only against an isolated development fixture. Tests create users and picks and advance the match. Set admin credentials before seeding to exercise the scenario test. Let the simulator reach at least 15 deliveries. Set ORIGIN to include http://127.0.0.1:4173 and http://localhost:5173. Run worker and API on 4000. In a second terminal run the following.

```powershell
$env:PORT='4001'
npm.cmd run api
```

In another terminal run each suite separately. Do not run accelerated admin scenarios during latency sampling.

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run test:integration
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
npm.cmd run test:restart
$env:HUBS='http://127.0.0.1:4000,http://127.0.0.1:4001'
npm.cmd run test:load
$env:SINCE=(Invoke-RestMethod http://127.0.0.1:4000/api/matches)[0].seq
npm.cmd run test:k6
```

Install k6 separately. BROWSER_EXE may point to an existing full Chromium executable. The minimal headless shell did not retain service worker notifications. Full Chromium passed the actual getNotifications check. Widths checked were 360, 375, 390, 430, 768, 1024, 1280, 1440 and 1920. The primary check measures horizontal overflow on the home screen. Secondary routes were checked at 360. This is not a full WCAG audit.

The [isolated hub report](docs/no-redis.json) repeated the restart test against an unreachable Redis URL on just the temporary hub. It received 815–821 in order with PostgreSQL catch-up. Other instances continued publishing normally. The browser suite also checked typed input with speech recognition disabled and alert handling with PushManager unavailable.

## Timing

The harness recorded 32 deliveries with all 50 clients live. Ten clients then had a 30-second interruption within the overall run and switched hubs on reconnect. Each recovered 14 deliveries. Catch-up from opening the replacement socket through the high-water mark took 33–35 ms. The 2,160 live samples measured 25 ms p50, 47 ms p95, 49 ms p99 and 49 ms maximum. Time starts at server event creation inside the transaction before commit, ending at client JSON processing on the same host. This includes persistence time. No exact database commit timestamp or WAN latency was measured. Replay is excluded from live percentiles.

For a staging host set HUBS to the approved HTTPS origins. Check clock synchronization and skew first. Repeat with external provider keys, a real device push subscription, speech permissions, Redis failover and a production TLS proxy before claiming release readiness.
