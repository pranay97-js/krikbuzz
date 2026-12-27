import { useState, useEffect, useRef, type FormEvent } from "react";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import {
  Target,
  LockKeyhole,
  Trophy,
  MessagesSquare,
  Send,
  Mic,
  Volume2,
  AudioLines,
  Eye,
  X,
  Bell,
  BellRing,
  Square,
  ChevronRight,
} from "lucide-react";
import { useLive, api, query } from "./live";
import { upcoming, buckets } from "../../../packages/cricket-engine";
const login = () => useLive.setState({ auth: true });
export function Auth() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [signup, toggle] = useState(false),
    [show, reveal] = useState(false),
    [error, warn] = useState("");
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm({ shouldUnregister: true });
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const close = () => useLive.setState({ auth: false });
  return (
    <dialog ref={dialog} onClose={close}>
      <form
        className="stack"
        onSubmit={handleSubmit(async (data) => {
          try {
            const { user } = await api(
              "/api/auth/" + (signup ? "signup" : "login"),
              data,
            );
            useLive.setState({ user });
            close();
          } catch (e) {
            warn((e as Error).message);
          }
        })}
      >
        <div className="spread">
          <h2>{signup ? "Join Krikbuzz" : "Sign in"}</h2>
          <button type="button" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {signup && (
          <label>
            Name
            <input
              required
              minLength={2}
              maxLength={40}
              {...register("name")}
            />
          </label>
        )}
        <label>
          Email
          <input required type="email" {...register("email")} />
        </label>
        <label>
          Password · 8+ characters
          <span className="row">
            <input
              required
              type={show ? "text" : "password"}
              minLength={8}
              {...register("password")}
            />
            <button
              aria-label="Show password"
              type="button"
              onClick={() => reveal(!show)}
            >
              <Eye />
            </button>
          </span>
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={isSubmitting} className="primary">
          {signup ? "Create account" : "Sign in"}
        </button>
        <button
          type="button"
          onClick={() => {
            toggle(!signup);
            warn("");
          }}
        >
          {signup ? "Already a fan? Sign in" : "New here? Create an account"}
        </button>
      </form>
    </dialog>
  );
}
type Pick = {
  innings: number;
  over_number: number;
  bucket: string;
  status: string;
  actual_runs: number;
  points: number;
};
export function Arena() {
  const { user, balls, cycle } = useLive(),
    s = balls.at(-1)!.score,
    next = upcoming(s);
  const [choice, pick] = useState(""),
    [error, warn] = useState(""),
    [busy, pending] = useState(false);
  const { data = [] } = useQuery<Pick[]>({
    queryKey: ["predictions", user?.id, cycle],
    queryFn: () => api("predictions"),
    enabled: !!user,
  });
  const chosen = data.find(
    (p) => p.innings === next?.innings && p.over_number === next.over,
  );
  const locked = data.find((p) => p.status === "pending" && p !== chosen);
  const result = data.find((p) => p.status === "settled");
  async function submit() {
    if (!user) return login();
    pending(true);
    warn("");
    try {
      await api("predictions", { ...next, cycle, bucket: choice });
      pick("");
      await query.invalidateQueries({ queryKey: ["predictions"] });
    } catch (e) {
      warn((e as Error).message);
    } finally {
      pending(false);
    }
  }
  return (
    <section className="arena">
      <h2>
        <Target />
        Predict the next over
      </h2>
      <div className="pad stack">
        {next ? (
          <>
            <div className="spread">
              <small>
                INNINGS {next.innings} · OVER {next.over}
              </small>
              <LockKeyhole size={15} />
            </div>
            <div className="options">
              {buckets.map((v) => (
                <button
                  key={v}
                  aria-pressed={(chosen?.bucket || choice) === v}
                  disabled={!!chosen || busy}
                  onClick={() => pick(v)}
                >
                  {v.replace("-", "–")}
                  <small>RUNS</small>
                </button>
              ))}
            </div>
            <button
              className="primary"
              disabled={!!chosen || busy || !choice}
              onClick={submit}
            >
              <LockKeyhole size={16} />
              {chosen ? "Confirmed · Awaiting result" : "Lock my prediction"}
            </button>
          </>
        ) : (
          <p>No more picks this innings.</p>
        )}
        <small>Correct +10 pts · One bucket away +3</small>
        {locked && (
          <p>
            Locked · {locked.bucket} · {s.overRuns} runs from {s.legalBalls % 6}{" "}
            balls
          </p>
        )}
        {result && (
          <motion.b
            key={result.innings + "-" + result.over_number}
            initial={{ y: 8 }}
            animate={{ y: 0 }}
            className={
              result.points === 10 ? "lime" : result.points ? "amber" : ""
            }
          >
            Over {result.over_number} · {result.bucket} → {result.actual_runs}{" "}
            runs · +{result.points} pts
          </motion.b>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <Link className="foot" to="/leaderboard">
        <Trophy size={16} />
        Leaderboard
        <ChevronRight size={16} />
      </Link>
    </section>
  );
}
type Rank = {
  user_id: string;
  name: string;
  points: number;
  accuracy: number;
  correct: number;
  rank: number;
  movement?: number;
  streak: number;
};
export function Board() {
  const user = useLive((s) => s.user),
    [max, more] = useState(50);
  const {
    data = [],
    isError,
    isLoading,
  } = useQuery<Rank[]>({
    queryKey: ["leaderboard"],
    queryFn: () => api("leaderboard"),
  });
  const me = data.find((r) => r.user_id === user?.id);
  return (
    <section>
      <h2>
        <Trophy />
        Leaderboard
      </h2>
      {me && (
        <div className="pad lime sticky top-16 bg-[#192735]">
          Your rank #{me.rank} · {me.points} points
        </div>
      )}
      {!data.length ? (
        <p className="pad">
          {isError
            ? "Rankings unavailable."
            : isLoading
              ? "Loading rankings…"
              : "No settled predictions yet. Make the first pick."}
        </p>
      ) : (
        data.slice(0, max).map((r) => (
          <motion.div
            layout
            transition={{ duration: 0.36 }}
            className={"spread pad " + (r === me ? "lime" : "")}
            key={r.user_id}
          >
            <b className={r.rank <= 3 ? "amber" : ""}>#{r.rank}</b>
            <span className="avatar">{r.name[0]}</span>
            <span className="grow">
              {r.name}
              <small>
                {r.correct} correct · {r.accuracy}% · {r.streak} streak
              </small>
            </span>
            {!!r.movement && (
              <b>
                {r.movement > 0 ? "↑" : "↓"}
                {Math.abs(r.movement)}
              </b>
            )}
            <b>{r.points} pts</b>
          </motion.div>
        ))
      )}
      {data.length > max && (
        <button onClick={() => more(max + 50)}>More ranks</button>
      )}
      <Link className="foot" to="/predict">
        Make a prediction →
      </Link>
    </section>
  );
}
type Message = { name: string; text: string; id: string; created_at: string };
export function Chat() {
  const { status, user } = useLive(),
    [text, edit] = useState(""),
    [error, warn] = useState(""),
    [busy, sending] = useState(false),
    [seconds, cool] = useState(0),
    [unread, mark] = useState(false);
  // Reuse the same UUID across retries after a network failure so the server deduplicates the message.
  const pendingMessage = useRef<{
    user: string;
    text: string;
    id: string;
  } | null>(null);
  const list = useRef<HTMLDivElement>(null),
    bottom = useRef(true);
  const { data = [], isError } = useQuery<Message[]>({
    queryKey: ["chat"],
    queryFn: () => api("chat"),
  });
  useEffect(() => {
    if (seconds) {
      const t = setTimeout(() => cool(seconds - 1), 1000);
      return () => clearTimeout(t);
    }
  }, [seconds]);
  function latest() {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
    mark(false);
  }
  useEffect(() => {
    if (bottom.current) latest();
    else mark(true);
  }, [data[0]?.id, busy]);
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!user) return login();
    sending(true);
    warn("");
    try {
      if (
        !pendingMessage.current ||
        pendingMessage.current.text !== text ||
        pendingMessage.current.user !== user.id
      )
        pendingMessage.current = {
          text,
          user: user.id,
          id: crypto.randomUUID(),
        };
      await api("chat", { text, id: pendingMessage.current.id });
      pendingMessage.current = null;
      edit("");
      await query.invalidateQueries({ queryKey: ["chat"] });
    } catch (e: any) {
      warn(
        e.message === "Failed to fetch"
          ? "Send unconfirmed. Retry to check delivery."
          : e.message,
      );
      cool(Math.ceil((e.wait || 0) / 1000));
    } finally {
      sending(false);
    }
  }
  return (
    <section>
      <h2>
        <MessagesSquare />
        Fan chat<small>{status}</small>
      </h2>
      <div
        ref={list}
        className="messages pad"
        tabIndex={0}
        role="region"
        aria-label="Chat history"
        onScroll={(e) => {
          const t = e.currentTarget;
          bottom.current = t.scrollHeight - t.scrollTop - t.clientHeight < 20;
          if (bottom.current) mark(false);
        }}
      >
        {!data.length && !busy && (
          <div className="empty">
            {isError ? "Chat unavailable" : "No messages yet"}
          </div>
        )}
        {[...data].reverse().map((m) => (
          <motion.div
            initial={{ opacity: 0.6 }}
            animate={{ opacity: 1 }}
            className="row"
            key={m.id}
          >
            <b className="avatar">{m.name[0]}</b>
            <div>
              <b>{m.name}</b>{" "}
              <small>{new Date(m.created_at).toLocaleTimeString()}</small>
              <p>{m.text}</p>
            </div>
          </motion.div>
        ))}
        {busy && <p>{text} · Sending…</p>}
      </div>
      {unread && (
        <button className="foot" onClick={latest}>
          New messages ↓
        </button>
      )}
      <form className="pad" onSubmit={send}>
        <div className="row">
          <input
            aria-label="Message"
            required
            disabled={busy}
            placeholder="Message fans…"
            value={text}
            onChange={(e) => edit(e.target.value)}
            maxLength={280}
          />
          <button
            className="primary"
            aria-label="Send"
            disabled={!!seconds || busy}
          >
            <Send size={17} />
          </button>
        </div>
        <small>
          {text.length}/280 {seconds > 0 && " · Wait " + seconds + "s"}
        </small>
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  );
}
const prompts = [
  "Who is the top scorer?",
  "What happened in the last over?",
  "How many sixes have been hit?",
  "What is the required run rate?",
  "Who took the last wicket?",
];
const history: {
  question: string;
  answer: string;
  evidence: { overs: string; seq: number; innings: number; cycle: number };
}[] = [];
export function Ask() {
  const cycle = useLive((s) => s.cycle);
  const [q, edit] = useState(""),
    [error, warn] = useState(""),
    [busy, pending] = useState(false),
    [mic, setMic] = useState(false);
  const Speech =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition,
    record = useRef<any>(null);
  useEffect(() => () => record.current?.abort(), []);
  function speak() {
    if (mic) return record.current.stop();
    const r = (record.current = new Speech());
    r.lang = "en-IN";
    r.interimResults = true;
    warn("");
    r.onresult = (e: any) =>
      edit(
        Array.from(e.results, (result: any) => result[0].transcript)
          .join(" ")
          .slice(0, 240),
      );
    r.onerror = (e: any) => {
      setMic(false);
      warn(
        e.error === "not-allowed"
          ? "Microphone access denied. Allow it in your browser or type below."
          : "Voice unavailable. Check microphone permission or type below.",
      );
    };
    r.onend = () => setMic(false);
    setMic(true);
    try {
      r.start();
    } catch {
      setMic(false);
      warn("Could not start the microphone. Type your question below.");
    }
  }
  async function ask(question: string) {
    warn("");
    pending(true);
    try {
      history.unshift({ ...(await api("ask", { question })), question });
      history.splice(12);
      edit("");
    } catch (e) {
      warn((e as Error).message);
    } finally {
      pending(false);
    }
  }
  return (
    <section>
      <h2>
        <AudioLines />
        Ask the match
      </h2>
      <div className="pad stack">
        <p>Current innings · Answers include the over.</p>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(q);
          }}
        >
          <input
            required
            maxLength={240}
            aria-label="Question"
            value={q}
            onChange={(e) => edit(e.target.value)}
            placeholder={mic ? "Listening…" : "Ask a question…"}
          />
          {Speech && (
            <button
              type="button"
              aria-label={mic ? "Stop recording" : "Microphone"}
              className={mic ? "red animate-pulse" : ""}
              onClick={speak}
            >
              {mic ? <Square /> : <Mic />}
            </button>
          )}
          <button
            className="primary"
            aria-label="Ask question"
            disabled={busy || mic}
          >
            <Send size={16} />
          </button>
        </form>
        {mic && (
          <small role="status">Listening… Stop to edit your question.</small>
        )}
        {!Speech && <small>Voice unavailable in this browser.</small>}
        {busy && "Checking the scorecard…"}
        {error && <p role="alert">{error}</p>}
        {prompts.map((p) => (
          <button
            key={p}
            className="prompt"
            disabled={busy}
            onClick={() => ask(p)}
          >
            {p}
          </button>
        ))}
        {history
          .filter((r) => r.evidence.cycle === cycle)
          .map((r, i) => (
            <div className="answer" key={i}>
              <small>{r.question}</small>
              <h3>{r.answer}</h3>
              <div className="spread">
                <small>
                  Innings {r.evidence.innings} · {r.evidence.overs} overs · #
                  {r.evidence.seq}
                </small>
                {"speechSynthesis" in window && (
                  <button
                    aria-label="Read answer"
                    onClick={() =>
                      speechSynthesis.speak(
                        new SpeechSynthesisUtterance(r.answer),
                      )
                    }
                  >
                    <Volume2 />
                  </button>
                )}
              </div>
            </div>
          ))}
      </div>
    </section>
  );
}
export function Alerts() {
  const user = useLive((s) => s.user),
    [on, toggle] = useState(false),
    [message, inform] = useState(""),
    [busy, working] = useState(false);
  const localKey = "wicket-alerts-open";
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => inform(""), 5500);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(
    () =>
      useLive.subscribe((next, last) => {
        if (
          next.flash === last.flash ||
          !next.flash ||
          localStorage.getItem(localKey) !== "on" ||
          !("Notification" in window) ||
          Notification.permission !== "granted"
        )
          return;
        const b = next.balls.at(-1);
        if (!b?.isWicket || b.seq !== next.flash) return;
        navigator.serviceWorker.ready
          .then((reg) =>
            reg.showNotification("WICKET! " + b.striker, {
              body:
                b.bowler +
                " · " +
                b.score.runs +
                "/" +
                b.score.wickets +
                " after " +
                b.score.overs +
                " overs",
              tag: "ball-" + b.seq,
              icon: "/ball.svg",
            }),
          )
          .catch(() =>
            inform(
              "Could not display the wicket alert. Check browser permissions.",
            ),
          );
      }),
    [],
  );
  useEffect(() => {
    navigator.serviceWorker
      ?.getRegistration()
      .then((r) => r?.pushManager?.getSubscription())
      .then((s) => toggle(!!s || localStorage.getItem(localKey) === "on"))
      .catch(() => toggle(false));
  }, []);
  async function click() {
    if (!user) return login();
    if (busy) return;
    working(true);
    try {
      if (localStorage.getItem(localKey) === "on") {
        localStorage.removeItem(localKey);
        toggle(false);
        inform("Wicket alerts off.");
        return;
      }
      if (
        !("Notification" in window) ||
        !("PushManager" in window) ||
        !(await navigator.serviceWorker?.getRegistration())
      )
        throw Error(
          "Push requires a supported browser and the installed service worker.",
        );
      const { key } = await api("/api/push");
      const r = await navigator.serviceWorker.ready,
        old = await r.pushManager.getSubscription();
      if (old) {
        await api("/api/push", { endpoint: old.endpoint, remove: true });
        await old.unsubscribe();
        toggle(false);
        return;
      }

      if ((await Notification.requestPermission()) !== "granted")
        throw Error("Notifications denied. Check browser permissions.");
      if (!key) {
        localStorage.setItem(localKey, "on");
        toggle(true);
        inform("Wicket alerts on while this tab is open.");
        return;
      }
      const sub = await r.pushManager.subscribe({
        applicationServerKey: key,
        userVisibleOnly: true,
      });
      try {
        await api("/api/push", sub.toJSON());
        inform("Background wicket alerts on.");
        toggle(true);
      } catch (e) {
        await sub.unsubscribe();
        throw e;
      }
    } catch (e) {
      alert((e as Error).message);
    } finally {
      working(false);
    }
  }
  return (
    <>
      <button
        disabled={busy}
        aria-label={on ? "Disable wicket alerts" : "Enable wicket alerts"}
        onClick={click}
      >
        {on ? <BellRing className="lime" /> : <Bell />}
      </button>
      {message && (
        <span
          role="status"
          className="fixed top-20 right-4 p-4 bg-[#192735] rounded-lg border border-[#435667]"
        >
          {message}
        </span>
      )}
    </>
  );
}
export function Admin({
  wake,
  enabled,
  toggleWake,
}: {
  wake: string;
  enabled: boolean;
  toggleWake: () => void;
}) {
  const { data, refetch } = useQuery({
    queryKey: ["ops"],
    queryFn: () => api("ops"),
    refetchInterval: 2000,
  });
  return (
    <section>
      <h2>Demo operations</h2>
      <div className="pad stack">
        {"wakeLock" in navigator && (
          <>
            <button
              className="prompt"
              aria-pressed={enabled}
              onClick={toggleWake}
            >
              {enabled
                ? "Stop keeping screen awake"
                : "Keep screen awake for 30 minutes"}
            </button>
            {wake && <small role="status">{wake}</small>}
          </>
        )}
        {data?.commentaryMode === "on demand" && (
          <button
            className="prompt"
            disabled={data.commentaryUntil > data.latest_seq}
            onClick={async () => {
              if (
                !confirm(
                  "Use the configured AI provider for the next six deliveries? Requests and retries may incur charges.",
                )
              )
                return;
              try {
                await api("simulate", { action: "commentary" });
                await refetch();
              } catch (e) {
                alert((e as Error).message);
              }
            }}
          >
            {data.commentaryUntil > data.latest_seq
              ? "AI commentary · " +
                (data.commentaryUntil - data.latest_seq) +
                " left"
              : "Run AI commentary for six deliveries"}
          </button>
        )}
        {["start", "advance", "speed", "scenario", "reset", "regenerate"].map(
          (action) => (
            <button
              className="prompt"
              key={action}
              onClick={async () => {
                if (
                  action === "reset" &&
                  !confirm("Close this development cycle?")
                )
                  return;
                let interval: number | undefined;
                if (action === "speed") {
                  const raw = prompt(
                    "Interval in milliseconds",
                    String(data?.interval_ms ?? 2000),
                  );
                  if (raw === null) return;
                  interval = Number(raw);
                }
                try {
                  await api("simulate", {
                    action,
                    interval,
                    token: "6",
                    seq: data?.latest_seq,
                  });
                  await refetch();
                } catch (e) {
                  alert((e as Error).message);
                }
              }}
            >
              {
                {
                  start: "Start at standard speed",
                  advance: "Advance one ball",
                  scenario: "Trigger six",
                  speed: "Change interval",
                  reset: "Reset development match",
                  regenerate: "Regenerate last commentary",
                }[action]
              }
            </button>
          ),
        )}
        {data && (
          <>
            <h3>Live operations</h3>
            <dl>
              {Object.entries({
                Demo: data.status,
                Delivery: data.latest_seq,
                Innings: data.current_innings,
                Interval: data.interval_ms + " ms",
                "Last tick delay": data.tickDelayMs + " ms",
                "Ticks delayed by a full interval": data.lateTicks,
                Latest: data.latest?.token,
                "Fans on this hub": data.connected,
                Redis: data.redis,
                "Waiting jobs": data.queue?.waiting ?? "Unavailable",
                "Commentary jobs": data.commentary
                  ? data.commentary.depth + " / " + data.commentary.capacity
                  : "Unavailable",
                "Active commentary": data.commentary?.active ?? "Unavailable",
                "Oldest commentary job": data.commentary
                  ? data.commentary.oldestMs + " ms"
                  : "Unavailable",
                "Queue fallbacks": data.commentary?.overflow ?? "Unavailable",
                AI: data.integrations?.ai,
                "Ball commentary": data.commentaryMode,
                "Last broadcast": data.broadcastMs + " ms",
              }).map(([k, v]) => (
                <div className="spread" key={k}>
                  <dt>{k}</dt>
                  <dd>{String(v)}</dd>
                </div>
              ))}
            </dl>
            <details>
              <summary>Diagnostics and recent errors</summary>
              <pre className="whitespace-pre-wrap">
                {JSON.stringify(data, null, 2)}
              </pre>
            </details>
          </>
        )}
      </div>
    </section>
  );
}
