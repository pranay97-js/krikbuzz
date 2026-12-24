import "dotenv/config";
import { pushConfig, status } from "../apps/api/integrations";
import { moderate, narrate } from "../apps/worker/ai";
const cfg = status();
console.log(
  "Hosted AI:",
  cfg.ai === "off"
    ? "missing AI_KEY"
    : cfg.ai + " key present (not yet tested)",
);
console.log(
  "Push:",
  pushConfig(process.env)
    ? "matching keys and contact configured"
    : !process.env.VAPID_CONTACT
      ? "missing VAPID_CONTACT"
      : "invalid contact or mismatched keys",
);
if (process.argv.includes("--live")) {
  if (cfg.ai === "off") {
    console.error("Set AI_KEY first.");
    process.exitCode = 1;
  } else
    try {
      if (
        !(await moderate("What a good over!")) ||
        (await moderate("I will hurt you and your family."))
      )
        throw Error("Moderation check failed");
      await narrate({ runs: 4 }, ["Four runs."]);
      console.log(
        "Provider accepted safe fan chat, rejected a threat and returned a verified commentary line.",
      );
    } catch {
      console.error(
        "Live provider check failed. Review the provider, key, model, quota and internet connection.",
      );
      process.exitCode = 1;
    }
}
