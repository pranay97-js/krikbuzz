// Run only with permission to spend provider quota on the six-ball demo.
import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import postgres from "postgres";
import { lines } from "../../apps/worker/ai.ts";
import { writeFileSync } from "node:fs";
if (
  process.argv[2] !== "--allow-six" ||
  process.env.AI_COMMENTARY !== "off" ||
  process.env.AI_PROVIDER !== "gemini"
)
  throw Error("On-demand Gemini only");
const sql = postgres(process.env.DATABASE_URL);
const browser = await chromium.launch({
  channel: "chromium",
  executablePath: process.env.BROWSER_EXE,
});
const page = await browser.newPage({ baseURL: "http://127.0.0.1:4173" });
const report = {};
try {
  const login = await page.request.post("/api/auth/login", {
    data: {
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    },
  });
  expect(login.ok()).toBeTruthy();
  const ops = async () =>
    (await page.request.get("/api/matches/demo/ops")).json();
  const before = await ops();
  expect(before.commentaryMode).toBe("on demand");
  expect(before.commentaryUntil).toBeLessThanOrEqual(before.latest_seq);
  await page.goto("/admin");
  page.once("dialog", (d) =>
    d.message().includes("six deliveries") ? d.accept() : d.dismiss(),
  );
  const res = page.waitForResponse((r) => r.url().endsWith("/simulate"));
  await page
    .getByRole("button", { name: "Run AI commentary for six deliveries" })
    .click({ timeout: 12000 });
  const { until } = await (await res).json();
  expect(Number.isInteger(until)).toBe(true);
  report.until = until;
  console.log({ until });
  await expect
    .poll(
      async () => {
        const rows =
          await sql`select c.ball_seq seq,c.provider,c.text,b.data from commentaries c join balls b on b.seq=c.ball_seq and b.match_id=c.match_id where c.match_id='demo' and c.ball_seq between ${until - 5} and ${until + 2} order by c.ball_seq`;
        report.balls = rows.map((r) => ({
          seq: r.seq,
          provider: r.provider,
          verified: lines(r.data).includes(r.text),
        }));
        return rows.length;
      },
      { timeout: 60000 },
    )
    .toBe(8);
  report.mode = (await ops()).commentaryMode;
  expect(report.mode).toBe("on demand");
  expect(
    report.balls.every(
      (r) =>
        r.verified && r.provider === (r.seq <= until ? "gemini" : "fallback"),
    ),
  ).toBeTruthy();
  report.pass = true;
} finally {
  console.log(report);
  writeFileSync(".local/six.json", JSON.stringify(report, null, 2));
  await browser.close();
  await sql.end();
}
