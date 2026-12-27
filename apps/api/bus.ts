import type { Ball } from "../../packages/cricket-engine";
import { Redis } from "ioredis";
import { Queue, QueueEvents } from "bullmq";
import { env, sql, fail, type Tx } from "./store";
export const url = env.REDIS_URL!;
export const redis = new Redis(url, {
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
});
redis.on("error", fail);
export const connection = { url, maxRetriesPerRequest: null };
export const queue = new Queue("stadium", {
  connection,
  defaultJobOptions: { removeOnComplete: 500, removeOnFail: 100, attempts: 2 },
});
// Keep slow narration out of the moderation and question worker pool.
export const commentary = new Queue("stadium-commentary", {
  connection,
  defaultJobOptions: { removeOnComplete: 100, removeOnFail: 100, attempts: 2 },
});
commentary.on("error", fail);
const cap = 16;
const pending = ["waiting", "active", "delayed", "prioritized"] as const;
export async function commentaryStats() {
  const jobs = await commentary.getJobs([...pending], 0, cap - 1, true);
  const active = await commentary.getActiveCount();
  const now = Date.now();
  return {
    capacity: cap,
    depth: jobs.length,
    active,
    oldestMs: jobs.reduce((max, job) => Math.max(max, now - job.timestamp), 0),
    overflow: Number(await redis.get("commentaryOverflow")),
  };
}
async function capacity(t: Tx) {
  // All producers use this transaction lock, including manual regeneration.
  await t`select pg_advisory_xact_lock(9873)`;
  return cap - (await commentary.getJobCountByTypes(...pending));
}
export async function regenerate(ball: object) {
  return sql.begin(async (t) => {
    if ((await capacity(t)) <= 0) return false;
    await commentary.add("regenerate", ball);
    return true;
  });
}
export const replies = new QueueEvents("stadium", { connection });
queue.on("error", fail);
replies.on("error", fail);
export async function request(name: string, data: object) {
  if (redis.status !== "ready") throw Error("queue offline");
  const job = await queue.add(name, data, { priority: 1, attempts: 1 });
  // Moderation gets a 5 s call and one 3 s timeout retry, plus queue time.
  return job.waitUntilFinished(replies, name === "moderate" ? 9500 : 6000);
}
export async function publish() {
  if (redis.status !== "ready") return;
  await sql.begin(async (t) => {
    if (!(await t`select pg_try_advisory_xact_lock(9872) ok`)[0].ok) return;
    const rows =
      await t`select id,payload from event_outbox where published_at is null order by id limit 100`;
    for (const row of rows)
      await redis.publish("demo", JSON.stringify(row.payload));
    if (rows.length)
      await t`update event_outbox set published_at=now() where id in ${t(rows.map((r) => r.id))}`;
  });
}
export async function enqueue(
  onOverflow: (t: Tx, ball: Ball) => Promise<void>,
) {
  if (redis.status !== "ready") return;
  await sql.begin(async (t) => {
    const rows =
      await t`select id,payload from event_outbox where published_at is not null and queued_at is null and event_type='ball' order by id limit 20 for update skip locked`;
    if (!rows.length) return;
    let room = await capacity(t);
    for (const { id, payload: b } of rows) {
      if (room > 0) {
        await commentary.add("commentary", b, { jobId: "commentary" + id });
        room--;
      } else {
        await onOverflow(t, b);
        await redis.incr("commentaryOverflow");
      }
      for (const name of [
        ...(b.score.end ? ["summary"] : []),
        ...(b.isWicket ? ["push"] : []),
      ])
        await queue.add(name, b, {
          jobId: name + id,
          priority: 2,
        });
      await t`update event_outbox set queued_at=now() where id=${id}`;
    }
  });
}
export function loop(ms: number, fn: () => Promise<unknown>) {
  let active = false;
  return setInterval(async () => {
    if (active) return;
    active = true;
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      active = false;
    }
  }, ms);
}
