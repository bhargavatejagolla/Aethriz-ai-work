import { createHmac, timingSafeEqual } from "node:crypto";

/** Verifies a Supabase Auth hook call (Standard Webhooks: HMAC-SHA256 of "id.timestamp.body"). */
export function isGenuineHook(headers: Headers, rawBody: string, secret: string, nowSeconds = Date.now() / 1000): boolean {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signatures = headers.get("webhook-signature");
  if (!id || !timestamp || !signatures || !(Math.abs(nowSeconds - Number(timestamp)) <= 300)) return false;
  const key = Buffer.from(secret.replace(/^v1,/, "").replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest();
  return signatures.split(" ").some((part) => {
    const given = Buffer.from(part.split(",")[1] ?? "", "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
