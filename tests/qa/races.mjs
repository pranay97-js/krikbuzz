import "dotenv/config";
import postgres from "postgres";
import WebSocket from "ws";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFileSync } from "node:fs";
if (!process.env.DATABASE_URL.includes("127.0.0.1:5559/"))
  throw Error("QA only");
const sql = postgres(process.env.DATABASE_URL);
const start = Date.now(),
  report = { races: [], cursor: 0 };
const request = (path, data, t, hub = 4510) =>
  fetch("http://127.0.0.1:" + hub + "/api/" + path, {
    method: data ? "POST" : "GET",
    headers: {
      ...(data ? { "content-type": "application/json" } : {}),
      ...(t ? { authorization: "Bearer " + t } : {}),
    },
    body: JSON.stringify(data),
  });
const json = async (...args) => {
  const res = await request(...args);
  assert.equal(res.status, 200);
  return res.json();
};
try {
  const { token: admin } = await json("auth/login", {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  const { token, user } = await json("auth/signup", {
    email: crypto.randomUUID() + "@example.test",
    password: crypto.randomUUID(),
    name: "Race fan",
  });
  assert.equal(await json("auth/session"), null);
  assert.deepEqual(await json("auth/session", undefined, token, 4511), user);
  report.session = true;
  const sim = (data) => json("matches/demo/simulate", data, admin);
  const ball = (token) => sim({ action: "scenario", token });
  for (let i = 0; i < 6; i++) {
    let b = await sim({ action: "reset" });
    while (!b.overEnd) b = await ball("0");
    const payload = { cycle: b.cycle, innings: 1, over: 2, bucket: "6-10" };
    const pick = () =>
      request("matches/demo/predictions", payload, token, 4511);
    let p, d;
    await sql.begin(async (t) => {
      await t`select 1 from matches where id='demo' for update`;
      if (i % 2) p = pick();
      else d = ball("Wd");
      await sleep(55);
      if (i % 2) d = ball("Wd");
      else p = pick();
      await sleep(55);
    });
    const first = await d,
      result = await p;
    assert.equal(first.delivery, 1);
    assert.equal(first.over, 2);
    assert.equal((await pick()).status, 409);
    assert.ok([200, 409].includes(result.status));
    const [row] =
      await sql`select count(*)::int n from predictions where cycle=${b.cycle} and user_id=${user.id}`;
    assert.equal(row.n, Number(result.status === 200));
    report.races.push({
      requestedFirst: i % 2 ? "pick" : "wide",
      status: result.status,
      stored: row.n,
    });
  }
  await new Promise((resolve, reject) => {
    const ws = new WebSocket("ws://127.0.0.1:4511/ws?matchId=demo&since=0");
    const timer = setTimeout(() => {
      ws.terminate();
      reject(Error("timeout"));
    }, 18000);
    ws.on("open", () => {
      ws.pause();
      setTimeout(() => ws.resume(), 3000);
    });
    ws.on("error", reject);
    ws.on("message", (raw) => {
      const d = JSON.parse(raw);
      if (d.type === "match_snapshot") report.high = d.seq;
      if (d.type !== "ball") return;
      assert.equal(d.seq, report.cursor + 1);
      report.cursor = d.seq;
      if (d.seq > report.high) {
        clearTimeout(timer);
        ws.terminate();
        resolve();
      }
    });
  });
  report.complete = true;
} finally {
  await sql.end();
  writeFileSync(
    "races.json",
    JSON.stringify({ ...report, duration: Date.now() - start }, null, 2),
  );
}
