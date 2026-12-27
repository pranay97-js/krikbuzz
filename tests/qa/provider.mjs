// Local test worker only. Never use production credentials or contact a provider.
import "dotenv/config";
import { setTimeout as wait } from "node:timers/promises";
if (!process.env.DATABASE_URL.includes("127.0.0.1:5559/") || process.env.AI_KEY)
  throw Error("Test fixture only");
process.env.AI_KEY = "local-fixture";
process.env.AI_PROVIDER = "gemini";
const bounded = process.env.QA_SIX === "1";
process.env.AI_COMMENTARY = bounded ? "off" : "on";
let firstBall = true;
// Timers wrap signal.reason in AbortError, whereas fetch rejects with the reason itself.
async function timeout(signal) {
  try {
    await wait(12000, null, { signal });
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  }
}
let delayedOnce = false;
globalThis.fetch = async (url, opt) => {
  const input = JSON.parse(JSON.parse(opt.body).contents[0].parts[0].text);
  const mode = input.text || "";
  if (mode === "retry over" && !delayedOnce) {
    delayedOnce = true;
    await timeout(opt.signal);
  }
  if (mode === "timeout") await timeout(opt.signal);
  if (mode === "limited") return new Response("", { status: 429 });
  if (mode === "malformed") return Response.json({});
  const b = input.facts;
  if (bounded && b?.seq && firstBall) {
    firstBall = false;
    await wait(5700, null, { signal: opt.signal });
  }
  if (b?.token === "6") await wait(1500);
  const output = input.text
    ? { safe: !mode.includes("targeted insult") }
    : !bounded && b?.token === "3"
      ? { line: "fabricated 999" }
      : { line: input.options[0] };
  return Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify(output) }] } }],
  });
};
