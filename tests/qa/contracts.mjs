import "dotenv/config";
import { writeFileSync } from "node:fs";
import postgres from "postgres";
import WebSocket from "ws";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { isDeepStrictEqual as same } from "node:util";
const hosts = process.env.HUBS.split(",");
if (
  hosts.join() !== "http://127.0.0.1:4510,http://127.0.0.1:4511" ||
  !process.env.DATABASE_URL.includes("127.0.0.1:5559/")
)
  throw Error("Isolated lab required");
const sql = postgres(process.env.DATABASE_URL),
  checks = [],
  begin = Date.now(),
  events = [],
  sockets = [];
const check = (name, pass, detail) => {
  checks.push({ name, pass: !!pass, detail });
  if (!pass) console.log("FAIL", name, detail);
};
const call = async (
  path,
  body,
  token,
  i = 0,
  method = body === undefined ? "GET" : "POST",
) => {
  const start = performance.now(),
    res = await fetch(
      hosts[i] +
        "/api/" +
        (path.startsWith("/") ? path.slice(1) : "matches/demo/" + path),
      {
        method,
        headers: {
          ...(token ? { authorization: "Bearer " + token } : {}),
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: body === "bad-json" ? "{" : JSON.stringify(body),
      },
    );
  const data = await res.json();
  if (JSON.stringify(data).includes("password_hash"))
    throw Error("Sensitive field returned");
  return {
    data,
    status: res.status,
    ms: +(performance.now() - start).toFixed(2),
  };
};
const expect = async (name, status, ...args) => {
  const r = await call(...args);
  check(
    name,
    r.status === status &&
      typeof r.data === "object" &&
      (status < 400 || !!r.data.error),
    { status: r.status, ms: r.ms },
  );
  return r.data;
};
const connect = async (i, cursor) => {
  const socket = new WebSocket(
      hosts[i].replace("http", "ws") + "/ws?matchId=demo&since=" + cursor,
    ),
    stream = [];
  sockets.push(socket);
  socket.on("message", (raw) =>
    stream.push({ ...JSON.parse(raw.toString()), time: Date.now() }),
  );
  await once(socket, "open");
  events.push(stream);
  return stream;
};
const until = async (fn, limit = 6000) => {
  const end = Date.now() + limit;
  while (!(await fn()) && Date.now() < end) await wait(30);
};
try {
  const health = await expect("health", 200, "/health");
  check("exact health", same(health, { status: "ok" }));
  const m = (await expect("matches", 200, "/matches"))[0];
  check(
    "demo shape",
    m.id === "demo" &&
      Number.isInteger(m.seq) &&
      m.format === "T20" &&
      m.score.legalBalls >= 0,
  );
  const account = {
    email: crypto.randomUUID() + "@example.test",
    password: crypto.randomUUID(),
    name: "QA Fan",
  };
  const users = [];
  for (let i = 0; i < 4; i++) {
    const u = await expect(
      "signup " + i,
      200,
      "/auth/signup",
      {
        ...account,
        name: "QA Fan " + i,
        email: i
          ? crypto.randomUUID() + "@example.test"
          : " " + account.email.toUpperCase() + " ",
        role: "admin",
      },
      null,
      i % 2,
    );
    check(
      "fan " + i,
      u.user?.role === "fan" &&
        typeof u.token === "string" &&
        Object.keys(u.user).sort().join() === "email,id,name,role",
    );
    users.push(u);
  }
  const login = await expect("login", 200, "/auth/login", account, null, 1);
  check("normalized identity", same(login.user, users[0].user));
  const t = login.token;
  const admin = (
    await expect("admin", 200, "/auth/login", {
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    })
  ).token;
  await expect("duplicate email", 409, "/auth/signup", account);
  for (const field of ["email", "password", "name"])
    await expect("invalid " + field, 400, "/auth/signup", {
      ...account,
      [field]: " ",
    });
  await expect("unknown login", 401, "/auth/login", {
    ...account,
    email: crypto.randomUUID() + "@example.test",
  });
  await expect("wrong password", 401, "/auth/login", {
    ...account,
    password: crypto.randomUUID(),
  });
  await expect("invalid token", 401, "simulate", {}, "invalid");
  await expect("fan 403", 403, "simulate", {}, t, 1);
  await expect("fan ops", 403, "ops", undefined, t);
  for (const path of ["simulate", "predictions", "chat"])
    await expect("guest " + path, 401, path, {});
  for (const path of ["ask", "chat", "predictions", "simulate"]) {
    await expect("bad JSON " + path, 400, path, "bad-json", admin);
    await expect(
      "bad fields " + path,
      400,
      path,
      path === "simulate" ? { action: "unknown" } : {},
      admin,
    );
    await expect(
      "missing match " + path,
      404,
      "/matches/absent/" + path,
      {},
      admin,
    );
    await expect("method " + path, 404, path, {}, admin, 0, "PUT");
  }
  for (const p of ["balls", "leaderboard", "snapshot"])
    await expect("unknown " + p, 404, "/matches/no/" + p);
  for (const v of ["-1", "bad", "1.5", "2147483648"])
    await expect("cursor " + v, 400, "balls?since=" + v);
  for (const v of [0, m.seq - 3]) {
    const r = await expect("balls " + v, 200, "balls?since=" + v);
    check(
      "exclusive ordered " + v,
      r.balls.length >= m.seq - v &&
        r.balls.every((d, i) => d.seq === v + i + 1),
    );
  }
  const streams = await Promise.all([connect(0, 0), connect(1, m.seq)]);
  await until(() =>
    streams[0].some((e) => e.seq === m.seq && e.type === "ball"),
  );
  check(
    "WS since 0",
    streams[0]
      .filter((e) => e.type === "ball")
      .every((d, i) => d.seq === i + 1),
  );
  const bad = new WebSocket(
    hosts[0].replace("http", "ws") + "/ws?matchId=demo&since=-1",
  );
  check(
    "reject invalid WS cursor",
    await new Promise((resolve) => {
      bad.on("error", () => resolve(true));
      bad.on("open", () => {
        bad.close();
        resolve(false);
      });
    }),
  );
  const q = await expect("question", 200, "ask", {
    question: "Who is the top scorer?",
  });
  const truth =
    await sql`select data->>'striker' name,sum((data->>'batterRuns')::int)::int runs from balls where cycle=${q.evidence.cycle} and innings=${q.evidence.innings} and seq<=${q.evidence.seq} group by 1 order by 2 desc`;
  check(
    "top scorer matches SQL",
    truth.some(
      (x) =>
        x.runs === truth[0].runs &&
        q.answer.includes(x.name) &&
        q.answer.includes(
          x.runs + (x.runs === 1 ? " run from " : " runs from "),
        ),
    ) ||
      (truth[0].runs === 0 && q.answer.includes("No batter")),
  );
  for (const text of ["", "   ", "x".repeat(281)])
    await expect("bad chat length " + text.length, 400, "chat", { text }, t);
  const messages = [
    "Excellent batting!",
    "क्या शॉट है!",
    "Kya shot hai bhai!",
    "Great yorker 🏏",
    "Nice one!",
  ];
  for (const [i, text] of messages.entries()) {
    const r = await expect("accepted " + text, 200, "chat", { text }, t, i % 2);
    check(
      "sender and timestamp " + i,
      r.name === login.user.name && Number.isFinite(Date.parse(r.created_at)),
    );
  }
  for (const i of [6, 7])
    await expect(
      "rolling " + i,
      429,
      "chat",
      { text: "Good batting" },
      t,
      i % 2,
    );
  const other = users[1].token;
  await expect(
    "independent quota",
    200,
    "chat",
    { text: "What a match" },
    other,
  );
  const rejected = ["idiot", "kill you", "targeted insult", "aaaaaaaaaaaa"];
  for (const text of rejected)
    await expect("blocked " + text, 422, "chat", { text }, other);
  for (const text of ["malformed", "limited", "timeout"])
    await expect("closed " + text, 503, "chat", { text }, users[2].token);
  const retry = await expect(
    "moderation recovers after timeout",
    200,
    "chat",
    { text: "retry over" },
    users[3].token,
  );
  check(
    "retry persisted once",
    retry.text === "retry over" &&
      (
        await sql`select count(*)::int n from chat_messages where id=${retry.id}`
      )[0].n === 1,
  );
  await wait(10100);
  await expect("window expired", 200, "chat", { text: "Another over" }, t);
  const chat = await expect("history", 200, "chat", undefined, null, 1);
  check(
    "chat cross-hub, no rejected broadcasts",
    streams.every(
      (stream) =>
        messages.every((text) =>
          stream.some((e) => e.type === "chat" && e.text === text),
        ) &&
        !stream.some((e) => e.type === "chat" && rejected.includes(e.text)),
    ) &&
      messages.every((text) => chat.some((e) => e.text === text)) &&
      !chat.some((e) => rejected.includes(e.text)),
  );
  const advance = async (token) =>
    (await call("simulate", { action: "scenario", token }, admin)).data;
  let d = (await call("simulate", { action: "reset" }, admin)).data;
  while (!d.overEnd) d = await advance("0");
  const cycle = d.cycle;
  for (const [ix, values] of [
    [0, 0, 0, 0, 0, 0],
    [1, 1, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 0],
    [1, 1, 1, 2, 2, 2],
    [6, 4, 1, 0, 0, 0],
    [6, 6, 4, 4, 0, 0],
  ].entries()) {
    const over = 2 + ix,
      extra = ix === 2 ? "Wd" : ix === 3 ? "Nb" : null,
      total = [0, 5, 6, 10, 11, 20][ix],
      payload = { cycle, innings: 1, over, bucket: "0-5" };
    if (!ix) {
      for (const changes of [
        { over: 1 },
        { over: 4 },
        { innings: 2 },
        { bucket: "bad" },
        { bucket: undefined },
        { cycle: cycle - 1 },
      ])
        await expect(
          "invalid pick " + JSON.stringify(changes),
          "bucket" in changes ? 400 : 409,
          "predictions",
          { ...payload, ...changes },
          t,
        );
    }
    const tries = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        call("predictions", payload, t, i % 2),
      ),
    );
    check(
      "one of twelve " + over,
      tries.filter((x) => x.status === 200).length === 1 &&
        tries.filter((x) => x.status === 409).length === 11,
    );
    for (const i of [1, 2])
      await expect(
        "pick " + i + "/" + over,
        200,
        "predictions",
        { ...payload, bucket: i === 1 ? "6-10" : "11+" },
        users[i].token,
        i % 2,
      );
    if (extra) await advance(extra);
    else d = await advance(String(values.shift()));
    await expect(
      "locked " + (extra || over),
      409,
      "predictions",
      payload,
      users[3].token,
      1,
    );
    for (const v of values) d = await advance(String(v));
    const rows =
      await sql`select bucket,points,actual_runs from predictions where cycle=${cycle} and over_number=${over}`;
    const key = [
      [10, 3, 0],
      [3, 10, 3],
      [0, 3, 10],
    ][Math.floor(ix / 2)];
    check(
      "settlement " + total,
      d.overEnd &&
        rows.length === 3 &&
        rows.every(
          (r) =>
            r.actual_runs === total &&
            r.points === key[["0-5", "6-10", "11+"].indexOf(r.bucket)],
        ),
      rows,
    );
  }
  const board = await expect("leaderboard", 200, "leaderboard");
  check(
    "ranking",
    board.length === 3 &&
      board[0].points === 32 &&
      board[1].points === 26 &&
      board[1].user_id < board[2].user_id &&
      board.every(
        (r, i) => r.rank === i + 1 && r.correct === 2 && r.accuracy === 33,
      ) &&
      same(board, (await call("leaderboard", undefined, null, 1)).data),
  );
  const delayed = await advance("6"),
    quick = await advance("1"),
    broken = await advance("3");
  await until(() =>
    streams.every((stream) =>
      stream.find((e) => e.type === "commentary" && e.seq === delayed.seq),
    ),
  );
  for (const stream of streams) {
    const relevant = stream.filter(
      (e) =>
        e.type === "commentary" && [delayed.seq, quick.seq].includes(e.seq),
    );
    const first = stream.find(
      (e) => e.type === "ball" && e.seq === delayed.seq,
    );
    check(
      "async reorder " + streams.indexOf(stream),
      first &&
        first.time - Date.parse(delayed.createdAt) < 1000 &&
        relevant[0]?.seq === quick.seq &&
        relevant[1]?.seq === delayed.seq &&
        relevant[1].time - first.time >= 1300,
    );
    check(
      "rank broadcast " + streams.indexOf(stream),
      stream.some((e) => e.type === "leaderboard" && e.rows.length === 3) &&
        stream.some((e) => e.type === "prediction_locked" && e.over === 4),
    );
  }
  for (let n = 0; n < 25 && !d.score.result; n++) d = await advance("W");
  check("completed match", !!d.score.result && d.score.wickets === 10);
  await expect(
    "after match",
    409,
    "predictions",
    { cycle, innings: 2, over: 1, bucket: "11+" },
    t,
  );
  const next = await advance("0");
  check(
    "cycle isolation",
    next.cycle === cycle + 1 &&
      next.seq === d.seq + 1 &&
      !(await call("leaderboard")).data.length &&
      !(await call("predictions", undefined, t)).data.length,
  );
  await until(
    () =>
      streams[0].filter((e) => e.type === "summary" && e.cycle === cycle)
        .length === 2,
  );
  const summary =
    await sql`select * from innings_summaries where cycle=${cycle}`;
  check(
    "both recaps",
    summary.length === 2 &&
      summary.every((r) => r.highlights.length === 3) &&
      streams.every(
        (s) =>
          s.filter((e) => e.type === "summary" && e.cycle === cycle).length ===
          2,
      ),
  );
  check(
    "invalid model fallback",
    (
      await sql`select provider from commentaries where ball_seq=${broken.seq}`
    )[0]?.provider === "fallback",
  );
  await expect("logout", 200, "/auth/logout", {}, t);
} finally {
  sockets.forEach((s) => s.terminate());
  await sql.end();
  writeFileSync(
    process.argv[2],
    JSON.stringify({ duration: Date.now() - begin, checks }, null, 2),
  );
  console.log(checks.length, checks.filter((x) => !x.pass).length);
}
if (checks.some((x) => !x.pass)) process.exitCode = 1;
