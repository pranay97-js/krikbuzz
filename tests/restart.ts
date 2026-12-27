import WebSocket from "ws";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
const head = async () =>
  (await (await fetch("http://127.0.0.1:4000/api/matches")).json())[0].seq;
const boot = async () => {
  const p = spawn(process.execPath, ["--import", "tsx", "apps/api/server.ts"], {
    env: { ...process.env, PORT: "4099" },
    windowsHide: true,
    stdio: "inherit",
  });
  for (let i = 0; i < 50; i++) {
    await wait(200);
    if (p.exitCode !== null) throw Error("Test hub stopped");
    if (
      await fetch("http://127.0.0.1:4099/api/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      return p;
  }
  p.kill();
  throw Error("Test hub startup timeout");
};
let proc = await boot();
try {
  const start = await head(),
    seen: number[] = [];
  async function read(n: number) {
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(
        "ws://127.0.0.1:4099/ws?matchId=demo&since=" + (seen.at(-1) ?? start),
      );
      const timer = setTimeout(() => {
        socket.terminate();
        reject(Error("timeout"));
      }, 20000);
      socket.on("error", reject);
      socket.on("message", (raw) => {
        const d = JSON.parse(raw.toString());
        if (d.type !== "ball" || seen.length >= n) return;
        seen.push(d.seq);
        if (seen.length === n) {
          clearTimeout(timer);
          socket.close();
          resolve();
        }
      });
    });
  }
  await read(1);
  const exit = once(proc, "exit");
  proc.kill();
  await exit;
  await wait(6500);
  const high = await head();
  assert(high > start + 1);
  proc = await boot();
  await read(high - start + 3);
  assert.deepEqual(
    seen,
    Array.from({ length: seen.length }, (_, i) => start + 1 + i),
  );
  const result = { start, high, seen, date: new Date() };
  console.log(result);
  writeFileSync(
    process.env.RESTART_REPORT || "docs/benchmarks/restart.json",
    JSON.stringify(result, null, 2),
  );
} finally {
  proc.kill();
}
