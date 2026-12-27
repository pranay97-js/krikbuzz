import "dotenv/config";
import postgres from "postgres";
import WebSocket from "ws";
import { writeFileSync } from "node:fs";
import { isDeepStrictEqual as equal } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
if (
  !process.env.DATABASE_URL.includes("127.0.0.1:5559/") ||
  process.env.TEST_URL !== "http://127.0.0.1:4510"
)
  throw Error("audit1 only");
const sql = postgres(process.env.DATABASE_URL),
  base = process.env.TEST_URL + "/api/",
  start = Date.now(),
  report = { errors: [] };
const post = async (p, data, t) => {
  const r = await fetch(base + p, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(t ? { Authorization: "Bearer " + t } : {}),
    },
    body: JSON.stringify(data),
  });
  if (!r.ok) throw Error(p + " " + r.status);
  return r.json();
};
const token = (
  await post("auth/login", {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  })
).token;
const change = async (interval) =>
  post("matches/demo/simulate", { action: "speed", interval }, token);
const state = async () =>
  (await sql`select latest_seq seq,current_cycle cycle from matches`)[0];
const first = await state();
try {
  await change(100);
  let m = first;
  while (m.cycle < first.cycle + 2 && Date.now() - start < 95000) {
    await wait(400);
    m = await state();
  }
  report.fast = { first, last: m, ms: Date.now() - start };
  if (m.cycle < first.cycle + 2) report.errors.push("insufficient cycles");
  const data = (await sql`select data from balls order by seq`).map(
    (x) => x.data,
  );
  let last,
    bat = 0,
    w = 0,
    n = 0,
    over = 0,
    cycles = 0;
  for (const [i, d] of data.entries()) {
    if (!last || last.innings !== d.innings || last.cycle !== d.cycle) {
      if (d.innings === 2 && last.score.runs + 1 !== d.score.target)
        report.errors.push("target " + i);
      if (d.innings === 1) cycles++;
      bat = w = n = over = 0;
    }
    const valid = !d.token.startsWith("Nb") && d.token !== "Wd";
    if (d.over !== Math.floor(n / 6) + 1) report.errors.push("over " + i);
    bat += d.batterRuns + d.extras;
    w += Number(d.token === "W");
    n += Number(valid);
    over += d.runs;
    if (
      d.seq !== i + 1 ||
      bat !== d.score.runs ||
      w !== d.score.wickets ||
      n !== d.score.legalBalls ||
      d.score.overs !== Math.floor(n / 6) + "." + (n % 6) ||
      over !== d.overTotal ||
      w > 10 ||
      n > 120
    )
      report.errors.push("totals " + i);
    if (valid && n % 6 === 0) over = 0;
    last = d;
  }
  report.balls = data.length;
  report.cycles = cycles;
  async function replay(cursor, stop, hub) {
    const time = Date.now();
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(
        "ws://127.0.0.1:" + hub + "/ws?matchId=demo&since=" + cursor,
      );
      const timer = setTimeout(() => {
        ws.terminate();
        reject(Error("timeout"));
      }, 12000);
      ws.on("error", reject);
      ws.on("message", (raw) => {
        const e = JSON.parse(raw.toString());
        if (
          e.type === "match_snapshot" &&
          e.seq <= data.length &&
          !equal(e.score, data[e.seq - 1].score)
        )
          report.errors.push("snapshot");
        if (e.type !== "ball" || cursor >= stop) return;
        if (!equal(data[cursor], e)) report.errors.push("replay " + cursor);
        if (++cursor === stop) {
          clearTimeout(timer);
          ws.terminate();
          resolve();
        }
      });
    });
    return Date.now() - time;
  }
  report.replayMs = [
    await replay(0, 42, 4510),
    await replay(42, data.length, 4511),
  ];
  await change(2000);
  await wait(4500);
  const [audit] =
    await sql`select (select count(*) from (select user_id,cycle,innings,over_number from predictions group by 1,2,3,4 having count(*)>1)d)::int dup_picks,(select count(*) from (select ball_seq from commentaries group by 1 having count(*)>1)d)::int dup_text,(select count(*) from commentaries c left join balls b on b.seq=c.ball_seq where b.seq is null)::int orphans,(select count(*) from balls b left join commentaries c on b.seq=c.ball_seq where c.ball_seq is null and b.seq<=${data.length})::int missing_text,(select count(*) from chat_messages c left join users u on u.id=c.user_id where u.id is null)::int orphan_chat,(select count(*) from innings i where i.state is distinct from (select data->'score' from balls b where b.cycle=i.cycle and b.innings=i.innings order by seq desc limit 1))::int incorrect_innings`;
  report.audit = audit;
  const summaries =
    await sql`select * from innings_summaries where cycle<${m.cycle}`;
  report.recaps = 0;
  for (const summary of summaries) {
    const balls = data.filter(
      (d) => d.cycle === summary.cycle && d.innings === summary.innings,
    );
    const runs = {},
      faced = {},
      overRuns = {},
      bowling = {};
    for (const d of balls) {
      runs[d.striker] = (runs[d.striker] || 0) + d.batterRuns;
      faced[d.striker] = (faced[d.striker] || 0) + Number(d.token !== "Wd");
      overRuns[d.over] = (overRuns[d.over] || 0) + d.runs;
      const q = (bowling[d.bowler] ??= { w: 0, r: 0 });
      q.w += Number(d.isWicket);
      q.r += d.batterRuns + Number(!d.isLegal);
    }
    const [b, o, q] = summary.highlights;
    const best = Object.values(bowling).sort(
      (a, b) => b.w - a.w || a.r - b.r,
    )[0];
    if (
      summary.highlights.length !== 3 ||
      !Object.keys(runs).some(
        (k) =>
          runs[k] === Math.max(...Object.values(runs)) &&
          b === k + " · " + runs[k] + " off " + faced[k],
      ) ||
      !Object.keys(overRuns).some(
        (k) =>
          overRuns[k] === Math.max(...Object.values(overRuns)) &&
          o === "Over " + k + " · " + overRuns[k] + " runs",
      ) ||
      !Object.keys(bowling).some(
        (k) =>
          equal(bowling[k], best) && q === k + " · " + best.w + "/" + best.r,
      )
    )
      report.errors.push("summary " + summary.cycle);
    report.recaps++;
  }
  const marker = crypto.randomUUID();
  try {
    await sql.begin(async (t) => {
      await t`insert into match_cycles(match_id,cycle,result)values('demo',-1,${marker})`;
      throw Error("rollback");
    });
  } catch (e) {
    if (e.message !== "rollback") throw e;
  }
  report.rolledBack = !(
    await sql`select 1 from match_cycles where result=${marker}`
  ).length;
  if (
    !report.rolledBack ||
    Object.values(audit).some(Number) ||
    report.recaps < 2
  )
    report.errors.push("database");
} finally {
  await change(2000).catch(() => {});
  await sql.end();
  report.duration = Date.now() - start;
  writeFileSync("integrity.json", JSON.stringify(report, null, 2));
  console.log(report);
}
if (report.errors.length) process.exitCode = 1;
