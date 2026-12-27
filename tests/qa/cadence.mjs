import "dotenv/config";
import { writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import postgres from "postgres";
if (!process.env.DATABASE_URL.includes("127.0.0.1:5559/"))
  throw Error("QA lab only");
const db = postgres(process.env.DATABASE_URL);
const host = "http://127.0.0.1:4510/api/";
const credentials = {
  email: process.env.ADMIN_EMAIL,
  password: process.env.ADMIN_PASSWORD,
};
const res = await fetch(host + "auth/login", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(credentials),
});
assert.equal(res.status, 200);
const token = (await res.json()).token;
const ops = async (port) => {
  const r = await fetch("http://127.0.0.1:" + port + "/api/matches/demo/ops", {
    headers: { Authorization: "Bearer " + token },
  });
  assert.equal(r.status, 200);
  return (await r.json()).lateTicks;
};
const counts = () => Promise.all([4510, 4511].map(ops));
try {
  const before = await counts();
  let head, interval;
  await db.begin(async (tx) => {
    const [m] =
      await tx`select latest_seq,interval_ms from matches where id='demo' for update`;
    head = m.latest_seq;
    interval = m.interval_ms;
    await wait(2.5 * interval);
  });
  const release = Date.now();
  await wait(3.5 * interval);
  const events =
    await db`select seq,data->>'createdAt' as t from balls where seq>${head} order by seq`;
  const gaps = events
    .slice(1)
    .map((d, i) => Date.parse(d.t) - Date.parse(events[i].t));
  const after = await counts();
  const result = {
    interval,
    head,
    before,
    after,
    firstDelay: Date.parse(events[0].t) - release,
    gaps,
    events,
  };
  console.log(result);
  assert.ok(events.length >= 3);
  assert.ok(result.firstDelay < interval);
  assert.ok(events.every((x, i) => x.seq === head + i + 1));
  assert.ok(gaps.every((x) => x >= interval * 0.89 && x < interval * 1.4));
  assert.equal(after[0] + after[1] - before[0] - before[1], 1);
  writeFileSync("cadence-test.json", JSON.stringify(result, null, 2));
} finally {
  await db.end();
}
