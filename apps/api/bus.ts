import { Redis } from "ioredis";
import { Queue, QueueEvents } from "bullmq";
import { env, sql, fail } from "./store";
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
export const replies = new QueueEvents("stadium", { connection });
queue.on("error", fail);
replies.on("error", fail);
export async function request(name: string, data: object) {
  if (redis.status !== "ready") throw Error("queue offline");
  const job = await queue.add(name, data, { priority: 1, attempts: 1 });
  return job.waitUntilFinished(replies, 6000);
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
export async function enqueue() {
  await sql.begin(async (t) => {
    const rows =
      await t`select id,payload from event_outbox where published_at is not null and queued_at is null and event_type='ball' order by id limit 20 for update skip locked`;
    for (const { id, payload: b } of rows) {
      for (const name of [
        "commentary",
        ...(b.score.end ? ["summary"] : []),
        ...(b.isWicket ? ["push"] : []),
      ])
        await queue.add(name, b, {
          jobId: name + id,
          priority: name === "commentary" ? 5 : 2,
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
