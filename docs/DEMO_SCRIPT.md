# Four-minute demo

Open the [live match](https://krikbuzz-cpwq.onrender.com/) before the presentation. Wait for **Live** and a new delivery. Load the scorecard once while connected so the browser has a saved copy.

| Time | What to show |
|---|---|
| 0:00–0:40 | Follow the striker, score and over. A wide adds a run without advancing the legal ball count. |
| 0:40–1:20 | Switch one browser offline for 30 seconds. Keep a second browser online. Reconnect and compare the scores. The [replay record](qa/README.md) shows the sequence numbers. |
| 1:20–2:10 | Sign in as a fan and pick a run range for the next over. Watch it lock on the first delivery, then check the points and leaderboard. |
| 2:10–3:00 | Ask “Who is the top scorer?” Compare the answer with the cited over. Ask for the ball speed. The simulator doesn't record it, so the app should decline. |
| 3:00–4:00 | Open the [benchmark results](benchmarks/README.md). Show where the ten disconnected clients rejoined. Use the [architecture diagram](diagrams/Architecture.png) to explain why the scoreboard keeps moving while commentary is queued. |

Use the [chat and queue test](qa/evidence/remaining.json) to demonstrate retries without posting to the public chat. Run admin scenarios and load tests only in a disposable environment.
