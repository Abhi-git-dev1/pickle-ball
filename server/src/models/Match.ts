import mongoose, { Schema, Document } from 'mongoose';
import { setServers } from 'node:dns';

export interface IMatchRecord extends Document {
  roomId: string;
  roomCode: string;
  isPrivate: boolean;
  player0Name: string;
  player1Name: string;
  score0: number;
  score1: number;
  winnerSide: number;
  longestRally: number;
  durationSeconds: number;
  createdAt: Date;
}

const MatchSchema = new Schema<IMatchRecord>(
  {
    roomId: { type: String, required: true },
    roomCode: { type: String, required: true },
    isPrivate: { type: Boolean, default: false },
    player0Name: { type: String, required: true },
    player1Name: { type: String, required: true },
    score0: { type: Number, required: true },
    score1: { type: Number, required: true },
    winnerSide: { type: Number, required: true },
    longestRally: { type: Number, default: 0 },
    durationSeconds: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const MatchModel =
  mongoose.models.Match || mongoose.model<IMatchRecord>('Match', MatchSchema);

let dbConnected = false;

export async function connectDatabase(): Promise<boolean> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('[DB] MONGODB_URI not set — running without persistence.');
    return false;
  }
  setServers(['8.8.8.8', '1.1.1.1']);
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
    dbConnected = true;
    console.log('[DB] Connected to MongoDB.');
    return true;
  } catch (err) {
    console.warn('[DB] Could not connect to MongoDB — continuing in-memory:', (err as Error).message);
    return false;
  }
}

export async function saveMatchRecord(data: Omit<IMatchRecord, keyof Document | 'createdAt'>): Promise<void> {
  if (!dbConnected) return;
  try {
    await MatchModel.create(data);
  } catch (err) {
    console.warn('[DB] Failed to save match record:', (err as Error).message);
  }
}
