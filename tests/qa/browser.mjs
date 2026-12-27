import "dotenv/config";
import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
const browser = await chromium.launch({
    channel: "chromium",
    executablePath: process.env.BROWSER_EXE,
  }),
  baseURL = "http://127.0.0.1:4571";
const phase = process.argv[2],
  dir = "../../docs/qa/screenshots/" + phase;
mkdirSync(dir, { recursive: true });
const ctx = await browser.newContext({ baseURL, reducedMotion: "reduce" }),
  page = await ctx.newPage();
const report = {
  version: browser.version(),
  console: [],
  issues: {},
  screens: [],
  targets: {},
  start: Date.now(),
};
page.on("pageerror", (e) => report.console.push(e.name));
page.on("console", (m) => {
  if (["warning", "error"].includes(m.type()))
    report.console.push(m.text().slice(0, 110));
});
page.setDefaultTimeout(9500);
async function save(name) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(180);
  const data = await page.evaluate(() => {
    const small = [...document.querySelectorAll("button,a,input")]
      .filter((el) => el.getBoundingClientRect().width > 0)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.height < 43.95 || r.width < 43.95;
      })
      .map((el) => el.getAttribute("aria-label") || el.innerText.slice(0, 22));
    return {
      small,
      overflow: document.documentElement.scrollWidth - innerWidth,
      broken: [...document.images].filter((i) => !i.naturalWidth).length,
    };
  });
  report.targets[name] = data.small;
  report.screens.push({ name, overflow: data.overflow, broken: data.broken });
  await page.screenshot({
    path: dir + "/" + name + ".png",
    animations: "disabled",
  });
}
async function axe(name) {
  await page.addScriptTag({ path: "../node_modules/axe-core/axe.min.js" });
  report.issues[name] = await page.evaluate(async () =>
    (
      await window.axe.run({
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      })
    ).violations.map((v) => [
      v.id,
      v.nodes.length,
      v.nodes.slice(0, 2).map((n) => n.target.join(" ")),
    ]),
  );
}
try {
  await page.addInitScript(() => {
    window.vitals = { shift: 0 };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries())
        if (!e.hadRecentInput) window.vitals.shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => {
      window.vitals.lcp = l.getEntries().at(-1).startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  await page.goto("/");
  await page.locator(".digits").waitFor();
  await page.waitForTimeout(1300);
  report.vitals = await page.evaluate(() => ({
    ...window.vitals,
    fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
    heap: performance.memory?.usedJSHeapSize,
    requests: performance.getEntriesByType("resource").length,
    bytes: performance
      .getEntriesByType("resource")
      .reduce((a, b) => a + b.transferSize, 0),
  }));
  await axe("live");
  for (const [width, height] of [
    [320, 568],
    [360, 800],
    [375, 812],
    [390, 844],
    [412, 915],
    [430, 932],
    [768, 1024],
    [1024, 768],
    [1280, 720],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await save("live-" + width);
  }
  for (const z of [1.25, 1.5, 2]) {
    await page.evaluate((k) => (document.body.style.zoom = k), z);
    await save("zoom-" + z);
  }
  await page.evaluate(() => (document.body.style.zoom = 1));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator(".signin").focus();
  await page.keyboard.press("Enter");
  await page.locator("dialog").waitFor();
  await save("login");
  await axe("dialog");
  await page.getByText("New here? Create an account").click();
  await save("signup");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  report.restored = await page.evaluate(() => document.activeElement.className);
  for (const path of [
    "scorecard",
    "predict",
    "leaderboard",
    "chat",
    "ask",
    "admin",
    "unknown",
  ]) {
    await page.goto("/" + path);
    await page.locator(".center").waitFor();
    await save(path);
    await axe(path);
    if (path === "ask") {
      await page.getByText("Who is the top scorer?").first().click();
      await page.locator(".answer").first().waitFor();
      await save("answer");
    }
  }
  await page.goto("/scorecard");
  await page.locator(".center table").first().waitFor();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await ctx.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".center table").first().waitFor();
  await save("offline");
  await ctx.setOffline(false);
  await page.locator(".warn").waitFor({ state: "hidden", timeout: 15000 });
  report.cache = await page.evaluate(async () => ({
    api: await Promise.all(
      (await caches.keys()).map(
        async (key) =>
          (await (await caches.open(key)).keys()).filter((x) =>
            x.url.includes("/api/"),
          ).length,
      ),
    ),
    db: (await indexedDB.databases()).map((d) => d.name),
    manifest: document.querySelector("link[rel=manifest]")?.href,
  }));
  await page.request.post("/api/auth/login", {
    data: {
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    },
  });
  await page.goto("/admin");
  await page.getByText("Demo operations").waitFor();
  await save("operator");
  await axe("operator");
} finally {
  report.duration = Date.now() - report.start;
  writeFileSync("browser-" + phase + ".json", JSON.stringify(report, null, 2));
  await browser.close();
  console.log(
    report.duration,
    report.vitals,
    report.restored,
    report.screens.filter((x) => x.overflow || x.broken),
    report.issues,
  );
}
