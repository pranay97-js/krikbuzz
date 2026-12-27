import { test, expect } from "@playwright/test";
test("live desktop and mobile scorecard", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator(".digits")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [360, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 1000 });
    await page.waitForTimeout(180);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    if ([390, 1440].includes(width))
      await page.screenshot({
        path: "docs/screenshots/" + width + ".png",
        animations: "disabled",
      });
  }
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined });
    Object.defineProperty(window, "webkitSpeechRecognition", {
      value: undefined,
    });
  });
  for (const path of ["scorecard", "predict", "chat", "leaderboard", "ask"]) {
    await page.goto("/" + path);
    await expect(page.locator(".center h2").first()).toBeVisible();
    await page.setViewportSize({ width: 360, height: 800 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      path,
    ).toBeLessThanOrEqual(360);
  }
  await expect(page.locator(".center")).toContainText("Voice unavailable");
  await page.getByText("Who is the top scorer?").first().click();
  await expect(page.locator(".answer").first()).toContainText("overs");
  await page.locator(".center input").first().fill("What is the weather?");
  await page.locator('.center button[aria-label="Ask question"]').click();
  await expect(page.locator(".answer").first()).toContainText(
    "can't determine",
  );
  expect(errors).toEqual([]);
});
test("session, guest prediction, chat and expired access", async ({ page }) => {
  await page.goto("/predict");
  await page
    .locator(".center .options button")
    .nth(1)
    .click({ timeout: 22000 });
  await page.locator(".center .primary").first().click();
  await page.getByText("New here? Create an account").click();
  await page.getByLabel("Name", { exact: true }).fill("QA Fan");
  await page.getByLabel("Email").fill(crypto.randomUUID() + "@example.test");
  await page.locator("input[name=password]").fill(crypto.randomUUID());
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await page.locator(".center .primary").first().click();
  await expect(page.locator(".center")).toContainText(
    /Confirmed|Locked|locked/,
  );
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "PushManager");
  });
  await page.goto("/chat");
  await expect(page.locator(".signin")).toContainText("QA");
  const warning = page.waitForEvent("dialog");
  const action = page
    .getByRole("button", { name: "Enable wicket alerts" })
    .click();
  const dialog = await warning;
  expect(dialog.message()).toContain("supported browser");
  await dialog.accept();
  await action;
  await page.getByLabel("Message", { exact: true }).fill("idiot");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("respectful");
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator("dialog")).toBeVisible();
});
test("public offline reload and catch up", async ({ page, context }) => {
  await page.goto("/scorecard");
  await expect(page.locator(".center table").first()).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForTimeout(1500);
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator(".center table").first()).toBeVisible();
  await expect(page.locator(".warn")).toContainText("offline");
  await page.waitForTimeout(4300);
  await context.setOffline(false);
  await expect(page.locator("header [role=status]")).toHaveText(
    /Live|Back live/,
    { timeout: 12000 },
  );
});
