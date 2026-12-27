import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { BrowserRouter, NavLink, Link, useLocation } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import {
  Radio,
  TableProperties,
  Target,
  MessagesSquare,
  AudioLines,
  Trophy,
  UserRound,
  Settings,
} from "lucide-react";
import { useLive, query, api } from "./live";
import { Mini, Hero, Feed, Momentum, Card } from "./Score";
import { Admin, Arena, Auth, Board, Chat, Ask, Alerts } from "./Fans";
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./style.css";
const links = [
  ["/", "Live matches", "Live", Radio],
  ["/scorecard", "Scorecard", "Scorecard", TableProperties],
  ["/predict", "Predictions", "Predict", Target],
  ["/leaderboard", "Leaderboard", "Ranks", Trophy],
  ["/chat", "Fan chat", "Chat", MessagesSquare],
  ["/ask", "Ask the match", "Ask", AudioLines],
] as const;
function Nav({ mobile = false }) {
  return (
    <nav className={mobile ? "mobile" : "desktop"}>
      {links
        .filter((_, i) => (mobile ? i !== 3 : i < 4))
        .map(([url, title, short, Icon]) => (
          <NavLink key={url} to={url}>
            <Icon size={18} />
            {mobile ? short : title}
          </NavLink>
        ))}
    </nav>
  );
}
function App() {
  const { balls, auth, user, status, summaries } = useLive(),
    d = balls.at(-1),
    s = d?.score,
    path = useLocation().pathname,
    live = path === "/";
  const ok = status === "Live" || status === "Back live";
  const [until, setUntil] = useState(0);
  const [wake, setWake] = useState("");
  const operator = user?.role === "admin";
  useEffect(() => {
    if (!operator || !until) {
      setUntil(0);
      setWake("");
      return;
    }
    let lock: WakeLockSentinel | undefined;
    let version = 0;
    async function sync() {
      const request = ++version;
      if (Date.now() >= until) return setUntil(0);
      if (document.hidden) {
        setWake("Paused while this tab is hidden.");
        return;
      }
      setWake("Requesting screen wake lock…");
      try {
        const next = await navigator.wakeLock.request("screen");
        if (request !== version) return void next.release().catch(() => {});
        lock = next;
        setWake("Screen awake while this tab is visible.");
        next.addEventListener(
          "release",
          () => {
            if (request === version)
              setWake("Browser released the screen lock. Stop and retry.");
          },
          { once: true },
        );
      } catch {
        if (request === version)
          setWake(
            "Screen lock unavailable. Check browser permissions and battery saver.",
          );
      }
    }
    void sync();
    document.addEventListener("visibilitychange", sync);
    const timer = setTimeout(
      () => setUntil(0),
      Math.max(0, until - Date.now()),
    );
    return () => {
      version++;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
      void lock?.release().catch(() => {});
    };
  }, [operator, until]);
  const page: Record<string, React.ReactNode> = {
    "/scorecard": <Card key={d?.cycle} />,
    "/predict": <Arena key={d?.cycle} />,
    "/leaderboard": <Board />,
    "/chat": <Chat />,
    "/ask": <Ask />,
    "/admin":
      user?.role === "admin" ? (
        <Admin
          wake={wake}
          enabled={!!until}
          toggleWake={() => setUntil(until ? 0 : Date.now() + 1800000)}
        />
      ) : (
        <section className="pad">Admin access required.</section>
      ),
  };
  return (
    <>
      <header>
        <div className="wrap">
          <Link to="/" className="logo">
            <img src="/ball.svg" alt="" />
            Krikbuzz <em>LIVE</em>
          </Link>
          <Nav />
          <div className="tools">
            <small className={ok ? "lime" : ""} role="status">
              ● {status}
            </small>
            <Alerts />
            {user?.role === "admin" && (
              <Link to="/admin" aria-label="Admin">
                <Settings />
              </Link>
            )}
            <button
              className="signin"
              onClick={async () => {
                if (!user) useLive.setState({ auth: true });
                else if (confirm("Sign out " + user.name + "?")) {
                  await api("/api/auth/logout", {});
                  query.clear();
                  useLive.setState({ user: null });
                }
              }}
            >
              <UserRound size={16} />
              {user ? user.name.split(" ")[0] : "Sign in"}
            </button>
          </div>
        </div>
      </header>
      {auth && <Auth />}
      {!s || !d ? (
        <section className="loading pad">
          <h2>{status}</h2>Waiting for the first delivery.{" "}
          <button onClick={() => location.reload()}>Retry</button>
        </section>
      ) : (
        <>
          <div className={"ticker " + (live ? "home" : "")}>
            <Link to="/">
              {s.innings === 1 ? "MUM" : "DEL"}{" "}
              <b>
                {s.runs}/{s.wickets}
              </b>{" "}
              ({s.overs})
            </Link>
            <small>{status === "Live" ? d.bowler : status}</small>
            <Link aria-label="Leaderboard" to="/leaderboard">
              <Trophy size={18} />
            </Link>
          </div>
          {!ok && (
            <div className="warn">
              {status} · Last updated at{" "}
              {new Date(d.createdAt).toLocaleTimeString()}
            </div>
          )}
          <main className={"wrap " + (live ? "layout" : "detail")}>
            <div className="stack center">
              {live ? (
                <>
                  <Hero />
                  {summaries
                    .filter((r) => r.cycle === d.cycle)
                    .slice(0, 1)
                    .map((r) => (
                      <details key={r.cycle + ":" + r.innings}>
                        <summary>
                          Innings {r.innings} recap · {r.highlights[0]}
                        </summary>
                        <h3>{r.summary}</h3>
                        <small>
                          Match {r.cycle} ·{" "}
                          {r.provider === "fallback"
                            ? "Scorecard summary"
                            : r.provider}
                        </small>
                        {r.highlights.map((v) => (
                          <p key={v}>{v}</p>
                        ))}
                      </details>
                    ))}
                  <Feed key={d.cycle} />
                </>
              ) : (
                page[path] || (
                  <section className="pad">
                    404 · <Link to="/">Return to live match</Link>
                  </section>
                )
              )}
            </div>
            <aside className="stack left">
              <Mini />
              <Momentum />
            </aside>
            <aside className="stack right">
              {path !== "/predict" && <Arena key={d?.cycle} />}
              {path !== "/chat" && <Chat />}
              {path !== "/ask" && <Ask />}
            </aside>
          </main>
        </>
      )}
      <Nav mobile />
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <MotionConfig reducedMotion="user">
    <QueryClientProvider client={query}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </MotionConfig>,
);
