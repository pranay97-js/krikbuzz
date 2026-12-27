import "dotenv/config";
import WebSocket from "ws";
import postgres from "postgres";
import { isDeepStrictEqual as equal } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { writeFileSync } from "node:fs";
const bases = process.env.HUBS.split(",");
if (
  !/^http:\/\/127.0.0.1:45\d\d$/.test(bases[0]) ||
  !process.env.DATABASE_URL.includes(":5558/")
)
  throw Error("isolated normal lab only");
const sql = postgres(process.env.DATABASE_URL);
const start = Date.now(),
  rows = [],
  recovery = [];
async function head() {
  return (await sql`select latest_seq n from matches where id='demo'`)[0].n;
}
async function until(test, timeout = 20000) {
  const end = Date.now() + timeout;
  while (!test()) {
    if (Date.now() > end) throw Error("timeout");
    await wait(8);
  }
}
function connect(p, hub) {
  const ws = (p.ws = new WebSocket(
    bases[hub % 2].replace("http", "ws") + "/ws?matchId=demo&since=" + p.seq,
  ));
  p.ready = false;
  p.opened = Date.now();
  p.elapsed = null;
  ws.on("error", () => p.errors++);
  ws.on("message", (raw) => {
    const d = JSON.parse(raw.toString());
    if (d.type === "match_snapshot") {
      p.high = d.seq;
      p.snapshot = d.score;
      p.ready = true;
      if (p.seq === p.high) p.elapsed = Date.now() - p.opened;
      return;
    }
    if (d.type !== "ball") return;
    if (d.seq <= p.seq) p.dups++;
    if (d.seq !== p.seq + 1) p.order++;
    if (d.seq === p.high) {
      p.elapsed = Date.now() - p.opened;
      if (!equal(d.score, p.snapshot)) p.errors++;
    }
    p.seq = d.seq;
    p.seen.set(d.seq, { d, ms: Date.now() - Date.parse(d.createdAt) });
  });
}
async function group(size, count) {
  const cursor = await head(),
    fans = Array.from({ length: size }, (_, i) => {
      const p = {
        i,
        seq: cursor,
        errors: 0,
        dups: 0,
        order: 0,
        seen: new Map(),
      };
      connect(p, i);
      return p;
    });
  await until(() => fans.every((p) => p.ready));
  const first = (await head()) + 1,
    end = first + count - 1;
  await until(() => fans.every((p) => p.seq >= end), count * 3100 + 8000);
  const connected = fans.filter((p) => p.ws.readyState === 1).length;
  const truth =
    await sql`select data from balls where seq between ${first} and ${end} order by seq`;
  let missing = 0,
    wrong = 0;
  const times = [],
    raw = [];
  for (const { data: b } of truth) {
    const ms = [];
    for (const p of fans) {
      const event = p.seen.get(b.seq);
      if (!event) {
        missing++;
        continue;
      }
      if (
        !equal(event.d, b) ||
        b.matchId !== "demo" ||
        b.type !== "ball" ||
        !Number.isInteger(b.seq)
      )
        wrong++;
      times.push(event.ms);
      ms.push(event.ms);
    }
    raw.push({ seq: b.seq, createdAt: b.createdAt, ms });
  }
  times.sort((a, b) => a - b);
  const q = (x) => times[Math.ceil(x * times.length) - 1];
  const row = {
    size,
    connected,
    disconnected: size - connected,
    expected: size * count,
    received: times.length,
    missing,
    wrong,
    duplicate: fans.reduce((a, p) => a + p.dups, 0),
    outOfOrder: fans.reduce((a, p) => a + p.order, 0),
    errors: fans.reduce((a, p) => a + p.errors, 0),
    min: times[0],
    mean: times.reduce((a, b) => a + b, 0) / times.length,
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    max: times.at(-1),
    under1000:
      (100 * times.filter((v) => v >= 0 && v < 1000).length) / times.length,
  };
  console.log(row);
  rows.push({ ...row, raw });
  return fans;
}
const mode = process.argv[2] || "full";
if (mode === "full")
  for (const n of [1, 5, 10, 25, 50]) {
    const fans = await group(n, n === 50 ? 30 : 4);
    fans.forEach((p) => p.ws.terminate());
  }
else {
  const fans = await group(10, 10);
  const ref = fans[9];
  await Promise.all(
    fans.slice(0, 9).map(async (p, i) => {
      const cursor = p.seq;
      const then = Date.now();
      p.ws.terminate();
      if (i === 0) await until(() => ref.seq >= cursor + 5);
      else await wait(i < 5 ? 30000 : 60000);
      connect(p, i + 1);
      await until(() => p.ready && p.elapsed !== null && p.seq >= p.high + 1);
      const truth =
        await sql`select data from balls where seq>${cursor} and seq<=${p.seq} order by seq`;
      recovery.push({
        client: i,
        cursor,
        offline: p.opened - then,
        missed: p.high - cursor,
        recoveryMs: p.elapsed,
        through: p.seq,
        wrong: truth.filter(({ data: b }) => !equal(p.seen.get(b.seq)?.d, b))
          .length,
        dups: p.dups,
        order: p.order,
        errors: p.errors,
      });
    }),
  );
  fans.forEach((p) => p.ws.terminate());
}
await sql.end();
writeFileSync(
  mode + ".json",
  JSON.stringify({ start, duration: Date.now() - start, rows, recovery }),
);
if (
  rows.some(
    (r) =>
      r.under1000 !== 100 ||
      r.received !== r.expected ||
      r.wrong + r.duplicate + r.errors + r.outOfOrder + r.disconnected,
  ) ||
  recovery.some((r) => r.wrong + r.dups + r.order + r.errors)
)
  process.exitCode = 1;
