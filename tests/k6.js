import ws from "k6/ws";
import { check } from "k6";
export const options = {
  vus: 50,
  iterations: 50,
  thresholds: { checks: ["rate==1"] },
};
export default function () {
  let last = Number(__ENV.SINCE || 0),
    count = 0;
  const r = ws.connect(
    (__ENV.URL || "ws://127.0.0.1:4000") + "/ws?matchId=demo&since=" + last,
    {},
    (socket) => {
      socket.on("message", (raw) => {
        const d = JSON.parse(raw);
        if (d.type === "ball") {
          check(d, { ordered: (d) => d.seq === last + 1 });
          last = d.seq;
          if (++count === 30) socket.close();
        }
      });
      socket.setTimeout(() => socket.close(), 100000);
    },
  );
  check(r, { upgrade: (r) => r.status === 101, complete: () => count === 30 });
}
