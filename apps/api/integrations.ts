import { readFileSync, watchFile, existsSync } from "node:fs";
import { parse } from "dotenv";
import { z } from "zod";
import { createECDH } from "node:crypto";
const contact = z.union([
  z
    .string()
    .startsWith("mailto:")
    .refine((v) => z.email().safeParse(v.slice(7)).success),
  z.url({ protocol: /^https$/ }),
]);
export function pushConfig(source: NodeJS.ProcessEnv) {
  const {
    VAPID_CONTACT: subject,
    VAPID_PRIVATE: privateKey,
    VAPID_PUBLIC: publicKey,
  } = source;
  if (
    !subject ||
    !contact.safeParse(subject).success ||
    !privateKey ||
    !publicKey
  )
    return null;
  try {
    const signer = createECDH("prime256v1");
    signer.setPrivateKey(Buffer.from(privateKey, "base64url"));
    if (signer.getPublicKey().toString("base64url") !== publicKey) return null;
    return { subject, privateKey, publicKey };
  } catch {
    return null;
  }
}
export function status() {
  return {
    ai: process.env.AI_KEY ? process.env.AI_PROVIDER || "groq" : "off",
    backgroundPush: !!pushConfig(process.env),
  };
}
// Only an explicitly enabled local process reads edits to integration settings.
export function observeLocalConfig() {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.LOCAL_INTEGRATIONS !== "1" ||
    !existsSync(".env")
  )
    return;
  const keys = [
    "AI_PROVIDER",
    "AI_KEY",
    "AI_MODEL",
    "AI_COMMENTARY",
    "VAPID_CONTACT",
    "VAPID_PRIVATE",
    "VAPID_PUBLIC",
  ];
  watchFile(".env", { persistent: false, interval: 1500 }, () => {
    try {
      const current = parse(readFileSync(".env", "utf8"));
      for (const name of keys) process.env[name] = current[name] || "";
    } catch {
      console.warn("Could not reload local integration settings.");
    }
  });
}
export const subscriptionSchema = z
  .object({
    endpoint: z
      .url()
      .max(2048)
      .refine((v) => {
        const u = new URL(v);
        return (
          u.protocol === "https:" &&
          !u.port &&
          !u.username &&
          !u.password &&
          !u.hash &&
          u.pathname !== "/" &&
          /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(
            u.hostname,
          )
        );
      }),
    keys: z
      .object({
        auth: z.string().regex(/^[\w-]{22}$/),
        p256dh: z
          .string()
          .regex(/^[\w-]{87}$/)
          .refine((k) => Buffer.from(k, "base64url")[0] === 4),
      })
      .optional(),
    remove: z.boolean().optional(),
  })
  .refine((x) => x.remove || !!x.keys);
