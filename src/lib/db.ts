import mongoose from "mongoose";

import { getServerEnv } from "./env";

/**
 * Cached MongoDB connection (Mongoose 9). The promise is stored on globalThis
 * so hot reloads and serverless invocations reuse one connection pool.
 * `bufferCommands: false` makes queries fail fast instead of hanging while
 * the database is unreachable.
 */

type MongooseCache = {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
};

const globalForMongoose = globalThis as typeof globalThis & {
  __hswMongoose?: MongooseCache;
};

const cached: MongooseCache = (globalForMongoose.__hswMongoose ??= {
  conn: null,
  promise: null,
});

export async function connectDB(): Promise<typeof mongoose> {
  if (cached.conn && cached.conn.connection.readyState === 1) return cached.conn;

  // Drop a stale connection/promise (e.g. after a network drop) and reconnect.
  if (cached.conn && cached.conn.connection.readyState !== 1) {
    cached.conn = null;
    cached.promise = null;
  }

  const env = getServerEnv();

  if (!cached.promise) {
    mongoose.set("strictQuery", true);
    cached.promise = mongoose
      .connect(env.MONGODB_URI, {
        dbName: env.MONGODB_DB,
        bufferCommands: false,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
        socketTimeoutMS: 20_000,
      })
      .then((instance) => {
        cached.conn = instance;
        return instance;
      })
      .catch((error: unknown) => {
        cached.promise = null;
        cached.conn = null;
        throw error;
      });
  }

  try {
    cached.conn = await cached.promise;
    return cached.conn;
  } catch (error) {
    cached.promise = null;
    cached.conn = null;
    throw error;
  }
}

export async function disconnectDB(): Promise<void> {
  if (cached.promise) {
    try {
      await cached.promise;
    } catch {
      // ignore failed connection during cleanup
    }
  }
  cached.conn = null;
  cached.promise = null;
  await mongoose.disconnect();
}

export type DbState = "connected" | "connecting" | "disconnected";

export function getDbState(): DbState {
  const state = mongoose.connection.readyState;
  if (state === 1) return "connected";
  if (state === 2 || state === 3) return "connecting";
  return "disconnected";
}
