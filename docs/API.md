# API guide
[OpenAPI 3.1](openapi.json) lists methods, security and bodies. Send JSON. Protected calls use Authorization bearer JWT or the first-party session cookie. Match routes below use /api/matches/demo/ as their prefix.

| Method and path | Input | Result |
|---|---|---|
| GET /api/health | none | {"status":"ok"} |
| POST /api/auth/signup | name, email, password | token and public user |
| POST /api/auth/login | email, password | token and public user |
| GET /api/auth/me | session | public user |
| GET /api/auth/session | optional | public user or null for guests |
| POST /api/auth/logout | none | clears cookie |
| GET /api/matches | none | array with demo, teams, venue, score and seq |
| GET balls?since=123 | exclusive cursor | balls array, ascending across cycles |
| GET snapshot | none | current cycle, seq, balls, venue and latest summaries |
| POST predictions | innings, over, bucket, optional cycle | saved pick or 409 |
| GET predictions | session | personal picks this cycle |
| GET leaderboard | none | ordered rank rows |
| GET chat | none | latest 60 approved messages newest first |
| POST chat | text and optional id UUID | approved row, 409 conflicting UUID, 422 blocked, 429 with wait in ms or 503 unavailable |
| POST ask | question | answer and evidence with innings, cycle, seq and overs |
| POST simulate | admin action | delivery or acknowledgment |
| GET ops | admin | hub metrics, queue and last ball |
| GET /api/push | none | key or null |
| POST /api/push | endpoint and keys or remove flag | acknowledgment |

Predictions use one-based innings and over. Buckets are 0-5, 6-10 or 11+. Admin actions are start, advance, speed with interval of 100–3000 ms, scenario with token, regenerate with seq, commentary and development-only reset. Empty object advances one delivery.

Open /ws?matchId=demo&since=123 with HTTP upgrade. Receive JSON match_snapshot followed by ordered ball messages carrying matchId, seq, cycle, innings, over, delivery, token, batterRuns, extras, runs, isLegal, isWicket, striker, nonStriker, bowler, score and createdAt. Associate commentary by seq. Other messages include chat, prediction_locked, prediction_result, leaderboard, innings_end, match_end, match_reset, summary and heartbeat. An established peer receives an error event with code, message and recoverable before closing when writable. INVALID_CURSOR and READ_ONLY close with 1008. REPLAY_UNAVAILABLE closes with 1011. Malformed upgrades may be rejected before a socket opens. Only ball events advance the cursor. See [replay](RECONNECT.md).

## Retry and queue behavior

For POST chat, keep the UUID constant across retries of the same message. The same fan and trimmed text return the original row without another moderation request or broadcast after persistence. Changing the text or fan for an existing UUID returns 409. A concurrent duplicate may still consume a rate-limit slot before the database resolves the race.

Admin POST simulate accepts {"action":"commentary"}. In on-demand mode it returns {"until":N} for the next six delivery sequence numbers, including wides and no-balls. The window expires in 60 seconds. The provider may retry or fall back, so six deliveries do not guarantee six requests or six hosted results. The action returns 503 when the provider or Redis is unavailable and 409 when continuous mode is active. Regeneration accepts {"action":"regenerate","seq":123} and returns 503 when the narration queue is full.

Admin GET ops includes commentaryMode, commentaryUntil and a commentary object with capacity, depth, active, oldestMs and overflow. Depth includes active work. Overflow counts fallback attempts since the Redis counter was initialized. The queue sample is null when Redis is unavailable.
