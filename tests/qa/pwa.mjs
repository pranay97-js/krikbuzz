import { chromium, expect } from "@playwright/test";
import { writeFileSync } from "node:fs";

const base = "http://127.0.0.1:4571";
const context = await chromium.launchPersistentContext("", {
  permissions: ["notifications"],
  executablePath: process.env.BROWSER_EXE,
  channel: "chromium",
});

const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const report = {};
let registrationId;
cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
  const match = registrations.find(
    (r) => r.scopeURL === base + "/" && !r.isDeleted,
  );
  if (match) registrationId = match.registrationId;
});
try {
  await cdp.send("ServiceWorker.enable");
  await page.goto(base + "/scorecard");
  await page.locator(".center table").first().waitFor({ timeout: 12000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => registrationId).toBeTruthy();
  report.installability = (
    await cdp.send("Page.getInstallabilityErrors")
  ).installabilityErrors.map((e) => e.errorId);
  const missing = (await cdp.send("Page.getAppManifest")).errors;
  report.manifestErrors = missing.map((x) => x.message);
  const data = {
    title: "WICKET! QA",
    body: "Simulated local notification",
    tag: "qa-duplicate",
  };
  const deliver = () =>
    cdp.send("ServiceWorker.deliverPushMessage", {
      origin: base,
      registrationId,
      data: JSON.stringify(data),
    });
  const notifications = () =>
    page.evaluate(async () =>
      (
        await (
          await navigator.serviceWorker.ready
        ).getNotifications({ tag: "qa-duplicate" })
      ).map((n) => n.title),
    );
  await deliver();
  await expect.poll(notifications).toEqual([data.title]);
  await deliver();
  await page.waitForTimeout(600);
  report.afterRepeatedPush = await notifications();
  expect(report.afterRepeatedPush).toEqual([data.title]);
  await page.evaluate(async () => {
    for (const n of await (
      await navigator.serviceWorker.ready
    ).getNotifications())
      n.close();
  });
  const second = await context.newPage();
  await page.close();
  await context.setOffline(true);
  await second.goto(base + "/scorecard", { waitUntil: "domcontentloaded" });
  await second.locator(".center table").first().waitFor({ timeout: 10000 });
  report.newOfflineTab = true;
  expect(report.installability).toEqual([]);
  expect(report.manifestErrors).toEqual([]);
} finally {
  console.log(report);
  writeFileSync("pwa-check.json", JSON.stringify(report, null, 2));
  await context.close();
}
