import { stats, type Ball } from "../cricket-engine";
export const refusal = "I can't determine that from the available match data.";
export function answer(question: string, balls: Ball[]) {
  const q = question
    .toLowerCase()
    .replace(/[?.!]$/, "")
    .trim();
  if (
    /^(who will win( the match)?|what will (the )?(final score|next ball) be)$/.test(
      q,
    )
  )
    return "Future results are unknown.";
  const { bat, s, top, totals, boundaries } = stats(balls),
    last = balls.at(-1);
  if (!last) return "No deliveries yet in this innings.";
  const six = [...bat].sort((a, b) => b.six - a.six)[0],
    w = balls.findLast((b) => b.isWicket),
    n = s.end ? totals.length : Math.floor(s.legalBalls / 6);
  const intents: [RegExp, string][] = [
    [
      /^(who is |who's )?(the )?(top|highest) (run )?scorer$/,
      top.r
        ? top.name + " leads with " + top.r + " runs from " + top.b + " balls."
        : "No batter has scored yet.",
    ],
    [
      /^(what is |what's )?(the )?(current )?(run rate|crr)$/,
      "Current run rate is " + s.runRate + " per over.",
    ],
    [
      /^how many wickets( have fallen| are down)?$/,
      s.wickets + " wickets down.",
    ],
    [
      /^who (has )?(hit|struck) (the )?most sixes$/,
      six.six ? six.name + " has hit " + six.six + " sixes." : "No sixes yet.",
    ],
    [
      /^how many sixes( have been hit)?$/,
      bat.reduce((n, p) => n + p.six, 0) + " sixes.",
    ],
    [
      /^(what happened in|how many runs( were scored)? in) (the )?last over$/,
      n
        ? "Over " +
          n +
          " produced " +
          totals[n - 1] +
          " runs and " +
          balls.filter((b) => b.over === n && b.isWicket).length +
          " wickets."
        : "No completed over yet.",
    ],
    [
      /^(what is |what's )?(the )?(current )?partnership$/,
      s.partnership + " runs from " + s.standBalls + " legal balls.",
    ],
    [/^who is (currently )?bowling$/, "Last delivery by " + last.bowler + "."],
    [
      /^how many balls( are)? (remaining|left)$/,
      (s.end ? 0 : 120 - s.legalBalls) + " legal balls remaining.",
    ],
    [
      /^(what is |what's )?(the )?(required run rate|rrr)$/,
      s.target && !s.end
        ? "Required rate is " + s.required + " per over."
        : "No active chase.",
    ],
    [
      /^which over was (the )?most expensive$/,
      "Over " +
        (totals.indexOf(Math.max(...totals)) + 1) +
        " with " +
        Math.max(...totals) +
        " runs so far.",
    ],
    [
      /^how many boundaries( have been scored| have been hit)?$/,
      boundaries + " boundaries.",
    ],
    [
      /^who took (the )?last wicket$/,
      w ? w.bowler + " bowled " + w.striker + "." : "No wickets yet.",
    ],
    [
      /^what happened in (the )?last (six|6) balls$/,
      "Latest deliveries (oldest first) — " +
        balls
          .slice(-6)
          .map((d) => d.token)
          .join(", ") +
        ".",
    ],
  ];
  return intents.find(([pattern]) => pattern.test(q))?.[1] ?? refusal;
}
export function highlights(balls: Ball[]) {
  const { top, bowl, totals } = stats(balls),
    best = bowl.sort((a, b) => b.w - a.w || a.r - b.r)[0];
  return [
    top.name + " · " + top.r + " off " + top.b,
    "Over " +
      (1 + totals.indexOf(Math.max(...totals))) +
      " · " +
      Math.max(...totals) +
      " runs",
    best.name + " · " + best.w + "/" + best.r,
  ];
}
export const abusive = (text: string) =>
  /(?:fuck|bitch|asshole|idiot|stupid|moron|bastard|kill you|go die|kys\b|chuti+ya|madar(?:ch|c)od|bhenchod|bhosd|चूतिया|मादरचोद|https?:|(.)\1{9})/iu.test(
    text.normalize("NFKC"),
  );
