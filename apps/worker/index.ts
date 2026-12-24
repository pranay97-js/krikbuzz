import { Worker } from "bullmq";
import * as push from "web-push";
import { sql, env, emit, fail } from "../api/store";
import { connection, loop, enqueue, redis, queue, replies } from "../api/bus";
import { answer, highlights, refusal } from "../../packages/shared/answers";
import { teams, type Ball } from "../../packages/cricket-engine";
import { moderate, narrate, lines } from "./ai";
import { observeLocalConfig, pushConfig } from "../api/integrations";
observeLocalConfig();
const worker = new Worker(
  "stadium",
  async (job) => {
    if (job.name === "moderate") return moderate(job.data.text);
    const b: Ball = job.data;
    if (job.name === "push") {
      const vapidDetails = pushConfig(env);
      if (!vapidDetails || Date.now() - Date.parse(b.createdAt) > 60000) return;
      const msg = JSON.stringify({
        title: "WICKET! " + teams[b.innings - 1],
        body:
          b.score.runs +
          "/" +
          b.score.wickets +
          " after " +
          b.score.overs +
          " overs.",
        tag: "ball-" + b.seq,
      });
      for (const row of await sql`select * from push_subscriptions`) {
        try {
          await push.sendNotification(row.subscription_data, msg, {
            vapidDetails,
            TTL: 60,
            timeout: 4000,
          });
        } catch (e) {
          if ([404, 410].includes((e as push.WebPushError).statusCode))
            await sql`delete from push_subscriptions where endpoint=${row.endpoint}`;
          else fail(e);
        }
      }
      return;
    }
    const summary = job.name === "summary",
      ask = job.name === "ask";
    const balls: Ball[] =
      summary || ask
        ? (
            await sql`select data from balls where match_id='demo' and cycle=${b.cycle} and innings=${b.innings} and seq<=${b.seq} order by seq`
          ).map((r) => r.data)
        : [];
    if (ask) {
      const fact = answer(job.data.question, balls);
      if (!env.AI_KEY || fact === refusal) return fact;
      return narrate({ fact }, [fact, "This innings — " + fact]).catch(
        () => fact,
      );
    }
    const h = summary ? highlights(balls) : [];
    const score =
      teams[b.innings - 1] +
      " finished on " +
      b.score.runs +
      "/" +
      b.score.wickets +
      " after " +
      b.score.overs +
      " overs.";
    const options = summary
      ? [
          score,
          score + " " + h[0] + " led the scoring.",
          score + " The most expensive over was " + h[1] + ".",
        ]
      : lines(b);
    let provider = "fallback",
      line = options[b.seq % options.length];
    if (
      (env.AI_KEY &&
        (summary || env.AI_COMMENTARY !== "off") &&
        Date.now() - Date.parse(b.createdAt) < 60000) ||
      (env.AI_KEY && job.name === "regenerate")
    ) {
      try {
        line = await narrate(summary ? { score, h } : b, options);
        provider = env.AI_PROVIDER || "groq";
      } catch (e) {
        await redis.incr("aiFailures");
        if (!job.attemptsMade) throw e;
      }
    }
    await sql.begin(async (t) => {
      if (summary) {
        const inserted =
          await t`insert into innings_summaries(match_id,cycle,innings,summary,highlights,provider) values('demo',${b.cycle},${b.innings},${line},${t.json(h)},${provider}) on conflict do nothing returning *`;
        if (inserted.length) await emit(t, "summary", inserted[0]);
      } else {
        const inserted =
          await t`insert into commentaries(match_id,ball_seq,text,provider) values('demo',${b.seq},${line},${provider}) on conflict(match_id,ball_seq) do update set text=excluded.text,provider=excluded.provider where commentaries.provider='fallback' and excluded.provider!='fallback' returning ball_seq`;
        if (inserted.length)
          await emit(
            t,
            "commentary",
            { seq: b.seq, commentary: line, provider },
            b.seq,
          );
      }
    });
  },
  { connection, concurrency: 8 },
);
worker.on("error", fail);
worker.on("failed", (job, e) => {
  fail(e);
  if (job?.name === "moderate")
    void redis.incr("moderationFailures").catch(fail);
});
const timer = loop(120, enqueue);
async function stop() {
  clearInterval(timer);
  await worker.close();
  await queue.close();
  await replies.close();
  redis.disconnect();
  await sql.end();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
