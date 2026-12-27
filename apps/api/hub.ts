import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";
import { sql, metrics, fail } from "./store";
import { redis, loop } from "./bus";
import { setTimeout as sleep } from "node:timers/promises";
export const valid = (s: string) => /^\d{1,10}$/.test(s) && +s <= 2147483647;
export function hub(server: Server, origins: string[]) {
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 512,
    perMessageDeflate: false,
  });
  const sub = redis.duplicate();
  sub.on("error", fail);
  sub.on("ready", () => sub.subscribe("demo").catch(fail));
  type Peer = {
    ws: WebSocket;
    last: number;
    busy: boolean;
    pending: Map<number, string>;
    alive: boolean;
    other: string[];
  };
  const peers = new Set<Peer>();
  function send(p: Peer, msg: string) {
    if (p.ws.readyState !== 1) return false;
    if (p.ws.bufferedAmount > 2097152) {
      p.ws.terminate();
      return false;
    }
    p.ws.send(msg);
    return true;
  }
  function rejectPeer(
    p: Peer,
    code: string,
    message: string,
    recoverable = false,
  ) {
    if (send(p, JSON.stringify({ type: "error", code, message, recoverable })))
      p.ws.close(recoverable ? 1011 : 1008, message);
  }
  function apply(p: Peer, n: number, msg: string) {
    if (n <= p.last) return;
    if (n !== p.last + 1) throw Error("gap");
    if (send(p, msg)) p.last = n;
  }
  // Replay historical balls in bounded 256-row pages up to `high`, then drain live Redis arrivals in sequence order.
  async function replay(p: Peer, first = false) {
    if (p.busy) return;
    p.busy = true;
    const start = Date.now();
    try {
      const [m] =
        await sql`select latest_seq,current_cycle,simulation_state from matches where id='demo'`;
      const high = m.latest_seq;
      if (p.last > high) {
        rejectPeer(p, "INVALID_CURSOR", "Cursor ahead of match history.");
        return;
      }
      if (first || high > p.last)
        send(
          p,
          JSON.stringify({
            type: "match_snapshot",
            seq: high,
            cycle: m.current_cycle,
            score: m.simulation_state,
            missing: high - p.last,
          }),
        );
      while (p.last < high && p.ws.readyState === 1) {
        const rows =
          await sql`select seq,data from balls where match_id='demo' and seq>${p.last} and seq<=${high} order by seq limit 256`;
        if (!rows.length) throw Error("missing persisted ball");
        for (const row of rows) {
          while (p.ws.bufferedAmount > 524288 && p.ws.readyState === 1)
            await sleep(20);
          if (p.ws.readyState !== 1) return;
          apply(p, row.seq, JSON.stringify(row.data));
        }
      }
      for (const [n, msg] of [...p.pending].sort(([a], [b]) => a - b)) {
        if (n > p.last + 1) break;
        apply(p, n, msg);
        p.pending.delete(n);
      }
      p.busy = false;
      if (p.pending.size) {
        void replay(p);
        return;
      }
      for (const msg of p.other) send(p, msg);
      p.other = [];
      metrics.replays++;
      metrics.replayMs = Date.now() - start;
    } catch (e) {
      fail(e);
      rejectPeer(
        p,
        "REPLAY_UNAVAILABLE",
        "Replay unavailable. Reconnect to resume.",
        true,
      );
    }
  }
  sub.on("message", (_, raw) => {
    const data = JSON.parse(raw);
    if (data.type === "ball")
      metrics.broadcastMs = Date.now() - Date.parse(data.createdAt);
    for (const p of peers) {
      if (data.type !== "ball") {
        if (p.busy) p.other.push(raw);
        else send(p, raw);
      } else if (data.seq > p.last) {
        if (p.busy || data.seq > p.last + 1) {
          p.pending.set(data.seq, raw);
          void replay(p);
        } else apply(p, data.seq, raw);
      }
      if (p.other.length + p.pending.size > 2000) p.ws.terminate();
    }
  });
  server.on("upgrade", (req, socket, head) => {
    let u: URL;
    try {
      u = new URL(req.url!, "http://localhost");
    } catch {
      return socket.destroy();
    }
    const n = u.searchParams.get("since") ?? "0";
    if (
      u.pathname !== "/ws" ||
      u.searchParams.get("matchId") !== "demo" ||
      !valid(n) ||
      (req.headers.origin && !origins.includes(req.headers.origin))
    )
      return socket.destroy();
    sockets.handleUpgrade(req, socket, head, (ws) => {
      const p: Peer = {
        ws,
        last: +n,
        busy: false,
        pending: new Map(),
        alive: true,
        other: [],
      };
      peers.add(p);
      ws.on("close", () => peers.delete(p));
      ws.on("error", () => ws.terminate());
      ws.on("pong", () => (p.alive = true));
      ws.on("message", () => rejectPeer(p, "READ_ONLY", "Read only"));
      void replay(p, true);
    });
  });
  // Safety net: catch up peers even if a Redis Pub/Sub frame was dropped during restart or reconnect.
  const check = loop(400, async () => {
    if (!peers.size) return;
    const [m] = await sql`select latest_seq from matches where id='demo'`;
    const behind = [...peers].filter((p) => !p.busy && p.last < m.latest_seq);
    if (!behind.length) return;
    const min = Math.min(...behind.map((p) => p.last));
    const rows =
      await sql`select seq,data from balls where match_id='demo' and seq>${min} and seq<=${m.latest_seq} order by seq limit 256`;
    for (const row of rows) {
      const raw = JSON.stringify(row.data);
      for (const p of behind)
        if (!p.busy && row.seq === p.last + 1) apply(p, row.seq, raw);
    }
  });
  // Drop half-open TCP peers that miss two heartbeat intervals.
  const pulse = setInterval(() => {
    for (const p of peers) {
      if (!p.alive) {
        p.ws.terminate();
        continue;
      }
      p.alive = false;
      p.ws.ping();
      send(p, '{"type":"heartbeat"}');
    }
  }, 15000);
  return {
    count: () => peers.size,
    close() {
      clearInterval(pulse);
      clearInterval(check);
      for (const p of peers) p.ws.close(1012);
      sub.disconnect();
      sockets.close();
    },
  };
}
