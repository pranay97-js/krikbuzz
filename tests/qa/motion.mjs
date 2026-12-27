import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import { writeFileSync } from "node:fs";
if (!process.env.DATABASE_URL.includes("127.0.0.1:5559/"))
  throw Error("QA only");
const browser = await chromium.launch({
    executablePath: process.env.BROWSER_EXE,
  }),
  start = Date.now();
const ctx = await browser.newContext({ baseURL: "http://127.0.0.1:4571" });
const p = await ctx.newPage(),
  results = { sizes: [], animations: [], opened: 0, closed: 0 };
p.on("websocket", (s) => {
  results.opened++;
  s.on("close", () => results.closed++);
});
p.setDefaultTimeout(8000);
const shot = (name) =>
  p.screenshot({ path: "../../docs/qa/screenshots/verified/" + name + ".png" });
try {
  const login = await p.request.post("/api/auth/login", {
    data: {
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    },
  });
  expect(login.ok()).toBe(true);
  const send = async (token) => {
    const r = await p.request.post("/api/matches/demo/simulate", {
      data: token ? { action: "scenario", token } : { action: "reset" },
    });
    expect(r.ok()).toBe(true);
    return r.json();
  };
  await p.goto("/");
  await expect(p.locator("header [role=status]")).toHaveText(/Live|Back live/);
  for (const z of [1.25, 1.5, 2]) {
    const width = Math.floor(1440 / z);
    await p.setViewportSize({ width, height: Math.floor(900 / z) });
    await p.waitForTimeout(200);
    const overflow = await p.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    results.sizes.push({ z, width, overflow });
    await shot("reflow-" + z);
    expect(overflow).toBe(0);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await send();
  await p.waitForTimeout(850);
  await p.evaluate(() => {
    window.takes = [];
    document.addEventListener("animationstart", (e) => {
      if (e.animationName === "sweep") window.takes.push(e.target.className);
    });
  });
  for (const token of ["6", "4", "W"]) {
    await send(token);
    await p.locator(".take" + token).waitFor();
    await p.waitForTimeout(150);
    await shot("event-" + token);
    await p.waitForTimeout(670);
  }
  results.animations = await p.evaluate(() => window.takes);
  expect(results.animations).toEqual([
    "take take6",
    "take take4",
    "take takeW",
  ]);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await send("6");
  await p.locator(".take6").waitFor({ state: "attached" });
  await expect(p.locator(".take6")).toBeHidden();
  results.reduced = true;
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await send("0");
  await p.waitForTimeout(300);
  await p.evaluate(() => (window.takes = []));
  await ctx.setOffline(true);
  await p.waitForTimeout(1300);
  for (let i = 0; i < 15; i++) await send(i % 2 ? "4" : "6");
  await ctx.setOffline(false);
  await expect(p.locator("header [role=status]")).toHaveText(/Live|Back live/, {
    timeout: 15000,
  });
  await p.waitForTimeout(500);
  results.replay = await p.evaluate(() => window.takes);
  expect(results.replay).toEqual([]);
  expect(results.opened - results.closed).toBe(1);
  results.complete = true;
} finally {
  writeFileSync(
    "motion.json",
    JSON.stringify({ ...results, duration: Date.now() - start }, null, 2),
  );
  await browser.close();
}
