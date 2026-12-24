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

/** The address set by the hosting proxy. Without a trusted proxy a caller can forge it. */
export function clientIp(req: { headers: Headers }): string {
  return req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
