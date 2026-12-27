import fastify, { type FastifyRequest, type FastifyReply } from "fastify";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import cors from "@fastify/cors";
import limit from "@fastify/rate-limit";
import argon from "argon2";
import { z } from "zod";
import {
  readPool,
  sql,
  env,
  current,
  board,
  orm,
  matches,
  emit,
  metrics,
  fail,
} from "./store";
import { hub, valid } from "./hub";
import {
  redis,
  queue,
  replies,
  request,
  loop,
  publish,
  commentary,
  commentaryStats,
  regenerate,
} from "./bus";
import { advance } from "./simulator";
import { outcomes, upcoming } from "../../packages/cricket-engine";
import { answer, abusive } from "../../packages/shared/answers";
import {
  observeLocalConfig,
  pushConfig,
  subscriptionSchema,
  status,
} from "./integrations";
observeLocalConfig();
const origins = env.ORIGIN!.split(",");
const app = fastify({
  logger: {
    level: "warn",
    redact: ["req.headers.authorization", "req.headers.cookie"],
  },
  bodyLimit: 8192,
});
await app.register(cookie);
await app.register(cors, { origin: origins, credentials: true });
await app.register(jwt, {
  secret: z.string().min(32).parse(env.JWT_SECRET),
  cookie: { cookieName: "session", signed: false },
  sign: { expiresIn: "1h" },
});
await app.register(limit, { global: false });
const live = hub(app.server, origins);
type User = { id: string; name: string; email: string; role: string };
const user = (req: FastifyRequest) => req.user as User;
const auth = async (req: FastifyRequest, res: FastifyReply) => {
  try {
    await req.jwtVerify();
  } catch {
    return res.code(401).send({ error: "Sign in to continue." });
  }
};
const admin = async (req: FastifyRequest, res: FastifyReply) => {
  if (user(req).role !== "admin")
    return res.code(403).send({ error: "Admin access required." });
};
app.addHook("onRequest", async (req, res) => {
  if (req.headers.origin && !origins.includes(req.headers.origin))
    return res.code(403).send({ error: "Origin rejected" });
  if (
    (req.params as { id?: string }).id &&
    (req.params as { id: string }).id !== "demo"
  )
    return res.code(404).send({ error: "Match unavailable" });
});
app.setErrorHandler(
  (e: Error & { code?: string; statusCode?: number }, _, res) => {
    if (e instanceof z.ZodError)
      return res.code(400).send({ error: "Check your input and try again." });
    if (e.code === "23505")
      return res.code(409).send({ error: "Already registered or submitted." });
    if (e.statusCode && e.statusCode < 500)
      return res.code(e.statusCode).send({
        error:
          e.statusCode === 429
            ? "Too many requests. Try again shortly."
            : "Invalid request.",
      });
    fail(e);
    return res.code(503).send({ error: "Service unavailable. Try again." });
  },
);
app.get("/api/health", async () => ({ status: "ok" }));
const restricted = { preHandler: auth },
  ops = { preHandler: [auth, admin] };
for (const path of ["signup", "login"]) {
  app.post(
    "/api/auth/" + path,
    { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } },
    async (req, res) => {
      const { name, email, password } = z
        .object({
          name: z.string().trim().min(2).max(40).optional(),
          email: z.string().trim().toLowerCase().email().max(254),
          password: z.string().min(8).max(128),
        })
        .parse(req.body);
      let u;
      if (path === "signup") {
        if (!name) return res.code(400).send({ error: "Enter your name." });
        [u] =
          await sql`insert into users(name,email,password_hash) values(${name},${email},${await argon.hash(password, { type: argon.argon2id })}) returning id,email,name,role`;
      } else {
        const [row] = await sql`select * from users where email=${email}`;
        if (!row || !(await argon.verify(row.password_hash, password)))
          return res.code(401).send({ error: "Incorrect email or password." });
        u = { id: row.id, email: row.email, name: row.name, role: row.role };
      }
      const token = app.jwt.sign({ ...u });
      const secure =
        req.headers["x-forwarded-proto"] === "https" ||
        req.headers.origin?.startsWith("https:") ||
        origins[0].startsWith("https:");
      res.setCookie("session", token, {
        httpOnly: true,
        sameSite: "strict",
        secure,
        path: "/",
        maxAge: 3600,
      });
      return { token, user: u };
    },
  );
}
app.get("/api/auth/session", async (req) => {
  try {
    await req.jwtVerify();
    const { id, email, name, role } = user(req);
    return { id, email, name, role };
  } catch {
    return null;
  }
});
app.get("/api/auth/me", restricted, async (req) => {
  const { id, email, name, role } = user(req);
  return { id, email, name, role };
});
app.post("/api/auth/logout", async (req, res) => {
  const secure =
    req.headers["x-forwarded-proto"] === "https" ||
    req.headers.origin?.startsWith("https:") ||
    origins[0].startsWith("https:");
  res.clearCookie("session", {
    path: "/",
    httpOnly: true,
    sameSite: "strict",
    secure,
  });
  return { ok: true };
});
app.get("/api/matches", async () => orm.select().from(matches));
const base = "/api/matches/:id/";
app.get(base + "balls", async (req) => {
  const since = z
    .string()
    .refine(valid)
    .parse((req.query as { since?: string }).since ?? "0");
  return {
    balls: (
      await sql`select data from balls where match_id='demo' and seq>${+since} order by seq`
    ).map((r) => r.data),
  };
});
app.get(base + "snapshot", async () =>
  sql.begin("isolation level repeatable read read only", async (t) => {
    const [m] =
      await t`select latest_seq seq,current_cycle cycle,venue from matches where id='demo'`;
    const balls =
      await t`select data,text,provider from balls left join commentaries on balls.match_id=commentaries.match_id and seq=ball_seq where balls.match_id='demo' and cycle=${m.cycle} order by seq`;
    const summaries =
      await t`select * from innings_summaries where match_id='demo' order by created_at desc limit 2`;
    return {
      ...m,
      balls: balls.map((r) => ({
        ...r.data,
        commentary: r.text,
        provider: r.provider,
      })),
      summaries,
    };
  }),
);
app.get(base + "leaderboard", async () =>
  board(
    sql,
    (await sql`select current_cycle c from matches where id='demo'`)[0].c,
  ),
);
app.get(
  base + "predictions",
  restricted,
  async (req) =>
    sql`select * from predictions where user_id=${user(req).id} and match_id='demo' and cycle=(select current_cycle from matches where id='demo') order by innings desc,over_number desc`,
);
app.post(base + "predictions", restricted, async (req, res) => {
  const p = z
    .object({
      innings: z.number().int(),
      over: z.number().int(),
      bucket: z.enum(["0-5", "6-10", "11+"]),
      cycle: z.number().int().positive().optional(),
    })
    .parse(req.body);
  const result = await sql.begin(async (t) => {
    const m = await current(t),
      next = upcoming(m.simulation_state);
    if (
      next?.innings !== p.innings ||
      next.over !== p.over ||
      (p.cycle !== undefined && p.cycle !== m.current_cycle)
    )
      return null;
    return (
      await t`insert into predictions(user_id,match_id,cycle,innings,over_number,bucket) values(${user(req).id},'demo',${m.current_cycle},${p.innings},${p.over},${p.bucket}) returning *`
    )[0];
  });
  return (
    result ??
    res.code(409).send({ error: "Prediction locked. Try the next over." })
  );
});
app.get(
  base + "chat",
  async () =>
    sql`select chat_messages.id,name,text,chat_messages.created_at from chat_messages join users on users.id=user_id where match_id='demo' order by chat_messages.created_at desc limit 60`,
);
// Atomic Redis sliding-window rate limiter: max 5 chat messages per user in any 10-second window.
const rolling = `local t=redis.call('TIME')
local now=t[1]*1000+math.floor(t[2]/1000)
redis.call('ZREMRANGEBYSCORE',KEYS[1],0,now-10000)
if redis.call('ZCARD',KEYS[1])>=5 then return 10000+tonumber(redis.call('ZRANGE',KEYS[1],0,0,'WITHSCORES')[2])-now end
redis.call('ZADD',KEYS[1],now,ARGV[1])
redis.call('PEXPIRE',KEYS[1],10000)
return 0`;
app.post(base + "chat", restricted, async (req, res) => {
  const { text, id } = z
    .object({
      text: z.string().trim().min(1).max(280),
      id: z.uuid().default(() => crypto.randomUUID()),
    })
    .parse(req.body);
  const u = user(req);
  async function previous() {
    const [prior] =
      await sql`select id,text,created_at,user_id from chat_messages where id=${id} and match_id='demo'`;
    if (!prior) return;
    if (prior.user_id !== u.id || prior.text !== text)
      return res.code(409).send({ error: "Message ID already used." });
    return { id, text, created_at: prior.created_at, name: u.name };
  }
  // Check idempotent retry first so a re-sent message UUID returns the saved row without charging quota or re-moderating.
  const saved = await previous();
  if (saved || res.sent) return saved;
  const wait = Number(
    await redis.eval(rolling, 1, "chat:" + u.id, crypto.randomUUID()),
  );
  if (wait)
    return res
      .header("retry-after", Math.ceil(wait / 1000))
      .code(429)
      .send({ error: "Message limit reached.", wait });
  if (abusive(text))
    return res
      .code(422)
      .send({ error: "Please keep the conversation respectful." });
  if (!env.AI_KEY)
    return res
      .code(503)
      .send({ error: "Chat is paused until AI moderation is connected." });
  const safe = await request("moderate", { text }).catch(() => null);
  if (safe === null)
    return res
      .code(503)
      .send({ error: "Moderation unavailable. Message was not sent." });
  if (safe !== true)
    return res.code(422).send({ error: "Message rejected by moderation." });
  const inserted = await sql.begin(async (t) => {
    const [row] =
      await t`insert into chat_messages(id,match_id,user_id,text) values(${id},'demo',${u.id},${text}) on conflict(id) do nothing returning id,text,created_at`;
    if (!row) return null;
    const message = { ...row, name: u.name };
    await emit(t, "chat", message);
    return message;
  });
  return inserted ?? previous();
});
app.post(
  base + "ask",
  { config: { rateLimit: { max: 30, timeWindow: 60000 } } },
  async (req) => {
    const { question } = z
      .object({ question: z.string().trim().min(1).max(240) })
      .parse(req.body);
    const [m] =
      await sql`select latest_seq seq,current_cycle cycle,current_innings innings,simulation_state->>'overs' as overs from matches where id='demo'`;
    const fallback = async () =>
      answer(
        question,
        (
          await sql`select data from balls where match_id='demo' and cycle=${m.cycle} and innings=${m.innings} and seq<=${m.seq} order by seq`
        ).map((r) => r.data),
      );
    return {
      answer: env.AI_KEY
        ? await request("ask", { ...m, question }).catch(fallback)
        : await fallback(),
      evidence: m,
    };
  },
);
app.get(base + "ops", ops, async () => ({
  ...(
    await sql`select latest_seq,current_innings,interval_ms,status,simulation_state from matches where id='demo'`
  )[0],
  ...metrics,
  integrations: status(),
  connected: live.count(),
  redis: redis.status,
  commentaryMode: !env.AI_KEY
    ? "offline"
    : env.AI_COMMENTARY === "on"
      ? "continuous"
      : "on demand",
  commentaryUntil:
    redis.status === "ready" ? Number(await redis.get("commentaryUntil")) : 0,
  commentary: redis.status === "ready" ? await commentaryStats() : null,
  queue: redis.status === "ready" ? await queue.getJobCounts() : null,
  failures:
    redis.status === "ready"
      ? await redis.mget("aiFailures", "moderationFailures")
      : null,
  latest: (
    await sql`select data from balls where match_id='demo' order by seq desc limit 1`
  )[0]?.data,
}));
app.post(base + "simulate", ops, async (req, res) => {
  const { action, interval, token, seq } = z
    .object({
      action: z
        .enum([
          "advance",
          "start",
          "speed",
          "scenario",
          "reset",
          "regenerate",
          "commentary",
        ])
        .default("advance"),
      interval: z.number().int().min(100).max(3000).optional(),
      token: z.enum(outcomes).optional(),
      seq: z.number().int().optional(),
    })
    .parse(req.body ?? {});
  if (action === "reset" && env.NODE_ENV === "production")
    return res.code(403).send({ error: "Development only." });
  if (action === "commentary") {
    if (!env.AI_KEY || redis.status !== "ready")
      return res.code(503).send({ error: "Hosted commentary unavailable." });
    if (env.AI_COMMENTARY === "on")
      return res
        .code(409)
        .send({ error: "Continuous commentary already active." });
    const [{ seq }] =
      await sql`select latest_seq seq from matches where id='demo'`;
    const until = seq + 6;
    await redis.set("commentaryUntil", String(until), "EX", 60);
    return { until };
  }
  if (action === "regenerate") {
    const [r] =
      await sql`select data from balls where seq=${seq ?? 0} and match_id='demo'`;
    if (!r) return res.code(404).send({ error: "Unknown ball." });
    if (redis.status !== "ready" || !(await regenerate(r.data)))
      return res
        .code(503)
        .send({ error: "Commentary queue busy. Try again shortly." });
    return { queued: true };
  }
  return (
    (await advance(
      action,
      interval,
      action === "scenario" ? (token ?? "6") : undefined,
    )) ?? { ok: true }
  );
});
app.get("/api/push", async () => ({
  key: pushConfig(env)?.publicKey ?? null,
}));
app.post("/api/push", restricted, async (req, res) => {
  const { endpoint, keys, remove } = subscriptionSchema.parse(req.body);
  if (!remove && !pushConfig(env))
    return res
      .code(503)
      .send({ error: "Background alerts are not configured." });
  if (remove)
    await sql`delete from push_subscriptions where user_id=${user(req).id} and endpoint=${endpoint}`;
  else if (keys) {
    const saved =
      await sql`insert into push_subscriptions values(${endpoint},${user(req).id},${sql.json({ endpoint, keys })}) on conflict(endpoint) do update set subscription_data=excluded.subscription_data where push_subscriptions.user_id=excluded.user_id returning user_id`;
    if (!saved.length)
      return res
        .code(409)
        .send({ error: "Subscription belongs to another account." });
  }
  return { ok: true };
});
await app.listen({
  port: Number(env.PORT || 4000),
  host: env.HOST || "127.0.0.1",
});
// Run independent background loops: match ticking (50 ms check) and transactional outbox relay (40 ms).
// Both are safe across multiple API replicas via PostgreSQL locks.
const timers = [loop(50, () => advance()), loop(40, publish)];
async function stop() {
  timers.forEach(clearInterval);
  live.close();
  await app.close();
  await commentary.close();
  await queue.close();
  await replies.close();
  redis.disconnect();
  await readPool.end();
  await sql.end();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
