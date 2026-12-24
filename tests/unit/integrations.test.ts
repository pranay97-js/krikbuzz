import { it, expect } from "vitest";
import { generateVAPIDKeys, generateRequestDetails } from "web-push";
import { randomBytes } from "node:crypto";
import { pushConfig, subscriptionSchema } from "../../apps/api/integrations";
const pair = generateVAPIDKeys(),
  recipient = generateVAPIDKeys();
const config = {
  VAPID_CONTACT: "mailto:alerts@example.org",
  VAPID_PUBLIC: pair.publicKey,
  VAPID_PRIVATE: pair.privateKey,
};
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/test",
  keys: {
    auth: randomBytes(16).toString("base64url"),
    p256dh: recipient.publicKey,
  },
};
it("creates an encrypted, signed Web Push request without sending it", () => {
  const vapidDetails = pushConfig(config)!;
  expect(vapidDetails).toBeTruthy();
  expect(subscriptionSchema.safeParse(subscription).success).toBe(true);
  const request = generateRequestDetails(subscription, "Wicket! 101/4", {
    vapidDetails,
    TTL: 60,
  });
  expect(request.body?.length).toBeGreaterThan(20);
  expect(request.body?.includes("Wicket!")).toBe(false);
  expect(JSON.stringify(request.headers)).toMatch(/vapid t=/i);
});
it("rejects mismatched VAPID credentials and invalid contact", () => {
  expect(
    pushConfig({ ...config, VAPID_PRIVATE: recipient.privateKey }),
  ).toBeNull();
  expect(pushConfig({ ...config, VAPID_CONTACT: "name only" })).toBeNull();
  expect(
    pushConfig({ ...config, VAPID_CONTACT: "https://example.org/support" }),
  ).toBeTruthy();
});
it("validates subscription destinations and key sizes", () => {
  for (const endpoint of [
    "https://localhost/x",
    "http://fcm.googleapis.com/test",
    "https://user@fcm.googleapis.com/x",
    "https://fcm.googleapis.com.evil.test/x",
  ])
    expect(
      subscriptionSchema.safeParse({ ...subscription, endpoint }).success,
    ).toBe(false);
  expect(
    subscriptionSchema.safeParse({
      ...subscription,
      keys: { auth: "bad", p256dh: "bad" },
    }).success,
  ).toBe(false);
  expect(
    subscriptionSchema.safeParse({
      endpoint: subscription.endpoint,
      remove: true,
    }).success,
  ).toBe(true);
});
