import { squads, rate, stats, type Ball } from "../cricket-engine";
export const refusal = "I can't determine that from the available match data.";
function count(n: number, unit: string, plural = unit + "s") {
  return n + " " + (n === 1 ? unit : plural);
}
// Resolve complete normalized questions strictly against persisted innings data so numbers cannot be invented.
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
  const fourCount = Math.max(...bat.map((p) => p.f)),
    leaders = bat.filter((p) => p.f === fourCount),
    extraCount = balls.reduce((v, d) => v + d.extras, 0),
    dots = balls.filter((d) => d.isLegal && !d.runs).length;
  const eligible = bat
      .filter((p) => p.b >= 5)
      .sort((a, b) => b.r / b.b - a.r / a.b),
    best = eligible[0];
  const intents: [RegExp, string][] = [
    [
      /^(what is |what's )?(the )?((current )?score|batting team['’]s total|team total)$/,
      s.runs + "/" + s.wickets + " after " + s.overs + " overs.",
    ],
    [
      /^who is (the (current )?striker|on strike)$/,
      s.end
        ? "Innings complete."
        : squads[s.innings - 1][s.a] + " is on strike.",
    ],
    [
      /^who (has )?hit (the )?most fours$/,
      fourCount
        ? leaders.map((p) => p.name).join(" and ") +
          " · " +
          fourCount +
          (fourCount === 1 ? " four" : " fours") +
          (leaders.length > 1 ? " each." : ".")
        : "No fours yet.",
    ],
    [
      /^how many extras( have been conceded)?$/,
      extraCount + (extraCount === 1 ? " extra." : " extras."),
    ],
    [
      /^how many runs (are )?(needed|required)( to win)?$/,
      s.target && !s.end
        ? count(s.target - s.runs, "run") +
          " needed from " +
          count(120 - s.legalBalls, "legal ball") +
          "."
        : "No active chase.",
    ],
    [/^how many dot balls( were bowled)?$/, count(dots, "dot ball") + "."],
    [
      /^who has (the )?highest strike rate( among eligible batters)?$/,
      best
        ? best.name +
          " · " +
          rate(best.r, best.b, 100) +
          " strike rate (minimum 5 balls faced)."
        : "No batter has faced five balls yet.",
    ],
    [
      /^(who is |who's )?(the )?(top|highest) (run )?scorer$/,
      top.r
        ? top.name +
          " leads with " +
          count(top.r, "run") +
          " from " +
          count(top.b, "ball") +
          "."
        : "No batter has scored yet.",
    ],
    [
      /^(what is |what's )?(the )?(current )?(run rate|crr)$/,
      "Current run rate is " + s.runRate + " per over.",
    ],
    [
      /^how many wickets( have fallen| are down)?$/,
      count(s.wickets, "wicket") + " down.",
    ],
    [
      /^who (has )?(hit|struck) (the )?most sixes$/,
      six.six
        ? six.name + " has hit " + count(six.six, "six", "sixes") + "."
        : "No sixes yet.",
    ],
    [
      /^how many sixes( have been hit)?$/,
      count(
        bat.reduce((n, p) => n + p.six, 0),
        "six",
        "sixes",
      ) + ".",
    ],
    [
      /^(what happened in|how many runs( were scored)? in) (the )?(last|previous) over$/,
      n
        ? "Over " +
          n +
          " produced " +
          count(totals[n - 1], "run") +
          " and " +
          count(
            balls.filter((b) => b.over === n && b.isWicket).length,
            "wicket",
          ) +
          "."
        : "No completed over yet.",
    ],
    [
      /^(what is |what's )?(the )?(current )?partnership$/,
      count(s.partnership, "run") +
        " from " +
        count(s.standBalls, "legal ball") +
        ".",
    ],
    [/^who is (currently )?bowling$/, "Last delivery by " + last.bowler + "."],
    [
      /^how many balls( are)? (remaining|left)$/,
      count(s.end ? 0 : 120 - s.legalBalls, "legal ball") + " remaining.",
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
        count(Math.max(...totals), "run") +
        " so far.",
    ],
    [
      /^how many boundaries( have been scored| have been hit)?$/,
      count(boundaries, "boundary", "boundaries") + ".",
    ],
    [
      /^who took (the )?last wicket$/,
      w ? w.bowler + " bowled " + w.striker + "." : "No wickets yet.",
    ],
    [
      /^what happened in (the )?last (six|6) (balls|deliveries)$/,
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
// Preliminary fast screen for English, Hindi/Hinglish abuse, URLs, and repeated-character spam before calling AI moderation.
export const abusive = (text: string) =>
  /(?:fuck|bitch|asshole|idiot|stupid|moron|bastard|kill you|go die|kys\b|chuti+ya|madar(?:ch|c)od|bhenchod|bhosd|चूतिया|मादरचोद|https?:|(.)\1{9})/iu.test(
    text.normalize("NFKC"),
  );
