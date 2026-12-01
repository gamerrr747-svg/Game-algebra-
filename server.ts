import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RoomClient {
  ws: WebSocket;
  clientId: string;
  role: 'teacher' | 'judge' | 'student';
  studentId?: string;
  displayName?: string;
}

interface RoomSession {
  code: string;
  hostClientId: string;
  state: unknown;
  clients: Map<string, RoomClient>;
  claimedSeats: Record<string, string>; // studentId -> clientId
  updatedAt: number;
}

const rooms = new Map<string, RoomSession>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function broadcastRoom(room: RoomSession, payload: unknown, excludeClientId?: string) {
  const msg = JSON.stringify(payload);
  room.clients.forEach((client) => {
    if (client.clientId !== excludeClientId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(msg);
    }
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }
    res.json({
      code: room.code,
      connectedCount: room.clients.size,
      claimedSeats: room.claimedSeats,
      state: room.state,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = `c_${Math.random().toString(36).slice(2, 10)}`;
    let activeRoomCode: string | null = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        if (msg.type === 'room:create') {
          let code = generateRoomCode();
          while (rooms.has(code)) code = generateRoomCode();

          const room: RoomSession = {
            code,
            hostClientId: clientId,
            state: msg.state,
            clients: new Map(),
            claimedSeats: {},
            updatedAt: Date.now(),
          };
          room.clients.set(clientId, {
            ws,
            clientId,
            role: 'teacher',
            displayName: 'Teacher Host',
          });
          rooms.set(code, room);
          activeRoomCode = code;

          ws.send(
            JSON.stringify({
              type: 'room:created',
              code,
              clientId,
              claimedSeats: room.claimedSeats,
              connectedCount: room.clients.size,
            })
          );
          return;
        }

        if (msg.type === 'room:join') {
          const code = String(msg.code || '').toUpperCase().trim();
          const room = rooms.get(code);
          if (!room) {
            ws.send(JSON.stringify({ type: 'room:error', message: 'Room code not found.' }));
            return;
          }

          const requestedStudentId = typeof msg.studentId === 'string' ? msg.studentId : undefined;
          const role = msg.role === 'teacher' || msg.role === 'judge' ? msg.role : 'student';

          // Enforce seat-locking so one student cannot claim another's seat while active
          if (requestedStudentId) {
            const existingClaim = room.claimedSeats[requestedStudentId];
            if (existingClaim && existingClaim !== clientId && room.clients.has(existingClaim)) {
              ws.send(
                JSON.stringify({
                  type: 'room:error',
                  message: 'That student seat is already claimed on another active device.',
                })
              );
              return;
            }
            // Release previous seat held by this client if switching
            Object.entries(room.claimedSeats).forEach(([sid, cid]) => {
              if (cid === clientId && sid !== requestedStudentId) {
                delete room.claimedSeats[sid];
              }
            });
            room.claimedSeats[requestedStudentId] = clientId;
          }

          room.clients.set(clientId, {
            ws,
            clientId,
            role,
            studentId: requestedStudentId,
            displayName: typeof msg.displayName === 'string' ? msg.displayName : undefined,
          });
          activeRoomCode = code;

          ws.send(
            JSON.stringify({
              type: 'room:joined',
              code,
              clientId,
              state: room.state,
              claimedSeats: room.claimedSeats,
              connectedCount: room.clients.size,
            })
          );

          broadcastRoom(
            room,
            {
              type: 'room:presence',
              claimedSeats: room.claimedSeats,
              connectedCount: room.clients.size,
            },
            clientId
          );
          return;
        }

        if (msg.type === 'state:sync') {
          if (!activeRoomCode) return;
          const room = rooms.get(activeRoomCode);
          if (!room) return;
          const sender = room.clients.get(clientId);
          if (!sender) return;

          // Only teacher or judge can broadcast full authoritative state
          if (sender.role !== 'teacher' && sender.role !== 'judge') {
            ws.send(
              JSON.stringify({
                type: 'room:error',
                message: 'Only the Teacher or Chief Judge can update global tournament state.',
              })
            );
            return;
          }

          room.state = msg.state;
          room.updatedAt = Date.now();
          broadcastRoom(room, { type: 'state:updated', state: room.state }, clientId);
          return;
        }

        if (msg.type === 'student:action') {
          if (!activeRoomCode) return;
          const room = rooms.get(activeRoomCode);
          if (!room) return;
          const sender = room.clients.get(clientId);
          if (!sender) return;

          // Enforce mandatory rule: student cannot submit on behalf of another student
          if (sender.role === 'student' && msg.studentId !== sender.studentId) {
            ws.send(
              JSON.stringify({
                type: 'room:error',
                message: 'You can only submit answers for your own assigned seat.',
              })
            );
            return;
          }

          // Forward verified action to host/teacher and broadcast updated state when host processes,
          // OR apply authoritative action payload directly if included
          broadcastRoom(
            room,
            {
              type: 'student:action_received',
              action: msg.action,
              studentId: msg.studentId,
              fromClientId: clientId,
            },
            clientId
          );
        }
      } catch {
        ws.send(JSON.stringify({ type: 'room:error', message: 'Invalid message payload.' }));
      }
    });

    ws.on('close', () => {
      if (!activeRoomCode) return;
      const room = rooms.get(activeRoomCode);
      if (!room) return;
      room.clients.delete(clientId);
      Object.entries(room.claimedSeats).forEach(([sid, cid]) => {
        if (cid === clientId) {
          delete room.claimedSeats[sid];
        }
      });
      broadcastRoom(room, {
        type: 'room:presence',
        claimedSeats: room.claimedSeats,
        connectedCount: room.clients.size,
      });
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Quadratic League server listening on http://localhost:${port}`);
  });
}

startServer();
