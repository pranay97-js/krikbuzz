# API guide
[OpenAPI 3.1](openapi.json) lists methods, security and bodies. Send JSON. Protected calls use Authorization bearer JWT or the first-party session cookie. Match routes below use /api/matches/demo/ as their prefix.

| Method and path | Input | Result |
|---|---|---|
| GET /api/health | none | {"status":"ok"} |
| POST /api/auth/signup | name, email, password | token and public user |
| POST /api/auth/login | email, password | token and public user |
| GET /api/auth/me | session | public user |
| POST /api/auth/logout | none | clears cookie |
| GET /api/matches | none | array with demo, teams, venue, score and seq |
| GET balls?since=123 | exclusive cursor | balls array, ascending across cycles |
| GET snapshot | none | current cycle, seq, balls, venue and latest summaries |
| POST predictions | innings, over, bucket, optional cycle | saved pick or 409 |
| GET predictions | session | personal picks this cycle |
| GET leaderboard | none | ordered rank rows |
| GET chat | none | latest 60 approved messages newest first |
| POST chat | text and optional id UUID | approved row, 422 blocked, 429 with wait in ms or 503 unavailable |
| POST ask | question | answer and evidence with innings, cycle, seq and overs |
| POST simulate | admin action | delivery or acknowledgment |
| GET ops | admin | hub metrics, queue and last ball |
| GET /api/push | none | key or null |
| POST /api/push | endpoint and keys or remove flag | acknowledgment |

Predictions use one-based innings and over. Buckets are 0-5, 6-10 or 11+. Admin actions are start, advance, speed with interval of 100–3000 ms, scenario with token, regenerate with seq and development-only reset. Empty object advances one delivery.

Open /ws?matchId=demo&since=123 with HTTP upgrade. Receive JSON match_snapshot followed by ordered ball messages carrying matchId, seq, cycle, innings, over, delivery, token, batterRuns, extras, runs, isLegal, isWicket, participants, score and createdAt. Associate commentary by seq. Other messages include chat, prediction_locked, prediction_result, leaderboard, innings_end, match_end, match_reset, summary and heartbeat. Protocol errors close the connection. Only ball events advance the cursor. See [replay](RECONNECT.md).
