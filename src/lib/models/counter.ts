import { Schema, model, models, type Model } from "mongoose";

import { EVENT } from "../constants";
import { isDuplicateKeyError } from "../mongo-errors";

/**
 * Atomic counters. Registration numbers are allocated with an atomic $inc so
 * concurrent submissions can never receive the same number.
 */
export interface CounterDoc {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<CounterDoc>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { versionKey: false, timestamps: false },
);

export const Counter: Model<CounterDoc> =
  (models.Counter as Model<CounterDoc> | undefined) ??
  model<CounterDoc>("Counter", counterSchema);

export function counterKeyForRegistrations(prefix: string = EVENT.code): string {
  return `registration:${prefix}`;
}

/** Allocates the next registration number, e.g. HSW-2027-0001. */
export async function nextRegistrationNumber(prefix: string = EVENT.code): Promise<string> {
  const key = counterKeyForRegistrations(prefix);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const doc = await Counter.findOneAndUpdate(
        { _id: key },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after" },
      );
      if (doc) {
        return `${prefix}-${String(doc.seq).padStart(4, "0")}`;
      }
    } catch (error) {
      // Two concurrent first calls can both attempt the upsert; the retry
      // then increments the document created by the winner.
      if (isDuplicateKeyError(error) && attempt < 2) continue;
      throw error;
    }
  }

  throw new Error("Could not allocate a registration number");
}
