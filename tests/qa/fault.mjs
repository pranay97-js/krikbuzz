import "dotenv/config";
import WebSocket from "ws";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFileSync, existsSync } from "node:fs";
import { Redis } from "ioredis";
import postgres from "postgres";
if (
  !process.env.DATABASE_URL.includes("127.0.0.1:5559/") ||
  !process.env.REDIS_URL.endsWith(":6559")
)
  throw Error("QA lab only");
const sql = postgres(process.env.DATABASE_URL);
const start = Date.now(),
  head = (await sql`select latest_seq from matches`)[0].latest_seq;
let closing = false;
const clients = [0, 1].map((i) => {
  const c = { i, seq: head, gaps: 0, values: [], closes: 0, opens: 0 };
  function connect() {
    const socket = (c.ws = new WebSocket(
      "ws://127.0.0.1:" + (4510 + i) + "/ws?matchId=demo&since=" + c.seq,
    ));
    socket.on("open", () => c.opens++);
    socket.on("message", (raw) => {
      const d = JSON.parse(raw);
      if (d.type === "ball") {
        if (d.seq !== c.seq + 1) c.gaps++;
        c.seq = d.seq;
        c.values.push([d.seq, Date.now() - start, d.score.runs]);
      }
    });
    socket.on("error", () => {});
    socket.on("close", () => {
      c.closes++;
      if (!closing) setTimeout(connect, 500);
    });
  }
  connect();
  return c;
});
writeFileSync("observing", "started");
for (let i = 0; i < 120 && !existsSync("restored"); i++) await sleep(1000);
await sleep(7000);
const redis = new Redis(process.env.REDIS_URL);
const [last] = await sql`select data from balls order by seq desc limit 1`;
await redis.publish("demo", JSON.stringify(last.data));
await redis.publish("demo", JSON.stringify(last.data));
await sleep(3000);
const [state] =
  await sql`select latest_seq,(select count(*)::int from event_outbox where published_at is null) pending,(select count(*)::int from balls left join commentaries on seq=ball_seq where text is null and balls.created_at<now()-interval '5 seconds') backlog from matches`;
closing = true;
const result = {
  duration: Date.now() - start,
  head,
  state,
  subs: (await redis.pubsub("NUMSUB", "demo"))[1],
  clients: clients.map(({ ws, ...x }) => x),
};
writeFileSync("fault.json", JSON.stringify(result));
for (const c of clients) c.ws.terminate();
redis.disconnect();
await sql.end();
