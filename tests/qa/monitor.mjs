// This monitor reads the public feed without signing in or contacting an AI provider.
import { strict as assert } from "node:assert";
import { setTimeout as wait } from "node:timers/promises";
import WebSocket from "ws";
const [, , base, length] = process.argv;
const minutes = Number(length);
assert(
  /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base) &&
    Number.isInteger(minutes) &&
    minutes >= 1 &&
    minutes <= 120,
);
const head = async () => {
  const r = await fetch(base + "/api/matches", {
    signal: AbortSignal.timeout(5000),
  });
  assert(r.ok);
  return (await r.json()).find((m) => m.id === "demo").seq;
};
const start = await head(),
  begin = Date.now();
const report = {
  start,
  through: start,
  received: 0,
  largestGapMs: 0,
  slowestMs: 0,
  errors: 0,
};
let last;
const ws = new WebSocket(
  base.replace("http", "ws") + "/ws?matchId=demo&since=" + start,
);
ws.on("error", () => report.errors++);
ws.on("message", (raw) => {
  const d = JSON.parse(raw.toString());
  if (d.type === "error") report.errors++;
  if (d.type !== "ball") return;
  const created = Date.parse(d.createdAt);
  if (!Number.isFinite(created) || d.seq !== report.through + 1)
    report.errors++;
  if (last !== undefined)
    report.largestGapMs = Math.max(report.largestGapMs, created - last);
  last = created;
  report.slowestMs = Math.max(report.slowestMs, Date.now() - created);
  report.received++;
  report.through = d.seq;
});
try {
  for (let i = 1; i <= minutes; i++) {
    await wait(Math.max(0, begin + 60000 * i - Date.now()));
    console.log({ minute: i, ...report });
    if (ws.readyState !== WebSocket.OPEN) throw Error("Stream disconnected");
  }
  const end = await head();
  for (let i = 0; i < 20 && report.through < end; i++) await wait(50);
  assert(
    report.received >= Math.floor((minutes * 60000) / 3000) - 1 &&
      report.through >= end &&
      report.errors === 0 &&
      report.largestGapMs <= 3000 &&
      report.slowestMs < 1000,
    "Delivery count, cadence, sequence or latency exceeded limits",
  );
} finally {
  ws.terminate();
}
