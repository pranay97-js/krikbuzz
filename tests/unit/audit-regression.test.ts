import { describe, it, expect } from "vitest";
import {
  deliver,
  initial,
  stats,
  points,
  teams,
  type Outcome,
  type Ball,
} from "../../packages/cricket-engine";
import { answer, abusive, highlights } from "../../packages/shared/answers";
import { lines } from "../../apps/worker/ai";

function play(tokens: Outcome[], s = initial()) {
  const balls: Ball[] = [];
  for (const token of tokens) {
    const d = deliver(s, token, balls.length + 1, 1, "");
    balls.push(d);
    s = d.score;
  }
  return balls;
}

describe("audit regression coverage", () => {
  it("splits combined no-ball batting runs and penalty extra without advancing legal balls", () => {
    const balls = play(["Nb+4", "Nb+1", "Nb+6"]);
    const { s, bat, bowl, extras } = stats(balls);
    expect(s).toMatchObject({
      runs: 14,
      legalBalls: 0,
      overs: "0.0",
      free: true,
    });
    expect(bat[0]).toMatchObject({ r: 5, b: 2, f: 1, six: 0 });
    expect(bat[1]).toMatchObject({ r: 6, b: 1, f: 0, six: 1 });
    expect(bowl[0]).toMatchObject({ r: 14, b: 0, w: 0 });
    expect(extras).toEqual({ Wd: 0, Nb: 3, B: 0, Lb: 0 });
    expect(lines(balls[0])[0]).toContain("No-ball, 4 off the bat");
  });

  it("protects batter on free hit and clears free hit on terminal no-ball chase", () => {
    const freeHit = play(["Nb", "W"]);
    expect(freeHit[1].token).toBe("0");
    expect(freeHit[1].isWicket).toBe(false);
    expect(freeHit[1].score.wickets).toBe(0);

    const chase = play(["Nb"], initial(2, 1));
    expect(chase[0].score.end).toBe(true);
    expect(chase[0].score.free).toBe(false);
    expect(chase[0].score.required).toBe(0);
    expect(chase[0].score.result).toBe(`${teams[1]} won by 10 wickets`);
    expect(lines(chase[0])[0]).not.toMatch(/free hit/i);
  });

  it("swaps incoming batter off strike after a wicket on the last legal ball of an over", () => {
    const balls = play(["0", "0", "0", "0", "0", "W"]);
    expect(balls[5].overEnd).toBe(true);
    // New batter (index 2) took striker slot before end-of-over swap, so index 1 faces next over
    expect(balls[5].score.a).toBe(1);
    expect(balls[5].score.b).toBe(2);
    expect(balls[5].score.bowler).toBe(7);
  });

  it("computes tied result, run-margin win, and partial-over settlement points", () => {
    const tie = play(Array(10).fill("W"), initial(2, 1));
    expect(tie[9].score.result).toBe("Match tied");
    const win = play(Array(10).fill("W"), initial(2, 5));
    expect(win[9].score.result).toBe(`${teams[0]} won by 4 runs`);
    expect(points(0, "0-5")).toBe(10);
    expect(points(5, "6-10")).toBe(3);
    expect(points(6, "0-5")).toBe(3);
    expect(points(10, "11+")).toBe(3);
    expect(points(11, "0-5")).toBe(0);
  });

  it("uses singular grammar in grounded answers and detects spam/Hinglish abuse", () => {
    const balls = play(["Wd", "4", "6", "W"]);
    expect(answer("How many extras?", balls)).toBe("1 extra.");
    expect(answer("How many wickets?", balls)).toBe("1 wicket down.");
    expect(answer("How many sixes?", balls)).toBe("1 six.");
    expect(answer("Who hit the most fours?", balls)).toContain("1 four.");
    expect(highlights(balls)).toHaveLength(3);
    expect(abusive("https://spam.example")).toBeTruthy();
    expect(abusive("aaaaaaaaaa")).toBeTruthy();
    expect(abusive("bhenchod")).toBeTruthy();
    expect(abusive("What a cracking cover drive!")).toBeFalsy();
  });
});
