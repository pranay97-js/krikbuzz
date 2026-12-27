import WebSocket from "ws";
import { writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import type { Ball } from "../packages/cricket-engine";
const urls = (process.env.HUBS || "http://127.0.0.1:4000").split(",");
const head = async () =>
  (await (await fetch(urls[0] + "/api/matches")).json())[0].seq as number;
const start = await head();
const clients = Array.from({ length: 50 }, (_, i) => ({
  i,
  last: start,
  ws: null as WebSocket | null,
  high: start,
  reconnecting: false,
  ready: false,
  ms: 0,
  seen: new Map<number, Ball>(),
  latency: new Map<number, number>(),
}));
let duplicate = 0,
  order = 0,
  errors = 0;
function connect(c: (typeof clients)[number], retry = false) {
  const then = Date.now();
  c.ready = false;
  c.reconnecting = retry;
  const ws = (c.ws = new WebSocket(
    urls[(c.i + Number(retry)) % urls.length].replace(/^http/, "ws") +
      "/ws?matchId=demo&since=" +
      c.last,
  ));
  ws.on("error", () => errors++);
  ws.on("message", (raw) => {
    const d = JSON.parse(raw.toString());
    if (d.type === "match_snapshot") {
      c.high = d.seq;
      c.ready = true;
      return;
    }
    if (d.type !== "ball") return;
    if (c.seen.has(d.seq)) duplicate++;
    if (d.seq !== c.last + 1) order++;
    c.seen.set(d.seq, d);
    c.last = d.seq;
    if (!c.reconnecting && d.seq > c.high)
      c.latency.set(d.seq, Date.now() - Date.parse(d.createdAt));
    if (c.reconnecting && d.seq >= c.high) {
      c.reconnecting = false;
      c.ms = Date.now() - then;
    }
  });
}
async function until(check: () => boolean, ms = 12000) {
  const deadline = Date.now() + ms;
  while (!check() && Date.now() < deadline) await wait(50);
  if (!check()) errors++;
}
clients.forEach((c) => connect(c));
await until(() => clients.every((c) => c.ready));
const first = (await head()) + 1;
console.log("50 clients subscribed. Measuring live balls from", first);
await until(() => clients.every((c) => c.last >= first + 29), 105000);
const subset = clients.slice(0, 10);
subset.forEach((c) => c.ws!.terminate());
const cursor = subset[0].last;
console.log("Disconnecting ten fans for 30 seconds at", cursor);
await wait(30000);
subset.forEach((c) => connect(c, true));
await until(() => subset.every((c) => c.ready && !c.reconnecting));
const end = (await head()) + 2;
await until(() => clients.every((c) => c.last >= end));
const truth: Ball[] = (
  await (await fetch(urls[0] + "/api/matches/demo/balls?since=" + start)).json()
).balls.filter((b: Ball) => b.seq <= end);
let missing = 0,
  mismatch = 0;
const samples: number[] = [];
const perDelivery = truth.map((b) => {
  const times: number[] = [];
  for (const c of clients) {
    const x = c.seen.get(b.seq);
    if (!x) missing++;
    else if (JSON.stringify(x.score) !== JSON.stringify(b.score)) mismatch++;
    const ms = c.latency.get(b.seq);
    if (ms !== undefined && b.seq >= first) {
      samples.push(ms);
      times.push(ms);
    }
  }
  return {
    seq: b.seq,
    live: times.length,
    max: times.length ? Math.max(...times) : null,
  };
});
samples.sort((a, b) => a - b);
const p = (percent: number) =>
  samples[Math.ceil((samples.length * percent) / 100) - 1];
const result = {
  date: new Date(),
  hubs: urls,
  clients: 50,
  connected: clients.filter((c) => c.ws?.readyState === 1).length,
  first,
  end,
  expected: 50 * (end - start),
  received: clients.reduce(
    (n, c) => n + [...c.seen.keys()].filter((k) => k <= end).length,
    0,
  ),
  missing,
  duplicate,
  order,
  mismatch,
  errors,
  disconnected: 10,
  offlineSeconds: 30,
  replayed: subset.map((c) => c.high - cursor),
  reconnectMs: subset.map((c) => c.ms),
  samples: samples.length,
  p50: p(50),
  p95: p(95),
  p99: p(99),
  max: p(100),
  fullLive: perDelivery.filter((r) => r.live === 50).length,
};
console.log(result);
writeFileSync(
  "docs/benchmarks/load.json",
  JSON.stringify({ ...result, perDelivery }, null, 2),
);
clients.forEach((c) => c.ws!.close());
if (
  missing ||
  duplicate ||
  order ||
  mismatch ||
  errors ||
  result.fullLive < 30 ||
  result.max >= 1000 ||
  result.expected !== result.received ||
  result.connected !== 50 ||
  samples[0] < 0
)
  process.exitCode = 1;
