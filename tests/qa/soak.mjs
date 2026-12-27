import "dotenv/config";
import fs from "node:fs";
import WebSocket from "ws";
import postgres from "postgres";
import { Redis } from "ioredis";
import { setTimeout as wait } from "node:timers/promises";
const sql = postgres(process.env.DATABASE_URL),
  redis = new Redis(process.env.REDIS_URL);
const base = process.env.TEST_URL + "/api/",
  head = async () => (await (await fetch(base + "matches")).json())[0].seq;
const start = await head(),
  begin = Date.now(),
  samples = [],
  balls = [],
  errors = [];
const ws = new WebSocket(
  base.replace("http", "ws").replace("api/", "ws?matchId=demo&since=" + start),
);
ws.on("message", (r) => {
  let b = JSON.parse(r);
  if (b.type === "ball")
    balls.push([b.seq, b.createdAt, Date.now() - Date.parse(b.createdAt)]);
});
ws.on("error", (e) => errors.push(e.name));
const file = "soak.json";
for (let i = 0; i <= 90; i++) {
  await wait(Math.max(0, begin + 10000 * i - Date.now()));
  const now = performance.now(),
    seq = await head(),
    api = performance.now() - now;
  const t = performance.now(),
    [data] =
      await sql`select (select count(*) from pg_stat_activity where datname=current_database()) connections,(select count(*) from event_outbox where published_at is null) unpublished,(select count(*) from balls left join commentaries on seq=ball_seq where text is null) backlog`;
  const db = performance.now() - t,
    r = performance.now();
  await redis.ping();
  samples.push({
    ms: Date.now() - begin,
    seq,
    api,
    db,
    redis: performance.now() - r,
    subs: (await redis.pubsub("NUMSUB", "demo"))[1],
    ...data,
  });
  fs.writeFileSync(
    file,
    JSON.stringify({ start, begin, samples, balls, errors }),
  );
}
ws.close();
await sql.end();
redis.disconnect();
