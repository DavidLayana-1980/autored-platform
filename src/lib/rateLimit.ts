import type { NextRequest } from 'next/server';

interface BucketEntry {
  timestamps: number[];
  expiresAt: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const MAX_BUCKETS = 5000;

const globalStore = globalThis as typeof globalThis & {
  __autoredRateLimitStore?: Map<string, BucketEntry>;
};

function getStore(): Map<string, BucketEntry> {
  if (!globalStore.__autoredRateLimitStore) {
    globalStore.__autoredRateLimitStore = new Map<string, BucketEntry>();
  }
  return globalStore.__autoredRateLimitStore;
}

function pruneStore(store: Map<string, BucketEntry>, now: number): void {
  if (store.size < MAX_BUCKETS) return;
  for (const [key, entry] of store.entries()) {
    if (entry.expiresAt <= now || entry.timestamps.length === 0) {
      store.delete(key);
    }
  }
  // Si aún excede el límite por ráfaga masiva, descarta las entradas más antiguas
  if (store.size >= MAX_BUCKETS) {
    const excess = store.size - Math.floor(MAX_BUCKETS * 0.8);
    let removed = 0;
    for (const key of store.keys()) {
      store.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

/**
 * Extrae la IP de cliente de forma segura y acotada en Vercel / proxy inverso.
 */
export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const firstForwarded = forwarded?.split(',')[0]?.trim();
  const realIp = request.headers.get('x-real-ip')?.trim();
  const raw = firstForwarded || realIp || 'unknown';
  return raw.replace(/[^a-zA-Z0-9.:_-]/g, '').slice(0, 64) || 'unknown';
}

/**
 * Limitador de tasa por ventana deslizante en memoria.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const store = getStore();
  const now = Date.now();
  const cutoff = now - windowMs;

  pruneStore(store, now);

  const existing = store.get(key);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (recent.length >= limit) {
    const oldestInWindow = recent[0] ?? now;
    const retryAfterMs = Math.max(1000, oldestInWindow + windowMs - now);
    store.set(key, {
      timestamps: recent,
      expiresAt: oldestInWindow + windowMs,
    });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  recent.push(now);
  store.set(key, {
    timestamps: recent,
    expiresAt: now + windowMs,
  });

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimit(key: string): void {
  getStore().delete(key);
}