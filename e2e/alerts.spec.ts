import { test, expect } from "@playwright/test";
import "dotenv/config";
test("local notification follows an actual wicket and can be disabled", async ({
  page,
  context,
  request,
}) => {
  test.skip(
    !process.env.ADMIN_EMAIL || !!process.env.VAPID_CONTACT,
    "Needs the local fixture without a background push contact",
  );
  await context.grantPermissions(["notifications"]);
  const login = await page.request.post("/api/auth/login", {
    data: {
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    },
  });
  expect(login.ok()).toBe(true);
  const token = (await login.json()).token;
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect(page.locator("header [role=status]")).toHaveText(
    /Live|Back live/,
  );
  await page.getByRole("button", { name: "Enable wicket alerts" }).click();
  await expect(
    page.getByRole("button", { name: "Disable wicket alerts" }),
  ).toBeVisible();
  for (const outcome of ["0", "W"]) {
    const response = await request.post("/api/matches/demo/simulate", {
      headers: { Authorization: "Bearer " + token },
      data: { action: "scenario", token: outcome },
    });
    expect(response.ok()).toBe(true);
    if (outcome === "W") {
      const ball = await response.json();
      expect(ball.isWicket).toBe(true);
      await expect
        .poll(() =>
          page.evaluate(async () => {
            const r = await navigator.serviceWorker.ready;
            return (await r.getNotifications()).map((n) => n.tag);
          }),
        )
        .toContain("ball-" + ball.seq);
    }
  }
  await page.evaluate(async () => {
    for (const n of await (
      await navigator.serviceWorker.ready
    ).getNotifications())
      n.close();
  });
  await page.getByRole("button", { name: "Disable wicket alerts" }).click();
  await expect(
    page.getByRole("button", { name: "Enable wicket alerts" }),
  ).toBeVisible();
});
