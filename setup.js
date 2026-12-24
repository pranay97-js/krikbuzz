import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const secret = () => randomBytes(32).toString("hex");
const pass = secret();
writeFileSync(
  ".env",
  readFileSync(".env.example", "utf8")
    .replace("POSTGRES_PASSWORD=", "POSTGRES_PASSWORD=" + pass)
    .replace(
      "DATABASE_URL=",
      "DATABASE_URL=postgres://postgres:" + pass + "@127.0.0.1:5447/krikbuzz",
    )
    .replace("JWT_SECRET=", "JWT_SECRET=" + secret()),
  { flag: "wx", mode: 0o600 },
);
await import("./scripts/push-keys.js");
