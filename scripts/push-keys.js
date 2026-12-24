import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "dotenv";
import { generateVAPIDKeys } from "web-push";
const file = readFileSync(".env", "utf8");
const env = parse(file);
if (env.VAPID_PUBLIC && env.VAPID_PRIVATE) {
  console.log("Existing push key pair retained.");
} else {
  if (env.VAPID_PUBLIC || env.VAPID_PRIVATE)
    throw Error(
      "Incomplete key pair. Restore the matching key before continuing.",
    );
  const keys = generateVAPIDKeys();
  const next =
    file.replace(/^VAPID_(PUBLIC|PRIVATE)=.*$/gm, "").trimEnd() +
    "\nVAPID_PUBLIC=" +
    keys.publicKey +
    "\nVAPID_PRIVATE=" +
    keys.privateKey +
    "\n";
  writeFileSync(".env", next, { mode: 0o600 });
  console.log("Generated the push key pair in .env. Keep it private.");
}
