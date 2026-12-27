# Testing Krikbuzz Live

[Latest QA results](docs/qa/README.md) | [Load and recovery measurements](docs/benchmarks/README.md) | [Test coverage](REQUIREMENTS.md)

## Run the standard suites

Use a disposable checkout and isolated databases. The load and restart scripts overwrite their reports in docs/benchmarks/. Tests create users and picks and advance the match. Set admin credentials before seeding to exercise the scenario test. Let the simulator reach at least 15 deliveries. Set ORIGIN to include http://127.0.0.1:4173 and http://localhost:5173. Start the worker and run the API on port 4000. In a second terminal run the following.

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

Install k6 separately. Set BROWSER_EXE to a full Chromium executable for service worker notification checks. The browser suite checks layout, offline recovery and selected accessibility rules. A manual keyboard and screen reader review is still worthwhile.

## Scoring and browser checks

Run the scorer and Q&A checks without a database in the repository root after installing dependencies. Choose a fresh output name for every run.

```powershell
node --import tsx tests/qa/facts.mjs "$env:TEMP/krik-facts-$([guid]::NewGuid()).json"
```

The remaining harnesses are for isolated loopback fixtures. They advance, restart or reset matches. Use a disposable checkout for reproduction and keep the two lab copies separate. Never point them at the retained local match. The checked-in scripts guard these ports. The recorded audit used separate 47xx ports in disposable copies.

| Copy | PostgreSQL | Redis | Hubs | Preview |
|---|---:|---:|---|---:|
| .local/audit0 | 5558 | 6558 | 4500,4501 | unused |
| .local/audit1 | 5559 | 6559 | 4510,4511 | 4571 |

1. In fresh copies of apps, packages, tests, e2e, database, scripts, package.json, tsconfig.json, setup.js, .env.example and playwright.config.ts run node setup.js. Use dedicated empty PostgreSQL and Redis instances, generated local secrets and a new administrator. Set DATABASE_URL, REDIS_URL, ORIGIN, ADMIN_EMAIL and ADMIN_PASSWORD for each fixture. Leave AI_KEY and VAPID_CONTACT empty. Set LOCAL_INTEGRATIONS=0 and AI_COMMENTARY=off. All hosts are 127.0.0.1. Use standard 2,000 ms generation.
2. In each copy adjust the Vite proxy, Playwright preview and restart test ports to that row. Set TEST_URL to the first HTTP origin and HUBS to the two comma-separated HTTP origins. Set BROWSER_EXE to full Chromium. Install axe-core 4.14.1 under .local/node_modules. Run node --import tsx apps/api/db.ts, then run two instances of node --import tsx apps/api/server.ts with distinct PORT values and one node --import tsx apps/worker/index.ts. Run the standard commands above in the copies. Build and serve the second preview at 4571 with the corresponding proxy.
3. Copy tests/qa/*.mjs into each lab root for the lab-only scripts. Run node stream.mjs full, node stream.mjs recovery and node soak.mjs in audit0. Keep hosted calls disabled. To reproduce the mixed test set HUBS to both HTTP origins and run npm.cmd run test:load. For k6 set URL to the first ws origin and SINCE to the current sequence. Use a fresh working directory for each evidence set.
4. In audit1 run node integrity.mjs with the normal worker. For the controlled provider, restart both API processes with AI_KEY=local-fixture in those processes only. Replace the worker with node --import ./provider.mjs --import tsx apps/worker/index.ts in a clean environment without a key. The fixture replaces fetch only in that worker. Run node contracts.mjs results.json, node journeys.mjs, node browser.mjs verified, node motion.mjs and node races.mjs sequentially in the copy. The screenshot paths assume a fresh disposable checkout with .local/audit1 two levels below its root. Use a new checkout to avoid replacing earlier captures.
5. For the failure drill run node fault.mjs in a fresh lab, wait for observing, interrupt only the disposable Redis, worker, second API and database in turn, allowing roughly six seconds offline and eight seconds after restart. Create the restored marker in the lab. Compare the observer cursors to the database and inspect pending jobs. The observer records evidence and needs a result review.

## Additional checks

Additional probes use the lab setup described above. Run node cadence.mjs in the isolated 5559 fixture to hold the match row for 2.5 intervals and verify recovery. Run node pwa.mjs with full Chromium for a fresh-profile manifest check, notification deduplication and offline navigation. Restart the isolated test worker with provider.mjs before each contracts.mjs run so the one-time timeout is exercised. For a hosted probe use node --import tsx tests/qa/live-ai.mjs with a fresh output path as its last argument. This contacts Gemini. The script signals failure if any case fails.

From the project root, with BROWSER_EXE configured, node tests/qa/installed.mjs 4173 compares the actual local preview with apps/web/dist, uses local administrator settings for a read-only operations view and asks two public questions. A configured provider may be contacted. The 5673 argument targets the temporary Nginx stack with anonymous reads. Run it only while that isolated Compose project is active. Keep disposable source copies out of root Vitest discovery.

## Retry, queue and offline checks

The integration suite exercises role restrictions, commentary queue telemetry and socket error frames. Run it against disposable data with the key absent and again with the local provider fixture. One mutually exclusive test skips in each mode. Use the same QA lab paths and ports as above.

- From audit1 with the fixture and preview running, run node remaining.mjs to drop the first chat acknowledgment, compare socket and database counts, and pause only the dedicated narration queue. Do not run it on shared data.
- Set QA_SIX=1 for the fixture worker and node window.mjs only. Restart the fixture before running this test. It checks the window with a 5.7-second response and queued older work. All labels in window.json come from a test double.
- Run node standalone.mjs with the isolated preview on port 4571. This installs and removes the app in a disposable Chrome profile and checks a standalone offline launch and replay.
- Create the ignored .local directory first. The optional hosted test node --import tsx tests/qa/six.mjs --allow-six uses Admin on 4173. Run it from the project root only with authorization, AI_COMMENTARY=off and a configured Gemini key. It can incur charges. It deliberately fails if any of six deliveries falls back. Inspect .local/six.json before regenerating one failed sequence. Do not blindly repeat the whole run.
- On Windows, run .\scripts\monitor-demo.ps1 -Minutes 15 while the local API is running. It requests temporary protection from idle sleep, monitors the public socket and reports sequence or latency failures. It leaves power settings unchanged. Modern Standby, manual sleep or a closed lid can still interrupt the machine.
