import { chromium, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parse } from "dotenv";
const port = Number(process.argv[2]);
if (![4173, 5673].includes(port)) throw Error("Local test ports only");
const baseURL = "http://127.0.0.1:" + port;
const browser = await chromium.launch({
  channel: "chromium",
  executablePath: process.env.BROWSER_EXE,
});
const ctx = await browser.newContext({ baseURL });
const page = await ctx.newPage();
const report = { port, errors: [], seq: [] };
page.on("pageerror", (e) => report.errors.push(e.name));
page.on("websocket", (s) =>
  s.on("framereceived", (f) => {
    const d = JSON.parse(String(f.payload));
    if (d.type === "ball") report.seq.push(d.seq);
  }),
);
try {
  const get = async (url) => {
    const r = await ctx.request.get(url);
    expect(r.status()).toBe(200);
    return r.json();
  };
  expect((await get("/api/health")).status).toBe("ok");
  expect(await get("/api/auth/session")).toBe(null);
  const start = (await get("/api/matches"))[0].seq;
  await page.goto("/");
  await expect(page.locator("header [role=status]")).toHaveText(
    /Live|Back live/,
    { timeout: 15000 },
  );
  const asset = await page
    .locator("script[type=module][src]")
    .first()
    .getAttribute("src");
  report.asset = asset;
  const bytes = await (await ctx.request.get(asset)).body();
  report.sha256 = createHash("sha256").update(bytes).digest("hex");
  if (port === 4173)
    expect(bytes.equals(readFileSync("apps/web/dist" + asset))).toBe(true);
  await expect
    .poll(() => report.seq.length, { timeout: 20000 })
    .toBeGreaterThanOrEqual(4);
  const history = (await get("/api/matches/demo/balls?since=" + start)).balls;
  expect(history.every((b, i) => b.seq === start + i + 1)).toBe(true);
  expect(report.seq.every((n, i) => !i || n === report.seq[i - 1] + 1)).toBe(
    true,
  );
  report.history = history.length;
  await page.goto("/scorecard");
  await page.locator(".center table").first().waitFor({ timeout: 12000 });
  await page.reload();
  await page.locator(".center table").first().waitFor({ timeout: 12000 });
  report.scorecardReload = true;
  await page.goto("/ask");
  const ask = async (question) => {
    await page.getByLabel("Question", { exact: true }).fill(question);
    const res = page.waitForResponse((r) =>
      r.url().endsWith("/api/matches/demo/ask"),
    );
    await page.getByRole("button", { name: "Ask question" }).click();
    const body = await (await res).json();
    await expect(page.locator(".answer").first()).toContainText(body.answer);
    return body;
  };
  const score = await ask("What is the current score?");
  const saved = (
    await get("/api/matches/demo/balls?since=" + (score.evidence.seq - 1))
  ).balls[0];
  expect(score.answer).toContain(
    saved.score.runs +
      "/" +
      saved.score.wickets +
      " after " +
      saved.score.overs,
  );
  report.groundedAt = saved.seq;
  const unsupported = await ask("What was the speed of the ball?");
  expect(unsupported.answer).toContain("can't determine");
  report.refusal = true;
  if (port === 4173) {
    const env = parse(readFileSync(".env"));
    const response = await ctx.request.post("/api/auth/login", {
      data: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
    });
    expect(response.ok()).toBe(true);
    const ops = await get("/api/matches/demo/ops");
    expect(ops.redis).toBe("ready");
    expect(ops.tickDelayMs).toBeGreaterThanOrEqual(0);
    report.workerStatus = {
      redis: ops.redis,
      provider: ops.integrations.ai,
      backgroundPush: ops.integrations.backgroundPush,
      waiting: ops.queue.waiting,
    };
    await page.goto("/admin");
    await expect(page.locator(".center")).toContainText("Last tick delay", {
      timeout: 12000,
    });
    const startWake = page.getByRole("button", {
      name: "Keep screen awake for 30 minutes",
    });
    const stopWake = page.getByRole("button", {
      name: "Stop keeping screen awake",
    });
    await expect(startWake).toBeVisible();
    await startWake.click();
    await expect(
      page.getByText("Screen awake while this tab is visible."),
    ).toBeVisible();
    await page.locator("header .logo").click();
    await page.getByLabel("Admin", { exact: true }).click();
    await expect(stopWake).toBeVisible();
    await stopWake.click();
    await expect(startWake).toBeVisible();
    report.wakeLock = true;
  }
  expect(report.errors).toEqual([]);
  report.pass = true;
} finally {
  console.log(report);
  writeFileSync(
    ".local/verified-" + port + ".json",
    JSON.stringify(report, null, 2),
  );
  await browser.close();
}
