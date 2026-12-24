import { sql, env } from "./store";
import { readFileSync } from "node:fs";
import { initial, teams, squads } from "../../packages/cricket-engine";
import argon from "argon2";
import { z } from "zod";
await sql.begin(async (t) => {
  await t`select pg_advisory_xact_lock(9041)`;
  await t.unsafe(readFileSync("database/migrations/001.sql", "utf8"));
  await t`insert into matches(id,team_a,team_b,venue,simulation_state,interval_ms) values('demo',${teams[0]},${teams[1]},'Marine Oval, Mumbai',${t.json(initial())},${Number(env.INTERVAL_MS || 2000)}) on conflict do nothing`;
  await t`insert into match_cycles(match_id,cycle) values('demo',1) on conflict do nothing`;
  for (const [i, squad] of squads.entries())
    for (const [j, name] of squad.entries())
      await t`insert into players values(${name},${teams[i]},${name},'Right hand',${j >= 6 ? "Medium pace" : null},${j >= 6 ? "Bowler" : "Batter"}) on conflict do nothing`;
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    const email = z.email().parse(env.ADMIN_EMAIL.trim().toLowerCase()),
      hash = await argon.hash(z.string().min(12).parse(env.ADMIN_PASSWORD));
    const r =
      await t`insert into users(name,email,password_hash,role) values('Operator',${email},${hash},'admin') on conflict(email) do update set password_hash=excluded.password_hash where users.role='admin' returning id`;
    if (!r.length) throw Error("Seed email already in use");
  }
});
await sql.end();
