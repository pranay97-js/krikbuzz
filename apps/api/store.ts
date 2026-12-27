import "dotenv/config";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { pgTable, text, integer, jsonb } from "drizzle-orm/pg-core";
import type { Score } from "../../packages/cricket-engine";
export const env = process.env;
if (!env.DATABASE_URL) throw Error("Run npm run setup");
// Separate small Drizzle pool for public reads so heavy scoring/replay transactions do not block GET /api/matches.
export const sql = postgres(env.DATABASE_URL, { max: 12, onnotice: () => {} });
export const readPool = postgres(env.DATABASE_URL, { max: 3 });
export const orm = drizzle(readPool);
export const matches = pgTable("matches", {
  id: text().primaryKey(),
  teamA: text("team_a"),
  teamB: text("team_b"),
  format: text(),
  venue: text(),
  status: text(),
  cycle: integer("current_cycle"),
  seq: integer("latest_seq"),
  score: jsonb("simulation_state").$type<Score>(),
});
export type Tx = postgres.TransactionSql;
export async function emit(t: Tx, type: string, data: object, seq = 0) {
  await t`insert into event_outbox(event_type,match_id,sequence,payload) values(${type},'demo',${seq},${t.json({ ...data, type })})`;
}
export const current = async (t: Tx) =>
  (
    await t`select *,due<=clock_timestamp() ready from matches where id='demo' for update`
  )[0];
// Tie-break order: highest points, most exact hits, then stable user UUID.
export function board(t: Tx | typeof sql, cycle: number) {
  return t`with ranked as (select user_id,name,sum(points)::int points,count(*) filter(where points=10)::int correct,round(100*avg((points=10)::int))::int accuracy,array_agg(points order by innings desc,over_number desc) history from predictions join users on users.id=user_id where match_id='demo' and cycle=${cycle} and status='settled' group by user_id,name)
select user_id,name,points,correct,accuracy,coalesce(array_position(array(select n=10 from unnest(history) n),false)-1,cardinality(history)) streak,row_number() over(order by points desc,correct desc,user_id)::int rank from ranked order by rank`;
}
export const metrics = {
  balls: 0,
  interval: 0,
  broadcastMs: 0,
  processingMs: 0,
  tickDelayMs: 0,
  lateTicks: 0,
  replayMs: 0,
  replays: 0,
  dbFailures: 0,
  settlementMs: 0,
  errors: [] as string[],
};
export function fail(e: unknown) {
  const label =
    new Date().toISOString() + " " + (e instanceof Error ? e.name : "Failure");
  metrics.errors = [label, ...metrics.errors.slice(0, 4)];
  if (e instanceof postgres.PostgresError) metrics.dbFailures++;
  console.error(JSON.stringify({ error: label }));
}
