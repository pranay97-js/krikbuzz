// Start the isolated worker with QA_SIX=1 before running this test.
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { strict as assert } from "node:assert";
import postgres from "postgres";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
const env = process.env;
assert(
  env.DATABASE_URL.includes("127.0.0.1:5559/") &&
    env.REDIS_URL.includes("127.0.0.1:6559") &&
    !env.AI_KEY &&
    env.QA_SIX === "1",
);
const sql = postgres(env.DATABASE_URL),
  q = new Queue("stadium-commentary", { connection: { url: env.REDIS_URL } }),
  redis = new Redis(env.REDIS_URL);
let token;
async function call(path, body) {
  const r = await fetch("http://127.0.0.1:4510/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  });
  assert.equal(r.status, 200);
  return r.json();
}
try {
  token = (
    await call("auth/login", {
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
    })
  ).token;
  const ops = () => call("matches/demo/ops");
  const simulate = (action) => call("matches/demo/simulate", { action });
  assert.equal((await ops()).commentaryMode, "on demand");
  await q.pause();
  let until;
  try {
    await simulate("advance");
    ({ until } = await simulate("commentary"));
    assert((await redis.ttl("commentaryUntil")) <= 60);
    for (let i = 0; i < 8; i++) await simulate("advance");
  } finally {
    await q.resume();
  }
  const start = Date.now();
  let rows;
  do {
    await sleep(100);
    rows =
      await sql`select c.ball_seq seq,c.provider,(select count(*)::int from event_outbox e where e.event_type='commentary' and e.sequence=c.ball_seq) events from commentaries c where c.ball_seq between ${until - 6} and ${until + 2} order by c.ball_seq`;
  } while (rows.length < 9 && Date.now() - start < 20000);
  const jobs = (await q.getCompleted(0, 50)).filter(
    (j) => j.data.seq === until - 5,
  );
  const evidence = {
    provider: "local fixture",
    until,
    rows,
    firstMs: jobs[0]?.finishedOn - jobs[0]?.processedOn,
    attempts: jobs[0]?.attemptsMade,
  };
  console.log(evidence);
  writeFileSync("window.json", JSON.stringify(evidence, null, 2));
  assert.equal(rows.length, 9);
  assert.equal(evidence.attempts, 1);
  assert(evidence.firstMs >= 5600);
  assert(
    rows.every(
      (r, i) =>
        r.events === 1 &&
        r.provider === (i >= 1 && i <= 6 ? "gemini" : "fallback"),
    ),
  );
} finally {
  await sql.end();
  await q.close();
  redis.disconnect();
}
