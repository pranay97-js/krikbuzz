import { motion } from "motion/react";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowUp,
  ChevronRight,
  MapPin,
  Radio,
  ChartNoAxesColumn,
  ArrowRight,
} from "lucide-react";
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
import {
  teams,
  squads,
  overs,
  rate,
  stats,
  type Ball,
} from "../../../packages/cricket-engine";
import { useLive } from "./live";
export function Emblem({ i }: { i: number }) {
  return (
    <svg className="emblem" viewBox="0 0 100 100" aria-hidden="true">
      {!i ? (
        <g>
          <path
            fill="#2078ED"
            d="M4 48 96 2 75 68Q63 98 32 91L10 85 30 78 6 75 23 68 0 66 35 51Z"
          />
          <path fill="#67D9FF" d="M4 48 96 2 53 38 88 21 73 39 26 58 40 45Z" />
          <circle
            cx="46"
            cy="60"
            r="28"
            fill="#092752"
            stroke="#A5F0FF"
            strokeWidth="3"
          />
          <path
            d="m20 71 15-28h10l1 15 15-15h12L60 71H49l7-15-14 15h-6l-1-14-6 14Z"
            fill="white"
          />
          <path d="M45 82Q61 80 71 69L83 43 66 75Z" fill="#49B3FF" />
        </g>
      ) : (
        <g>
          <path
            fill="#ff5c30"
            d="M2 9 70 24 98 41 83 60 72 52 63 61 70 67 38 93 21 77 50 66 19 63 8 51 39 52 11 42Z"
          />
          <path fill="#ffb34a" d="M2 9 70 24 98 41 60 41 20 29 58 48 15 37Z" />
          <path
            fill="#411925"
            d="M18 22 70 32 87 41 75 42 84 51 69 47 57 58 61 64 32 77 50 60 26 55 59 52Z"
          />
          <path
            fill="#fff5dc"
            d="M26 26 66 32 78 39 65 39 60 44Z M68 48 80 50 71 55 68 60 62 56Z"
          />
        </g>
      )}
    </svg>
  );
}
function Stadium() {
  return (
    <svg
      className="stadium"
      preserveAspectRatio="none"
      viewBox="0 0 1000 300"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="sky" cx=".5" cy=".25" r=".75">
          <stop stopColor="#1c4356" />
          <stop offset="1" stopColor="#0a151e" />
        </radialGradient>
        <radialGradient id="glow">
          <stop stopColor="#e2ffff" stopOpacity=".95" />
          <stop offset=".23" stopColor="#83dcff" stopOpacity=".55" />
          <stop offset="1" stopColor="#3ebfff" stopOpacity="0" />
        </radialGradient>
        <pattern
          id="crowd"
          width="63"
          height="18"
          patternUnits="userSpaceOnUse"
        >
          {Array.from({ length: 50 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 29) % 63}
              cy={(i * i * 3 + i * 5) % 19}
              r={i % 3 === 0 ? 1.2 : 0.7}
              fill={["#94d5ff", "#faffff", "#69a4d9", "#ffa469"][i % 4]}
              opacity={0.15 + (i % 5) * 0.15}
            />
          ))}
        </pattern>
        <linearGradient id="fade">
          <stop stopColor="#071421" stopOpacity=".12" />
          <stop offset=".5" stopColor="#08111c" stopOpacity=".83" />
          <stop offset="1" stopColor="#071421" stopOpacity=".12" />
        </linearGradient>
      </defs>
      <path fill="url(#sky)" d="M0 0H1000V300H0Z" />
      {[0, 1].map((i) => (
        <g key={i} transform={i ? "translate(1000) scale(-1 1)" : ""}>
          <path fill="#94dfff" opacity=".07" d="M35 43 92 60 430 252H120Z" />
          <path stroke="#436378" strokeWidth="6" d="M66 54 48 189" />
          <ellipse fill="url(#glow)" cx="60" cy="49" rx="180" ry="121" />
          <g transform="translate(23 25) rotate(17)">
            {Array.from({ length: 48 }, (_, j) => (
              <rect
                key={j}
                x={(j % 12) * 7}
                y={Math.floor(j / 12) * 7}
                width="5.6"
                height="5.6"
                rx="1"
                fill="#e0faff"
              />
            ))}
          </g>
        </g>
      ))}
      <path
        d="M0 120 Q500 330 1000 120V300H0Z"
        fill="#0b1c2b"
        stroke="#547791"
        strokeWidth="6"
      />
      <path d="M0 123 Q500 333 1000 123V300H0Z" fill="url(#crowd)" />
      {[130, 184, 236].map((y) => (
        <path
          key={y}
          d={"M0 " + y + " q500 193 1000 0"}
          fill="none"
          stroke="#51baff"
          strokeWidth="3"
          opacity=".65"
        />
      ))}
      <path d="M0 0H1000V300H0Z" fill="url(#fade)" />
    </svg>
  );
}
export function Token({ v }: { v: string }) {
  return <span className={"token t" + v}>{v === "0" ? "•" : v}</span>;
}
export function Hero() {
  const { balls, status, flash, venue, notice } = useLive(),
    d = balls.at(-1)!,
    s = d.score;
  const first = balls.findLast((x) => x.innings === 1)?.score;
  const live = ["Live", "Back live"].includes(status);
  return (
    <section className="hero">
      <div className="ground">
        <Stadium />
        <div className="meta">
          <b className={live ? "lime" : ""}>
            <Radio size={16} />
            {status}
          </b>
          <span>T20</span>
          <span>
            <MapPin size={14} />
            {venue}
          </span>
        </div>
        <div className="contest">
          {[0, 1].map((i) => (
            <div key={i} className={"team team" + i}>
              <Emblem i={i} />
              <strong>{teams[i]}</strong>
              <small>
                {s.innings === i + 1
                  ? "Batting"
                  : i
                    ? "Yet to bat"
                    : first?.runs +
                      "/" +
                      first?.wickets +
                      " (" +
                      first?.overs +
                      ")"}
              </small>
            </div>
          ))}
          <div className="score">
            <div className="digits">
              {(s.runs + "/" + s.wickets).split("").map((c, i) => (
                <motion.span
                  key={i + c}
                  initial={flash ? { y: 8, opacity: 0.4 } : false}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.26 }}
                >
                  {c}
                </motion.span>
              ))}
            </div>
            <div className="overs">
              {s.overs} <small>OVERS</small>
            </div>
            <p>
              CRR <b>{s.runRate.toFixed(2)}</b>
              {s.target > 0 && (
                <>
                  {" "}
                  · RRR <b>{s.required.toFixed(2)}</b>
                </>
              )}
            </p>
          </div>
        </div>
        {flash === d.seq && ["W", "6", "4"].includes(d.token) && (
          <div key={flash} aria-hidden="true" className={"take take" + d.token}>
            {d.isWicket
              ? "WICKET · " + d.striker
              : d.token === "6"
                ? "6"
                : "FOUR"}
          </div>
        )}
      </div>
      <div className={s.result ? "matchline result" : "matchline"}>
        {s.result ||
          notice ||
          (s.end
            ? "Innings break · Target " + (s.runs + 1)
            : s.target
              ? "Target " +
                s.target +
                " · Delhi need " +
                (s.target - s.runs) +
                " from " +
                (120 - s.legalBalls) +
                " balls"
              : teams[0] + " batting first")}
      </div>
      <div className="strip">
        <b>Over {d.over}</b>
        <div className="tokens">
          {balls
            .filter((b) => b.innings === d.innings && b.over === d.over)
            .map((b) => (
              <Token key={b.seq} v={b.token} />
            ))}
          {Array.from(
            { length: d.overEnd ? 0 : 6 - (s.legalBalls % 6) },
            (_, i) => (
              <Token key={"e" + i} v="" />
            ),
          )}
        </div>
        <b>
          {d.overTotal} {d.overTotal === 1 ? "run" : "runs"}
        </b>
      </div>
    </section>
  );
}
export function Mini() {
  const { balls } = useLive(),
    d = balls.at(-1)!,
    a = balls.filter((x) => x.innings === d.innings),
    { bat, s, bowl } = stats(a),
    q = bowl.find((p) => p.name === d.bowler)!;
  return (
    <section>
      <h2>
        <Activity />
        At the crease
      </h2>
      <table>
        <thead>
          <tr>
            <th>Batters</th>
            <th>R</th>
            <th>B</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {[s.a, s.b]
            .sort((a, b) => a - b)
            .map((i) => {
              const p = bat[i];
              return (
                <tr key={i}>
                  <td>
                    {p.name}{" "}
                    {i === s.a && !s.end && (
                      <motion.b layoutId="strike" className="lime">
                        ∗
                      </motion.b>
                    )}
                  </td>
                  <td>{p.r}</td>
                  <td>{p.b}</td>
                  <td>{rate(p.r, p.b, 100)}</td>
                </tr>
              );
            })}
        </tbody>
      </table>
      <div className="pair">
        Partnership{" "}
        <b>
          {s.partnership} ({s.standBalls})
        </b>
      </div>
      <table>
        <thead>
          <tr>
            <th>Bowler</th>
            <th>O</th>
            <th>R</th>
            <th>W</th>
            <th>Eco</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{q.name}</td>
            <td>{overs(q.b)}</td>
            <td>{q.r}</td>
            <td>{q.w}</td>
            <td>{rate(q.r, q.b)}</td>
          </tr>
        </tbody>
      </table>
      <div className="pair recent">
        <span>Last six</span>
        <div className="tokens">
          {a.slice(-6).map((b) => (
            <Token key={b.seq} v={b.token} />
          ))}
        </div>
      </div>
      <Link className="foot" to="/scorecard">
        Full scorecard <ArrowRight size={16} />
      </Link>
    </section>
  );
}
export function Momentum({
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
export function Card() {
  const { balls, cycle } = useLive(),
    [tab, choose] = useState(0),
    n = Math.min(tab || balls.at(-1)!.innings, balls.at(-1)!.innings);
  const a = balls.filter((x) => x.innings === n),
    { bat, bowl, s, falls, stands, extras, top } = stats(a);
  const played = bat.slice(0, Math.min(11, 2 + s.wickets));
  return (
    <div className="stack" key={cycle}>
      <section>
        <h2>Scorecard</h2>
        <div className="tabs">
          {teams.map((name, i) => (
            <button
              disabled={i + 1 > balls.at(-1)!.innings}
              key={i}
              className={n === i + 1 ? "active" : ""}
              onClick={() => choose(i + 1)}
            >
              {name}
            </button>
          ))}
        </div>
        <table>
          <thead>
            <tr>
              {["Batter", "R", "B", "4", "6", "SR"].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {played.map((p, i) => (
              <tr key={i}>
                <td className={p === top ? "lime" : ""}>
                  {p.name}
                  {s.a === i && !s.end ? " *" : ""}
                  <small>{p.out || "not out"}</small>
                </td>
                <td>{p.r}</td>
                <td>{p.b}</td>
                <td>{p.f}</td>
                <td>{p.six}</td>
                <td>{rate(p.r, p.b, 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pad">
          <p className="spread">
            Extras{" "}
            <b>
              {Object.entries(extras)
                .map(([k, v]) => k + " " + v)
                .join(" · ")}
            </b>
          </p>
          <h3>
            Total {s.runs}/{s.wickets} ({s.overs})
          </h3>
          <p>
            Did not bat ·{" "}
            {squads[n - 1].slice(played.length).join(", ") || "None"}
          </p>
        </div>
        <table>
          <thead>
            <tr>
              {["Bowler", "O", "M", "R", "W", "Eco"].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bowl.map((q) => (
              <tr key={q.name}>
                <td className={a.at(-1)?.bowler === q.name ? "lime" : ""}>
                  {q.name}
                </td>
                <td>{overs(q.b)}</td>
                <td>{q.m}</td>
                <td>{q.r}</td>
                <td>{q.w}</td>
                <td>{rate(q.r, q.b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pad">
          <h3>Fall of wickets</h3>
          {falls.length
            ? falls.map((v, i) => (
                <p className={i === falls.length - 1 ? "red" : ""} key={v}>
                  {v} · Stand {stands[i]}
                </p>
              ))
            : "No wickets"}
          <p>
            Current stand · {s.partnership} off {s.standBalls}
          </p>
          <svg
            role="img"
            aria-label={
              "Current partnership contributes " +
              s.partnership +
              " of " +
              s.runs +
              " runs"
            }
            width="100%"
            height="6"
          >
            <rect width="100%" height="6" rx="3" fill="#283746" />
            <rect
              width={(100 * s.partnership) / (s.runs || 1) + "%"}
              height="6"
              rx="3"
              fill="#38d996"
            />
          </svg>
        </div>
      </section>
      <Momentum full innings={n} />
    </div>
  );
}
export function Feed() {
  const balls = useLive((s) => s.balls),
    [count, more] = useState(12),
    [paused, pause] = useState(0);
  return (
    <section>
      <h2>
        <Radio />
        Live commentary
        <Link to="/scorecard" aria-label="View scorecard">
          <ChevronRight />
        </Link>
      </h2>
      {paused > 0 && (
        <button
          className="foot"
          onClick={() => {
            pause(0);
            document.getElementById("feed")!.scrollTop = 0;
          }}
        >
          <ArrowUp size={16} /> {balls.at(-1)!.seq - paused} new · Latest
        </button>
      )}
      <div
        id="feed"
        onScroll={(e) =>
          pause(
            e.currentTarget.scrollTop > 60 ? paused || balls.at(-1)!.seq : 0,
          )
        }
      >
        {balls
          .filter((b) => !paused || b.seq <= paused)
          .slice(-count)
          .reverse()
          .map((b) => (
            <article key={b.seq}>
              <div>
                <strong>{b.score.overs}</strong>
                <Token v={b.token} />
              </div>
              <div>
                <strong>
                  {b.bowler} to {b.striker}
                </strong>
                <p>
                  {b.commentary ||
                    (b.isWicket
                      ? "Bowled"
                      : b.token === "0"
                        ? "Dot ball"
                        : b.extras
                          ? "One extra"
                          : b.runs === 1
                            ? "Single"
                            : b.runs + " runs")}
                </p>
                <small>
                  {new Date(b.createdAt).toLocaleTimeString()} · {b.score.runs}/
                  {b.score.wickets}
                  {b.provider && " · "}
                  {b.provider === "fallback" ? "Scorecard" : b.provider}
                  {b.score.end
                    ? " · Innings end"
                    : b.overEnd
                      ? " · End of over"
                      : ""}
                </small>
              </div>
            </article>
          ))}
        {count < balls.length && (
          <button className="foot" onClick={() => more(count + 20)}>
            Load earlier deliveries
          </button>
        )}
      </div>
    </section>
  );
}
