import { chromium, expect } from "@playwright/test";
import { writeFileSync } from "node:fs";
const manifestId = "http://127.0.0.1:4571/",
  url = manifestId + "scorecard";
const ctx = await chromium.launchPersistentContext("", {
  channel: "chrome",
  headless: false,
  viewport: null,
});
const p = await ctx.newPage(),
  cdp = await ctx.newCDPSession(p),
  report = {};
try {
  await p.goto(url);
  await p.locator(".center table").first().waitFor({ timeout: 12000 });
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await cdp.send("PWA.install", {
    manifestId,
    installUrlOrBundleUrl: manifestId,
  });
  report.installed = true;
  await cdp.send("PWA.changeAppUserSettings", {
    manifestId,
    displayMode: "standalone",
  });
  const holder = await ctx.newPage(),
    s = await ctx.newCDPSession(holder);
  await p.waitForTimeout(1800);
  for (const x of ctx.pages()) if (x !== holder) await x.close();
  await ctx.setOffline(true);
  await s.send("PWA.launch", { manifestId, url });
  await expect.poll(() => ctx.pages().length).toBeGreaterThan(1);
  const app = ctx.pages().at(-1);
  await app.locator(".center table").first().waitFor({ timeout: 12000 });
  report.standalone = await app.evaluate(
    () => matchMedia("(display-mode: standalone)").matches,
  );
  expect(report.standalone).toBe(true);
  await expect(
    app.getByText(/offline.*Last updated at/i).first(),
  ).toBeVisible();
  report.offline = true;
  const seq = [];
  app.on("websocket", (socket) => {
    report.since = Number(new URL(socket.url()).searchParams.get("since"));
    socket.on("framereceived", (f) => {
      const r = JSON.parse(String(f.payload));
      if (r.type === "ball") seq.push(r.seq);
    });
  });
  await holder.waitForTimeout(6500);
  console.log(ctx.pages().map((p) => p.url()));
  await ctx.setOffline(false);
  await expect
    .poll(() => seq.length, { timeout: 16000 })
    .toBeGreaterThanOrEqual(3);
  await expect(app.locator("header [role=status]")).toHaveText(
    /Live|Back live/,
  );
  report.seq = seq;
  expect(report.since).toBeGreaterThan(0);
  expect(seq.every((n, i) => n === report.since + i + 1)).toBe(true);
  report.pass = true;
} finally {
  try {
    if (report.installed) {
      const tab = await ctx.newPage();
      await (
        await ctx.newCDPSession(tab)
      ).send("PWA.uninstall", { manifestId });
      report.uninstalled = true;
    }
  } finally {
    console.log(report);
    writeFileSync("standalone.json", JSON.stringify(report, null, 2));
    await ctx.close();
  }
}
