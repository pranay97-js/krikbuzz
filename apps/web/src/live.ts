import { create } from "zustand";
import { QueryClient } from "@tanstack/react-query";
import type { Ball } from "../../../packages/cricket-engine";
export const query = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
export const base = "/api/matches/demo/";
export async function api<T = any>(path: string, data?: object): Promise<T> {
  const r = await fetch(
    path.startsWith("/") ? path : base + path,
    data
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  const json = await r.json();
  if (!r.ok) {
    if (r.status === 401 && useLive.getState().user)
      useLive.setState({ user: null, auth: true });
    throw Object.assign(Error(json.error || "Please retry."), json);
  }
  return json;
}
export type User = { name: string; id: string; role: string };
export type Summary = {
  cycle: number;
  innings: number;
  summary: string;
  provider: string;
  highlights: string[];
};
type State = {
  balls: Ball[];
  summaries: Summary[];
  status: string;
  venue: string;
  user: User | null;
  auth: boolean;
  flash: number;
  cycle: number;
  seq: number;
  notice: string;
};
export const useLive = create<State>(() => ({
  balls: [],
  summaries: [],
  status: "Connecting",
  venue: "",
  user: null,
  auth: false,
  flash: 0,
  cycle: 0,
  seq: 0,
  notice: "",
}));
const set = useLive.setState,
  get = useLive.getState;
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open("stadium", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("scores");
  req.onsuccess = () => resolve(req.result);
  req.onerror = reject;
});
// Keep only the public match snapshot in IndexedDB so offline reloads never cache private auth or chat data.
async function save() {
  const { balls, summaries, venue, cycle, seq } = get();
  (await db)
    .transaction("scores", "readwrite")
    .objectStore("scores")
    .put({ balls, summaries, venue, cycle, seq }, "demo");
}
let cachedOnly = false;
let ws: WebSocket,
  retry = 0,
  timer: number,
  beat: number,
  back: number;
const invalidate = (key: string) =>
  query.invalidateQueries({ queryKey: [key] });
export async function connect() {
  clearTimeout(timer);
  if (!get().seq) {
    try {
      set(await api("snapshot"));
      void save().catch(() => {});
    } catch {
      try {
        const cached = await new Promise<State>(async (resolve, reject) => {
          try {
            const r = (await db)
              .transaction("scores")
              .objectStore("scores")
              .get("demo");
            r.onsuccess = () => resolve(r.result);
            r.onerror = reject;
          } catch {
            reject();
          }
        });
        if (cached) {
          cachedOnly = true;
          set({ ...cached, status: "You're offline." });
        }
      } catch {}
    }
  }
  if (!navigator.onLine) {
    set({ status: "You're offline." });
    return;
  }
  const socket = (ws = new WebSocket(
    (location.protocol === "https:" ? "wss://" : "ws://") +
      location.host +
      "/ws?matchId=demo&since=" +
      get().seq,
  ));
  let high = 0,
    missed = 0;
  const reset = () => {
    clearTimeout(beat);
    beat = window.setTimeout(() => socket.close(), 32000);
  };
  reset();
  function ready() {
    const recovering = !!retry || get().status.startsWith("Catching");
    cachedOnly = false;
    retry = 0;
    set({
      status: recovering ? "Back live" : "Live",
      notice: missed
        ? "Recovered " + missed + (missed === 1 ? " delivery" : " deliveries")
        : "",
    });
    clearTimeout(back);
    back = window.setTimeout(() => {
      if (get().status === "Back live") set({ status: "Live", notice: "" });
    }, 1800);
    for (const k of ["predictions", "leaderboard", "chat"]) void invalidate(k);
    if (recovering || get().balls.some((b) => !b.commentary))
      api("snapshot")
        .then((r) => {
          if (r.cycle === get().cycle)
            set({
              summaries: r.summaries,
              balls: get().balls.map(
                (d) =>
                  r.balls.find((b: Ball) => b.seq === d.seq && b.commentary) ||
                  d,
              ),
            });
        })
        .catch(() => {});
  }
  socket.onmessage = (e) => {
    if (socket !== ws) return;
    reset();
    const d = JSON.parse(e.data),
      s = get();
    if (d.type === "error") {
      if (d.code === "INVALID_CURSOR") set({ seq: 0 });
      set({ status: "Reconnecting", notice: d.message });
      return;
    }
    if (d.type === "match_snapshot") {
      high = d.seq;
      missed = d.missing;
      if (d.missing)
        set({ status: "Catching up on " + d.missing + " deliveries" });
      else ready();
    }
    if (d.type === "ball") {
      // Only consecutive, newly applied ball events advance the client cursor; gaps trigger a clean reconnect replay.
      if (d.seq <= s.seq) return;
      if (d.seq !== s.seq + 1) {
        socket.close();
        return;
      }
      const changed = d.cycle !== s.cycle;
      set({
        balls: changed ? [d] : [...s.balls, d],
        seq: d.seq,
        cycle: d.cycle,
        flash: d.seq > high ? d.seq : 0,
        notice: changed
          ? "New match · Cycle " + d.cycle
          : s.status === "Back live"
            ? s.notice
            : "",
      });
      if (changed || d.overEnd || d.score.end) {
        void invalidate("predictions");
        if (changed) void invalidate("leaderboard");
      }
      if (d.seq === high) ready();
      if (d.seq >= high) void save().catch(() => {});
    }
    if (d.type === "commentary") {
      if (s.balls.some((b) => b.seq === d.seq)) {
        set({
          balls: s.balls.map((b) =>
            b.seq === d.seq
              ? { ...b, commentary: d.commentary, provider: d.provider }
              : b,
          ),
        });
        void save().catch(() => {});
      }
    }
    if (d.type === "chat") void invalidate("chat");
    if (d.type === "summary")
      set({ summaries: [d, ...s.summaries].slice(0, 2) });
    if (d.type === "leaderboard" && (!d.cycle || d.cycle === s.cycle))
      query.setQueryData(["leaderboard"], d.rows);
    if (d.type === "prediction_result") void invalidate("predictions");
  };
  socket.onclose = () => {
    if (socket !== ws) return;
    clearTimeout(beat);
    set({
      status:
        navigator.onLine && !cachedOnly ? "Reconnecting" : "You're offline.",
    });
    timer = window.setTimeout(
      connect,
      Math.min(12000, 400 * 2 ** retry++) + Math.random() * 400,
    );
  };
}
window.addEventListener("offline", () => {
  ws?.close();
  set({ status: "You're offline." });
});
window.addEventListener("online", () => {
  ws?.close();
  void connect();
});
api("/api/auth/session")
  .then((user) => set({ user }))
  .catch(() => {});
void connect();
