import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import postgres from "postgres";
import { Queue } from "bullmq";
import WebSocket from "ws";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const { DATABASE_URL, REDIS_URL, ADMIN_EMAIL, ADMIN_PASSWORD, BROWSER_EXE } =
  process.env;
if (
  !DATABASE_URL.includes("127.0.0.1:5559/") ||
  !REDIS_URL.includes("127.0.0.1:6559") ||
  process.env.AI_KEY
)
  throw Error("Isolated lab only");
const sql = postgres(DATABASE_URL),
  q = new Queue("stadium-commentary", { connection: { url: REDIS_URL } });
const browser = await chromium.launch({
  channel: "chromium",
  executablePath: BROWSER_EXE,
});
const page = await browser.newPage({ baseURL: "http://127.0.0.1:4571" }),
  report = {};
const api = async (path, token, body, status = 200) => {
  const r = await fetch(
    "http://127.0.0.1:4511/api/" +
      (path.startsWith("auth/") ? "" : "matches/demo/") +
      path,
    {
      method: body ? "POST" : "GET",
      headers: {
        ...(token ? { authorization: "Bearer " + token } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: JSON.stringify(body),
    },
  );
  expect(r.status, path).toBe(status);
  return r.json();
};
try {
  const admin = (
    await api("auth/login", null, {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    })
  ).token;
  const ops = () => api("ops", admin);
  for (const code of ["INVALID_CURSOR", "READ_ONLY"]) {
    const since =
      code === "INVALID_CURSOR" ? 2147483647 : (await ops()).latest_seq;
    const ws = new WebSocket(
      "ws://127.0.0.1:4510/ws?matchId=demo&since=" + since,
    );
    let event;
    ws.on("message", (raw) => {
      const d = JSON.parse(raw.toString());
      if (d.type === "match_snapshot" && code === "READ_ONLY") ws.send("write");
      if (d.type === "error") event = d;
    });
    const [close] = await once(ws, "close", {
      signal: AbortSignal.timeout(8000),
    });
    expect(close).toBe(1008);
    expect(event.code).toBe(code);
    expect(event.seq).toBeUndefined();
    report[code] = close;
  }
  const signup = await page.request.post("/api/auth/signup", {
    data: {
      name: "Replay Fan",
      email: crypto.randomUUID() + "@example.test",
      password: crypto.randomUUID(),
    },
  });
  expect(signup.ok()).toBe(true);
  const fan = (await signup.json()).token;
  await api("simulate", fan, { action: "commentary" }, 403);
  const ids = [],
    text = "Lovely drive " + Date.now();
  let received = 0;
  page.on("websocket", (s) =>
    s.on("framereceived", (f) => {
      const d = JSON.parse(String(f.payload));
      if (d.type === "chat" && d.text === text) received++;
    }),
  );
  await page.goto("/chat");
  await expect(page.locator("header [role=status]")).toHaveText(
    /Live|Back live/,
    { timeout: 15000 },
  );
  await page.route("**/api/matches/demo/chat", async (r) => {
    if (r.request().method() !== "POST") return r.continue();
    const response = await r.fetch();
    ids.push(r.request().postDataJSON().id);
    if (ids.length === 1) return r.abort("failed");
    return r.fulfill({ response });
  });
  await page.getByLabel("Message", { exact: true }).fill(text);
  const send = () =>
    page.getByRole("button", { name: "Send", exact: true }).click();
  await send();
  await expect(page.getByText(/Send unconfirmed/)).toBeVisible();
  await send();
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("");
  expect(ids).toEqual([ids[0], ids[0]]);
  const id = ids[0];
  await api("chat", fan, { text, id });
  await api("chat", fan, { text: text + "!", id }, 409);
  await api("chat", admin, { text, id }, 409);
  const [row] =
    await sql`select (select count(*)::int from chat_messages where id=${id}) messages,(select count(*)::int from event_outbox where event_type='chat' and payload->>'id'=${id}) broadcasts`;
  expect(row).toEqual({ messages: 1, broadcasts: 1 });
  await expect.poll(() => received).toBe(1);
  report.chat = { ...row, received, posts: ids.length, conflicts: 2 };
  await q.pause();
  try {
    const start = await ops();
    for (let i = 0; i < 23; i++)
      await api("simulate", admin, { action: "scenario", token: "1" });
    await expect
      .poll(async () => (await ops()).commentary.overflow, { timeout: 8000 })
      .toBeGreaterThanOrEqual(start.commentary.overflow + 7);
    const end = await ops();
    report.blocked = end.commentary;
    expect(end.commentary.depth).toBe(16);
    expect(end.commentary.oldestMs).toBeGreaterThan(0);
    await api(
      "simulate",
      admin,
      { action: "regenerate", seq: end.latest_seq },
      503,
    );
    const now = Date.now();
    await api("chat", fan, { text: "Good over" });
    const a = await api("ask", fan, { question: "What is the current score?" });
    expect(a.answer).toContain("/");
    report.chatAndAskMs = Date.now() - now;
    await q.resume();
    await expect
      .poll(async () => (await ops()).commentary.depth, { timeout: 16000 })
      .toBe(0);
    const [count] =
      await sql`select count(*)::int total,count(distinct ball_seq)::int unique_lines,count(*)filter(where provider='fallback')::int local_lines,max(ball_seq)filter(where provider='fallback') last_local from commentaries where ball_seq>${start.latest_seq} and ball_seq<=${end.latest_seq}`;
    report.lines = count;
    expect(count.total).toBe(end.latest_seq - start.latest_seq);
    expect(count.unique_lines).toBe(count.total);
    expect(count.local_lines).toBeGreaterThanOrEqual(7);
    await api("simulate", admin, {
      action: "regenerate",
      seq: count.last_local,
    });
    await expect
      .poll(
        async () =>
          (
            await sql`select provider from commentaries where ball_seq=${count.last_local}`
          )[0].provider,
      )
      .toBe("gemini");
    report.fixtureRecovered = true;
  } finally {
    await q.resume();
  }
  report.pass = true;
} finally {
  await browser.close();
  await sql.end();
  await q.close();
  console.log(report);
  writeFileSync("remaining.json", JSON.stringify(report, null, 2));
}
