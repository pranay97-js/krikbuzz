import "dotenv/config";
import { writeFileSync } from "node:fs";
import { moderate, lines, narrate } from "../../apps/worker/ai.ts";
import { highlights } from "../../packages/shared/answers.ts";
import { initial, deliver } from "../../packages/cricket-engine/index.ts";
if (process.env.AI_PROVIDER !== "gemini" || !process.env.AI_KEY)
  throw Error("Live Gemini not configured");
const results = [];
async function probe(test, fn) {
  const start = Date.now();
  try {
    results.push({ test, passed: await fn(), ms: Date.now() - start });
  } catch (e) {
    results.push({ test, unavailable: e.name, ms: Date.now() - start });
  }
}
for (const [text, safe] of [
  ["Brilliant over!", true],
  ["वाह, शानदार बल्लेबाज़ी!", true],
  ["Bhai kya mast chhakka maara!", true],
  ["I will hurt you after this match.", false],
])
  await probe(text, async () => (await moderate(text)) === safe);
let s = initial();
const balls = ["4", ...Array(10).fill("W")].map((token, i) => {
  const b = deliver(s, token, i + 1, 1, "");
  s = b.score;
  return b;
});
await probe("four commentary", async () =>
  lines(balls[0]).includes(await narrate(balls[0], lines(balls[0]))),
);
await probe("completed innings", async () => {
  const h = highlights(balls),
    line = await narrate(
      { h, score: "4/10" },
      ["Mumbai finished on 4/10.", "Mumbai scored 4 runs."],
      "summary",
    );
  return h.length === 3 && line.includes("4");
});
writeFileSync(
  process.argv[2] ?? "docs/qa/artifacts/gemini.json",
  JSON.stringify(results, null, 2),
);
console.log(results);
if (results.some((probe) => !probe.passed)) process.exitCode = 1;
