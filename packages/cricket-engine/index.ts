export const teams = ["Mumbai Meteors", "Delhi Falcons"];
export const squads = [
  "Rohan Kale,Vihaan Joshi,Aarav Dey,Kunal Rao,Neel Kumar,Samir Shah,Dhruv Sen,Vikram Jain,Rishi Gill,Manav Roy,Arun Kapoor",
  "Ishan Mehta,Yash Malik,Dev Khanna,Kartik Das,Rahul Bedi,Amit Rana,Kabir Singh,Arjun Patel,Ravi Nair,Aditya Bose,Sahil Khan",
].map((s) => s.split(","));
export const overs = (n: number) => Math.floor(n / 6) + "." + (n % 6);
export const rate = (r: number, b: number, factor = 6) =>
  b ? +((r * factor) / b).toFixed(2) : 0;
export const buckets = ["0-5", "6-10", "11+"];
export const points = (r: number, p: string) =>
  [10, 3, 0][Math.abs(buckets.indexOf(p) - (r <= 5 ? 0 : r <= 10 ? 1 : 2))];
export const outcomes = [
  "0",
  "1",
  "2",
  "3",
  "4",
  "6",
  "W",
  "Wd",
  "Nb",
  "B",
  "Lb",
  "Nb+1",
  "Nb+2",
  "Nb+3",
  "Nb+4",
  "Nb+6",
] as const;
export type Outcome = (typeof outcomes)[number];
// Match-wide outcome draw seeded by sequence so every replay or hub produces the same ball.
export function draw(seed: number): Outcome {
  let x = Math.imul(seed ^ 0x945a, 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  const n = ((x ^ (x >>> 16)) >>> 0) % 1000;
  return outcomes[
    [295, 647, 737, 747, 865, 922, 965, 982, 990, 994, 1000].findIndex(
      (v) => n < v,
    )
  ];
}
export function initial(innings = 1, target = 0) {
  return {
    innings,
    target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: "0.0",
    runRate: 0,
    required: rate(target, 120),
    a: 0,
    b: 1,
    bowler: 6,
    overRuns: 0,
    deliveries: 0,
    free: false,
    end: false,
    result: "",
    partnership: 0,
    standBalls: 0,
  };
}
export type Score = ReturnType<typeof initial>;
export const upcoming = (s: Score) =>
  s.end
    ? s.innings === 1
      ? { innings: 2, over: 1 }
      : null
    : Math.floor(s.legalBalls / 6) + (s.deliveries ? 2 : 1) <= 20
      ? {
          innings: s.innings,
          over: Math.floor(s.legalBalls / 6) + (s.deliveries ? 2 : 1),
        }
      : null;
// Score one delivery purely; callers persist the returned snapshot and event atomically.
export function deliver(
  prev: Score,
  token: Outcome,
  seq: number,
  cycle: number,
  createdAt: string,
) {
  const s = { ...prev };
  if (s.end) throw Error("innings closed");
  // Bowled is not a valid dismissal on a free hit in this simplified T20 ruleset.
  if (s.free && token === "W") token = "0";
  const noBall = token.startsWith("Nb"),
    isLegal = token !== "Wd" && !noBall,
    isWicket = token === "W";
  const batterRuns = Number(noBall ? token.slice(3) : token) || 0,
    extras = +(noBall || ["Wd", "B", "Lb"].includes(token)),
    runs = batterRuns + extras;
  const over = Math.floor(s.legalBalls / 6) + 1,
    delivery = ++s.deliveries;
  const [striker, nonStriker] = [s.a, s.b].map((i) => squads[s.innings - 1][i]),
    bowler = squads[2 - s.innings][s.bowler];
  s.free = noBall || (s.free && !isLegal);
  s.legalBalls += +isLegal;
  s.runs += runs;
  s.overRuns += runs;
  s.partnership += runs;
  s.standBalls += +isLegal;
  if (isWicket) {
    s.wickets++;
    if (s.wickets < 10) s.a = s.wickets + 1;
    s.partnership = s.standBalls = 0;
  }
  // Rotate strike on odd legal totals, or odd batting runs off an illegal delivery.
  const swap = () => {
    [s.a, s.b] = [s.b, s.a];
  };
  if ((isLegal ? runs : batterRuns) % 2) swap();
  const overEnd = isLegal && s.legalBalls % 6 === 0,
    overTotal = s.overRuns;
  if (overEnd) {
    swap();
    s.bowler = 6 + (over % 5);
    s.overRuns = s.deliveries = 0;
  }
  s.overs = overs(s.legalBalls);
  s.runRate = rate(s.runs, s.legalBalls);
  s.required = rate(Math.max(0, s.target - s.runs), 120 - s.legalBalls);
  s.end =
    s.wickets === 10 ||
    s.legalBalls === 120 ||
    (!!s.target && s.runs >= s.target);
  if (s.end) {
    s.free = false;
    s.required = 0;
  }
  if (s.end && s.target)
    s.result =
      s.runs >= s.target
        ? teams[1] + " won by " + (10 - s.wickets) + " wickets"
        : s.runs === s.target - 1
          ? "Match tied"
          : teams[0] + " won by " + (s.target - 1 - s.runs) + " runs";
  return {
    type: "ball" as const,
    matchId: "demo",
    seq,
    cycle,
    createdAt,
    innings: s.innings,
    over,
    delivery,
    striker,
    nonStriker,
    bowler,
    token,
    batterRuns,
    extras,
    runs,
    isLegal,
    isWicket,
    overEnd,
    overTotal,
    score: s,
  };
}
export type Ball = ReturnType<typeof deliver> & {
  commentary?: string;
  provider?: string;
};
export function stats(balls: Ball[]) {
  const s = balls.at(-1)?.score ?? initial();
  const bat = squads[s.innings - 1].map((name) => ({
    name,
    r: 0,
    b: 0,
    f: 0,
    six: 0,
    out: "",
  }));
  const bowl = squads[2 - s.innings].map((name) => ({
    name,
    r: 0,
    b: 0,
    w: 0,
    m: 0,
    used: false,
  }));
  const totals: number[] = [],
    falls: string[] = [],
    stands: number[] = [],
    extras: Record<string, number> = { Wd: 0, Nb: 0, B: 0, Lb: 0 };
  let stand = 0,
    conceded = 0;
  for (const d of balls) {
    const p = bat.find((x) => x.name === d.striker)!,
      q = bowl.find((x) => x.name === d.bowler)!;
    p.r += d.batterRuns;
    p.b += +(d.token !== "Wd");
    p.f += +(d.batterRuns === 4);
    p.six += +(d.batterRuns === 6);
    q.used = true;
    q.b += +d.isLegal;
    q.w += +d.isWicket;
    // Byes and leg byes never count against the bowler, preserving maiden overs.
    const charge = d.batterRuns + +!d.isLegal;
    q.r += charge;
    conceded += charge;
    if (d.overEnd) {
      q.m += +(conceded === 0);
      conceded = 0;
    }
    if (d.extras) extras[d.token.startsWith("Nb") ? "Nb" : d.token]++;
    totals[d.over - 1] = d.overTotal;
    stand += d.runs;
    if (d.isWicket) {
      p.out = "b " + q.name;
      falls.push(
        d.score.runs +
          "–" +
          d.score.wickets +
          " " +
          p.name +
          " (" +
          d.score.overs +
          ")",
      );
      stands.push(stand);
      stand = 0;
    }
  }
  return {
    s,
    bat,
    bowl: bowl.filter((q) => q.used),
    totals,
    falls,
    stands,
    extras,
    top: [...bat].sort((a, b) => b.r - a.r)[0],
    boundaries: bat.reduce((n, p) => n + p.f + p.six, 0),
    dots: rate(
      balls.filter((d) => !d.runs && d.isLegal).length,
      s.legalBalls,
      100,
    ),
  };
}
