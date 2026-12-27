import { current, board, emit, sql, metrics } from "./store";
import {
  initial,
  deliver,
  draw,
  teams,
  type Outcome,
  type Score,
} from "../../packages/cricket-engine";
export async function advance(
  action = "tick",
  interval?: number,
  token?: Outcome,
) {
  const started = Date.now();
  return sql.begin(async (t) => {
    // A second hub can take the next tick without queueing behind a busy scorer.
    const automatic = action === "tick";
    const m = automatic
      ? (
          await t`select *, extract(epoch from (clock_timestamp()-due))*1000 as late_ms
          from matches where id='demo' and due<=clock_timestamp()
          for update skip locked`
        )[0]
      : await current(t);
    if (!m) return;
    if (action === "speed" || action === "start") {
      await t`update matches set interval_ms=${interval ?? 2000},due=now() where id='demo'`;
      return;
    }
    let s: Score = m.simulation_state,
      c = m.current_cycle;
    const seq = m.latest_seq + 1;
    if (s.result || action === "reset") {
      if (!s.result) {
        await t`update match_cycles set ended_at=now(),result='Reset' where match_id='demo' and cycle=${c}`;
        await t`update predictions set status='void' where match_id='demo' and cycle=${c} and status='pending'`;
      }
      c++;
      s = initial();
      await t`insert into match_cycles(match_id,cycle) values('demo',${c})`;
      await emit(t, "match_reset", { cycle: c });
    } else if (s.end) s = initial(2, s.runs + 1);
    const b = deliver(s, token ?? draw(seq), seq, c, new Date().toISOString());
    s = b.score;
    await t`insert into innings values('demo',${c},${s.innings},${teams[s.innings - 1]},${teams[2 - s.innings]},${t.json(s)}) on conflict(match_id,cycle,innings) do update set state=excluded.state`;
    await t`insert into balls(match_id,cycle,innings,seq,data) values('demo',${c},${s.innings},${seq},${t.json(b)})`;
    await emit(t, "ball", b, seq);
    const key = { cycle: c, innings: s.innings, over: b.over };
    if (b.delivery === 1) await emit(t, "prediction_locked", key);
    if (b.overEnd || s.end) {
      const start = Date.now();
      const rows =
        await t`select user_id,bucket from predictions where match_id='demo' and cycle=${c} and innings=${s.innings} and over_number=${b.over} and status='pending'`;
      if (rows.length) {
        const before = await board(t, c);
        await t`update predictions set points=case when bucket=${b.overTotal <= 5 ? "0-5" : b.overTotal <= 10 ? "6-10" : "11+"} then 10 when bucket='6-10' or ${b.overTotal} between 6 and 10 then 3 else 0 end,actual_runs=${b.overTotal},settled_at=now(),status='settled' where match_id='demo' and cycle=${c} and innings=${s.innings} and over_number=${b.over} and status='pending'`;
        await emit(t, "prediction_result", { ...key, runs: b.overTotal });
        const ranks = new Map(before.map((p) => [p.user_id, p.rank]));
        await emit(t, "leaderboard", {
          cycle: c,
          rows: (await board(t, c)).map((p) => ({
            ...p,
            movement: (ranks.get(p.user_id) ?? p.rank) - p.rank,
          })),
        });
      }
      metrics.settlementMs = Date.now() - start;
    }
    if (s.end) {
      await t`update predictions set status='void' where match_id='demo' and cycle=${c} and innings=${s.innings} and status='pending'`;
      await emit(t, "innings_end", { ...key, score: s });
      if (s.result) {
        await t`update match_cycles set ended_at=now(),result=${s.result} where match_id='demo' and cycle=${c}`;
        await emit(t, "match_end", { ...key, result: s.result });
      }
    }
    // Anchor normal ticks to their scheduled time. After a pause, recover
    // at most 10% per interval, never by emitting a burst of overdue balls.
    await t`update matches set current_cycle=${c},latest_seq=${seq},simulation_state=${t.json(s)},updated_at=clock_timestamp(),
      due=case when ${automatic} then greatest(
        due+interval_ms*interval '1 millisecond',
        clock_timestamp()+interval_ms*interval '0.9 milliseconds')
        else clock_timestamp()+interval_ms*interval '1 millisecond' end
      where id='demo'`;
    if (automatic) {
      metrics.tickDelayMs = Math.round(Number(m.late_ms));
      if (metrics.tickDelayMs >= m.interval_ms) metrics.lateTicks++;
    }
    metrics.balls++;
    metrics.processingMs = Date.now() - started;
    metrics.interval = m.interval_ms;
    return b;
  });
}
