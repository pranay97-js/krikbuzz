import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Tooltip,
  XAxis,
  LineChart,
  Line,
  YAxis,
  CartesianGrid,
} from "recharts";
import { stats } from "../../../packages/cricket-engine";
import { ChartNoAxesColumn } from "lucide-react";
import { useLive } from "./live";
export default function Chart({
  full = false,
  innings,
}: {
  full?: boolean;
  innings?: number;
}) {
  const balls = useLive((s) => s.balls),
    a = balls.filter((x) => x.innings === (innings || balls.at(-1)!.innings)),
    { totals, boundaries, dots, s } = stats(a);
  const data = totals.map((runs, i) => ({
    over: i + 1,
    runs,
    wickets: a.filter((x) => x.isWicket && x.over === i + 1).length,
  }));
  const worm = Array.from({ length: 21 }, (_, i) => {
    const total = (n: number) =>
      i === 0
        ? 0
        : balls.findLast((b) => b.innings === n && b.over === i)?.score.runs;
    return {
      over: i,
      Mumbai: total(1),
      Delhi: total(2),
      pace: s.target ? (s.target * i) / 20 : undefined,
    };
  });
  const tip = (
    <Tooltip
      contentStyle={{ background: "#0D151E", borderColor: "#283746" }}
      labelFormatter={(x) => "Over " + x}
      cursor={{ fill: "#ffffff08" }}
    />
  );
  return (
    <section>
      <h2>
        <ChartNoAxesColumn />
        Momentum
      </h2>
      <div className="pad">
        <p>Runs per over</p>
        <ResponsiveContainer width="100%" height={150}>
          <BarChart data={data}>
            <CartesianGrid vertical={false} stroke="#283746" />
            <XAxis dataKey="over" fontSize={11} stroke="#A3B2C1" />
            <YAxis width={22} fontSize={11} stroke="#A3B2C1" />
            {tip}
            <Bar
              dataKey="runs"
              fill="#5DDDF5"
              maxBarSize={26}
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
            <Bar
              dataKey="wickets"
              fill="#FF5968"
              maxBarSize={7}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
        <p className="spread">
          <span>
            Boundaries <b>{boundaries}</b>
          </span>
          <span>
            Dots <b>{dots}%</b>
          </span>
        </p>
        {full && (
          <>
            <h3>Cumulative runs</h3>
            <p>Mumbai in cyan · Delhi in lime · Target pace in amber</p>
            <ResponsiveContainer width="100%" height={210}>
              <LineChart data={worm}>
                <XAxis dataKey="over" />
                <YAxis width={36} />
                {tip}
                {["Mumbai", "Delhi", "pace"].map((k, i) => (
                  <Line
                    key={k}
                    dataKey={k}
                    stroke={["#5DDDF5", "#C1F75A", "#FFBE55"][i]}
                    dot={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
            <p>Scoring distribution</p>
            {["0", "1", "2", "3", "4", "6"].map((k) => (
              <div className="spread" key={k}>
                {k} {k === "1" ? "run" : "runs"}{" "}
                <meter
                  min="0"
                  max={a.length}
                  value={a.filter((b) => b.token === k).length}
                />
                {a.filter((b) => b.token === k).length}
              </div>
            ))}
            <p>
              {data
                .map(
                  (x) =>
                    "Over " +
                    x.over +
                    " · " +
                    x.runs +
                    " runs, " +
                    x.wickets +
                    " wickets",
                )
                .join(" / ")}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
