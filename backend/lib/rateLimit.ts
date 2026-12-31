/** Sliding-window limit held in memory: it applies per server instance and resets on restart. */
const hits: Map<string, number[]> = ((globalThis as unknown as { __aethrizHits?: Map<string, number[]> }).__aethrizHits ??= new Map());

export function rateLimited(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
  const blocked = recent.length >= limit;
  if (!blocked) recent.push(now);
  if (hits.size > 10_000) hits.clear();
  hits.set(key, recent);
  return blocked;
}

/**
 * The address set by the hosting proxy. Proxies add to the end of x-forwarded-for, so only the last
 * entry is theirs; the ones before it are whatever the caller typed.
 */
export function clientIp(req: { headers: Headers }): string {
  const header = (name: string) => req.headers.get(name)?.split(",").pop()?.trim();
  return header("x-vercel-forwarded-for") || header("x-real-ip") || header("x-forwarded-for") || "unknown";
}

/**
 * For routes anyone can call: one limit per address, and one for everybody together, so that a caller
 * who keeps changing address is still stopped.
 */
export function guestLimited(scope: string, req: { headers: Headers }, perAddress: number, overall: number, windowMs: number): boolean {
  return rateLimited(`${scope}:${clientIp(req)}`, perAddress, windowMs) || rateLimited(`${scope}:all`, overall, windowMs);
}
