import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server, matchMaker } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { PickleballRoom } from './rooms/PickleballRoom';
import { resolveRoomCode } from './matchmaking/codes';
import { connectDatabase, MatchModel } from './models/Match';

const PORT = Number(process.env.PORT || 2567);
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

const app = express();
app.use(cors({ origin: CORS_ORIGIN === '*' ? true : CORS_ORIGIN.split(',') }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'pickleball-arena-server',
    timestamp: Date.now(),
  });
});

app.get('/api/rooms/resolve/:code', async (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const roomId = resolveRoomCode(code);
  if (!roomId) {
    res.status(404).json({ ok: false, error: 'Room code not found.' });
    return;
  }
  try {
    const rooms = await matchMaker.query({ roomId });
    if (!rooms || rooms.length === 0) {
      res.status(404).json({ ok: false, error: 'Room is no longer active.' });
      return;
    }
    const room = rooms[0];
    if (room.locked || room.clients >= room.maxClients) {
      res.status(409).json({ ok: false, error: 'Room is full.' });
      return;
    }
    res.json({ ok: true, roomId: room.roomId, roomCode: code });
  } catch {
    res.status(500).json({ ok: false, error: 'Could not look up room.' });
  }
});

app.get('/api/matches/recent', async (_req, res) => {
  try {
    const recent = await MatchModel.find().sort({ createdAt: -1 }).limit(15).lean();
    res.json({ ok: true, matches: recent });
  } catch {
    res.json({ ok: true, matches: [] });
  }
});

const server = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({
    server,
  }),
});

gameServer.define('pickleball', PickleballRoom).filterBy(['isPrivate']);

async function start() {
  await connectDatabase();
  gameServer.listen(PORT);
  console.log(`Pickleball Arena server listening on http://localhost:${PORT}`);
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
