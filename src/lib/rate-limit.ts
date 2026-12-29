import { connectDB } from "./db";
import { isDuplicateKeyError } from "./mongo-errors";
import { RateLimit } from "./models";

/**
 * Fixed-window rate limiting backed by MongoDB, so limits hold across
 * serverless instances and restarts. Each bucket `_id` contains the key and
 * the window start; expired buckets are removed by the TTL index.
 */

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the current window ends (when a caller should retry). */
  retryAfterSeconds: number;
}

export async function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now: number = Date.now(),
): Promise<RateLimitResult> {
  await connectDB();

  const windowStartMs = Math.floor(now / windowMs) * windowMs;
  const windowEndMs = windowStartMs + windowMs;
  const bucketId = `${key}:${windowStartMs}`;

  let count = 1;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const doc = await RateLimit.findOneAndUpdate(
        { _id: bucketId },
        {
          $inc: { count: 1 },
          $setOnInsert: {
            windowStart: new Date(windowStartMs),
            // Keep the bucket a little past its window; the TTL index removes it.
            expiresAt: new Date(windowEndMs + 60_000),
          },
        },
        { upsert: true, returnDocument: "after" },
      );
      count = doc?.count ?? 1;
      break;
    } catch (error) {
      // Two concurrent first hits can both attempt the upsert; the retry
      // increments the bucket created by the winner.
      if (isDuplicateKeyError(error) && attempt === 0) continue;
      throw error;
    }
  }

  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: Math.max(1, Math.ceil((windowEndMs - now) / 1000)),
  };
}
