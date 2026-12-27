import "dotenv/config";
import { it, expect, beforeAll } from "vitest";
import WebSocket from "ws";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { createHmac } from "node:crypto";
import { answer, refusal } from "../../packages/shared/answers";
import { upcoming, points, type Ball } from "../../packages/cricket-engine";
const host = process.env.TEST_URL || "http://127.0.0.1:4000",
  base = "/api/matches/demo/";
async function call(path: string, data?: object, token = "") {
  const r = await fetch(host + (path.startsWith("/") ? path : base + path), {
    method: data ? "POST" : "GET",
    headers: {
      ...(data ? { "content-type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(data),
  });
  return { status: r.status, data: await r.json() };
}
const fan = {
  email: crypto.randomUUID() + "@example.test",
  name: "Test Fan",
  password: crypto.randomUUID(),
  role: "admin",
};
let token = "",
  admin = "";
beforeAll(async () => {
  const r = await call("/api/auth/signup", fan);
  expect(r.data.user.role).toBe("fan");
  token = r.data.token;
  if (process.env.ADMIN_EMAIL)
    admin = (
      await call("/api/auth/login", {
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
      })
    ).data.token;
});
it("health, match, validation", async () => {
  expect((await call("/api/health")).data).toEqual({ status: "ok" });
  expect((await call("/api/matches")).data[0].id).toBe("demo");
  expect((await call("balls?since=-1")).status).toBe(400);
  expect((await call("/api/matches/bad/balls")).status).toBe(404);
});
it("identity and role enforcement", async () => {
  expect(
    (await call("/api/auth/signup", { ...fan, email: fan.email.toUpperCase() }))
      .status,
  ).toBe(409);
  expect((await call("/api/auth/login", fan)).status).toBe(200);
  expect(
    (await call("/api/auth/login", { ...fan, password: "incorrect" })).status,
  ).toBe(401);
  expect((await call("simulate", {})).status).toBe(401);
  expect((await call("simulate", {}, token)).status).toBe(403);
  expect((await call("simulate", { action: "commentary" }, token)).status).toBe(
    403,
  );
  const head =
    token.split(".")[0] +
    "." +
    Buffer.from(JSON.stringify({ exp: 1 })).toString("base64url");
  const expired =
    head +
    "." +
    createHmac("sha256", process.env.JWT_SECRET!)
      .update(head)
      .digest("base64url");
  expect((await call("simulate", {}, expired)).status).toBe(401);
});
it.each(["INVALID_CURSOR", "READ_ONLY"])(
  "reports %s without a cursor",
  async (code) => {
    const since =
      code === "INVALID_CURSOR"
        ? 2147483647
        : (await call("snapshot")).data.seq;
    const ws = new WebSocket(
      host.replace("http", "ws") + "/ws?matchId=demo&since=" + since,
    );
    const errors: unknown[] = [];
    ws.on("message", (raw) => {
      const event = JSON.parse(raw.toString());
      if (event.type === "error") errors.push(event);
      if (event.type === "match_snapshot" && code === "READ_ONLY")
        ws.send("write");
    });
    try {
      const [close] = await once(ws, "close", {
        signal: AbortSignal.timeout(4000),
      });
      expect(close).toBe(1008);
      expect(errors).toEqual([
        {
          type: "error",
          code,
          recoverable: false,
          message: expect.any(String),
        },
      ]);
    } finally {
      ws.terminate();
    }
  },
);
it.skipIf(!process.env.ADMIN_EMAIL)(
  "exposes bounded commentary telemetry to admins only",
  async () => {
    expect((await call("ops", undefined, token)).status).toBe(403);
    const r = await call("ops", undefined, admin);
    expect(r.status).toBe(200);
    const queue = r.data.commentary;
    expect(queue.capacity).toBe(16);
    expect(queue.depth).toBeLessThanOrEqual(queue.capacity);
    expect(queue.oldestMs).toBeGreaterThanOrEqual(0);
    expect(queue.overflow).toBeGreaterThanOrEqual(0);
    if (!process.env.AI_KEY)
      expect(
        (await call("simulate", { action: "commentary" }, admin)).status,
      ).toBe(503);
  },
);
it("Q&A matches persisted innings and refuses invention", async () => {
  const q = "Who is the top scorer?",
    r = (await call("ask", { question: q })).data;
  const balls = (await call("balls?since=0")).data.balls.filter(
    (b: Ball) =>
      b.cycle === r.evidence.cycle &&
      b.innings === r.evidence.innings &&
      b.seq <= r.evidence.seq,
  );
  expect(r.answer).toContain(answer(q, balls));
  expect(
    (await call("ask", { question: "What is tomorrow’s weather?" })).data
      .answer,
  ).toBe(refusal);
});
it("chat 422, rolling sixth 429 and no rejected rows", async () => {
  const text = "idiot " + crypto.randomUUID();
  for (let i = 1; i <= 6; i++)
    expect((await call("chat", { text }, token)).status).toBe(
      i === 6 ? 429 : 422,
    );
  expect(JSON.stringify((await call("chat")).data)).not.toContain(text);
});
it.skipIf(!process.env.ADMIN_EMAIL)(
  "transactional picks and admin scenario",
  async () => {
    expect(admin).toBeTruthy();
    const advance = async (t: string) => {
      const r = await call("simulate", { action: "scenario", token: t }, admin);
      expect(r.status).toBe(200);
      return r.data as Ball;
    };
    let d = await advance("1");
    if (!upcoming(d.score)) {
      for (let i = 0; i < 8 && !upcoming(d.score); i++) d = await advance("1");
    }
    const p = { ...upcoming(d.score), bucket: "6-10", cycle: d.cycle };
    expect(
      (await call("predictions", { ...p, bucket: "7" }, token)).status,
    ).toBe(400);
    const attempts = await Promise.all(
      Array.from({ length: 8 }, () => call("predictions", p, token)),
    );
    expect(attempts.filter((r) => r.status === 200)).toHaveLength(1);
    expect(attempts.filter((r) => r.status === 409)).toHaveLength(7);
    for (let i = 0; i < 7 && !d.overEnd && !d.score.end; i++)
      d = await advance("0");
    d = await advance("Wd");
    expect(d.delivery).toBe(1);
    expect((await call("predictions", p, token)).status).toBe(409);
    for (let i = 0; i < 6; i++) d = await advance("1");
    const settled = (await call("predictions", undefined, token)).data[0];
    expect(settled.status).toBe("settled");
    expect(settled.points).toBe(points(settled.actual_runs, p.bucket));
    expect(
      (await call("leaderboard")).data.some((r: any) => r.name === fan.name),
    ).toBe(true);
  },
  20000,
);
it("interrupted replay, exact ordering and resumed live", async () => {
  const high = (await call("snapshot")).data.seq;
  const got: number[] = [];
  async function read(n: number) {
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(
        host.replace("http", "ws") +
          "/ws?matchId=demo&since=" +
          (got.at(-1) ?? Math.max(0, high - 12)),
      );
      ws.on("error", reject);
      ws.on("message", (raw) => {
        const b = JSON.parse(raw.toString());
        if (b.type === "ball" && got.length < n) {
          got.push(b.seq);
          if (got.length === n) {
            ws.terminate();
            resolve();
          }
        }
      });
    });
  }
  await read(3);
  await sleep(3100);
  await read(15);
  expect(got).toEqual(
    Array.from({ length: 15 }, (_, i) => Math.max(0, high - 12) + 1 + i),
  );
}, 20000);
it("persisted sequence, completed cycles, correlated commentary and three highlights", async () => {
  const values: Ball[] = (await call("balls?since=0")).data.balls;
  for (const [i, d] of values.entries()) {
    expect(d.seq).toBe(i + 1);
    if (i && values[i - 1].cycle !== d.cycle) {
      expect(d.innings).toBe(1);
      expect(d.over).toBe(1);
    }
  }
  const snap = (await call("snapshot")).data;
  for (const summary of snap.summaries)
    expect(summary.highlights).toHaveLength(3);
  if (snap.balls.length > 10)
    expect(snap.balls.some((b: Ball) => b.provider && b.commentary)).toBe(true);
});
it.skipIf(!!process.env.AI_KEY)(
  "holds valid chat while the AI provider is unavailable",
  async () => {
    const guest = await call("/api/auth/signup", {
      ...fan,
      email: crypto.randomUUID() + "@example.test",
    });
    const text = "Good over " + crypto.randomUUID();
    expect((await call("chat", { text }, guest.data.token)).status).toBe(503);
    expect(JSON.stringify((await call("chat")).data)).not.toContain(text);
  },
  9000,
);
it.skipIf(!process.env.AI_KEY)(
  "provider-approved chat persists and broadcasts",
  async () => {
    const guest = await call("/api/auth/signup", {
      ...fan,
      email: crypto.randomUUID() + "@example.test",
    });
    const text = "Great batting today!";
    const ws = new WebSocket(
      host.replace("http", "ws") +
        "/ws?matchId=demo&since=" +
        (await call("snapshot")).data.seq,
    );
    try {
      await new Promise((resolve) => ws.once("open", resolve));
      const seen = new Promise((resolve) =>
        ws.on("message", (raw) => {
          const e = JSON.parse(raw.toString());
          if (e.type === "chat" && e.text === text) resolve(e.id);
        }),
      );
      const id = crypto.randomUUID();
      const r = await call("chat", { text, id }, guest.data.token);
      expect(r.status).toBe(200);
      expect(await seen).toBe(r.data.id);
      expect(r.data.id).toBe(id);
      expect(await call("chat", { text, id }, guest.data.token)).toEqual(r);
      expect(
        (await call("chat", { text: text + "!", id }, guest.data.token)).status,
      ).toBe(409);
      expect((await call("chat", { text, id }, token)).status).toBe(409);
      expect(
        (await call("chat")).data.filter(
          (m: { id: string }) => m.id === r.data.id,
        ),
      ).toHaveLength(1);
    } finally {
      ws.terminate();
    }
  },
  12000,
);
