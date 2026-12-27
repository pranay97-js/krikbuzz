import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const baseURL = "http://127.0.0.1:4571";
if (!process.env.DATABASE_URL.includes(":5559/")) throw Error("QA lab only");
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXE,
  channel: "chromium",
});
const start = Date.now(),
  checks = [],
  errors = [],
  ok = (x) => checks.push(x);
const page = async () => {
  const c = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
  });
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errors.push(e.name));
  return p;
};
const [p, b, op] = await Promise.all([page(), page(), page()]);
const snap = async () =>
  await (await op.request.get("/api/matches/demo/snapshot")).json();
const simulate = async (data) => {
  const r = await op.request.post("/api/matches/demo/simulate", { data });
  expect(r.ok()).toBe(true);
  return r.json();
};
const ball = (token) => simulate({ action: "scenario", token });
const image = async (page, name) =>
  page.screenshot({
    path: "../../docs/qa/screenshots/final/" + name + ".png",
    animations: "disabled",
  });
try {
  const fans = [];
  for (const [i, user] of [p, b].entries()) {
    const email = crypto.randomUUID() + "@example.test",
      password = crypto.randomUUID();
    const form = { email, password, name: "Fan " + (i + 1) };
    const r = await user.request.post("/api/auth/signup", { data: form });
    expect(r.ok()).toBe(true);
    fans.push(form);
  }
  await op.request.post("/api/auth/login", {
    data: {
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    },
  });
  await Promise.all([p.goto("/admin"), b.goto("/chat"), op.goto("/admin")]);
  await expect(p.locator(".center")).toContainText("Admin access required");
  await expect(op.locator(".center")).toContainText("Demo operations");
  await op.getByText("Trigger six").click();
  ok("Separate contexts and role checks");
  await p.goto("/chat");
  const text = "Cover drive " + Date.now();
  const send = async (user, text) => {
    await user.getByLabel("Message", { exact: true }).fill(text);
    await user.getByRole("button", { name: "Send", exact: true }).click();
  };
  await send(p, text);
  await expect(b.locator(".messages")).toContainText(text);
  const reply = "Great effort <b>four</b> 🏏";
  await send(b, reply);
  await expect(p.locator(".messages")).toContainText(reply);
  await p.reload();
  await expect(p.locator(".messages")).toContainText(reply);
  await image(p, "two-fans");
  ok("Two-way chat, literal text, Unicode and reload");
  await send(p, "idiot");
  await expect(p.getByRole("alert")).toContainText("respectful");
  ok("Blocked chat");
  await p.goto("/predict");
  await b.goto("/leaderboard");
  await p.locator(".center .arena").waitFor();
  await simulate({ action: "reset" });
  await wait(350);
  await p.locator(".center .options button").nth(1).click();
  await p.locator(".center .primary").click();
  await expect(p.locator(".center")).toContainText("Confirmed");
  let d = (await snap()).balls.at(-1);
  while (!d.overEnd) d = await ball("0");
  d = await ball("Wd");
  await expect(p.locator(".center")).toContainText("Locked");
  await image(p, "locked");
  for (let i = 0; i < 6; i++) d = await ball("1");
  await expect(p.locator(".center")).toContainText("+10 pts");
  await expect(b.locator(".center")).toContainText("10 pts");
  await image(b, "ranking");
  await p.goto("/leaderboard");
  await expect(p.locator(".center")).toContainText("Your rank #1");
  ok("Pick, first wide lock, actual settlement and live rank");
  await p.goto("/ask");
  await p.getByText("Who is the top scorer?").first().click();
  await expect(p.locator(".answer").first()).toBeVisible();
  await b.goto("/");
  await b.locator(".digits").waitFor();
  for (let i = 0; i < 25 && !d.score.result; i++) d = await ball("W");
  expect(d.score.result).toBeTruthy();
  await expect(b.locator(".matchline")).toContainText(d.score.result);
  await image(b, "result");
  await ball("0");
  await expect(p.locator(".answer")).toHaveCount(0);
  await p.goto("/leaderboard");
  await expect(p.locator(".center")).toContainText("No settled predictions");
  ok("Completed match, new cycle, stale answer and ranking cleared");
  await p.goto("/");
  await p.locator(".digits").waitFor();
  await p.context().setOffline(true);
  await wait(1800);
  for (let i = 0; i < 5; i++) await ball("2");
  await p.context().setOffline(false);
  await expect(p.locator("header [role=status]")).toHaveText(/Live|Back live/, {
    timeout: 12000,
  });
  await expect
    .poll(async () => {
      const s = (await snap()).balls.at(-1).score;
      return (
        (await p.locator(".digits").innerText()).replace(/\s/g, "") ===
        s.runs + "/" + s.wickets
      );
    })
    .toBe(true);
  ok("Offline score converged with persisted snapshot");
  await p.goto("/ask");
  await p.addInitScript(() => {
    class Recognition {
      start() {
        if (sessionStorage.deny) this.onerror({ error: "not-allowed" });
        else this.onresult({ results: [[{ transcript: "Who is bowling" }]] });
      }
      stop() {
        this.onend();
      }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Recognition });
  });
  await p.reload();
  await p.getByRole("button", { name: "Microphone" }).click();
  await expect(p.getByLabel("Question", { exact: true })).toHaveValue(
    "Who is bowling",
  );
  await p.getByRole("button", { name: "Stop recording" }).click();
  await p.getByLabel("Question", { exact: true }).fill("Who is bowling?");
  await p.getByRole("button", { name: "Ask question" }).click();
  await expect(p.locator(".answer").first()).toContainText("Last delivery");
  await p.evaluate(() => (sessionStorage.deny = "1"));
  await p.getByRole("button", { name: "Microphone" }).click();
  await expect(p.getByRole("alert")).toContainText("Microphone access denied");
  ok("Controlled recognition, transcript edit, submit, permission denial");
  p.once("dialog", (d) => d.accept());
  await p.locator(".signin").click();
  await expect(p.locator(".signin")).toHaveText("Sign in");
  await p.reload();
  await p.getByLabel("Question", { exact: true }).waitFor();
  await expect(p.locator(".signin")).toHaveText("Sign in");
  await p.locator(".signin").click();
  await p.getByLabel("Email").fill(fans[0].email);
  await p.locator("input[name=password]").fill(fans[0].password);
  await p.locator("dialog button.primary").click();
  await expect(p.locator(".signin")).toContainText("Fan");
  ok("Logout, reload, login");
} finally {
  writeFileSync(
    "journeys.json",
    JSON.stringify({ duration: Date.now() - start, checks, errors }, null, 2),
  );
  await browser.close();
}
