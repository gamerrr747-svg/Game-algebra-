import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============================================================================
// Server-Side Passcode Hashing & Bearer Token Signing (Zero hardcoded secrets)
// ============================================================================

const SESSION_SIGNING_KEY = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface StoredHash {
  salt: string;
  hash: string;
}

let claimedTeacherHash: StoredHash | null = null;
let claimedJudgeHash: StoredHash | null = null;

function hashPasscode(code: string): StoredHash {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(code, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPasscodeHash(code: string, stored: StoredHash): boolean {
  const derived = crypto.scryptSync(code, stored.salt, 64);
  const expected = Buffer.from(stored.hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyPlainSecret(input: string, envSecret: string): boolean {
  const a = Buffer.from(input);
  const b = Buffer.from(envSecret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function issueSessionToken(role: 'teacher' | 'judge'): string {
  const payload = Buffer.from(
    JSON.stringify({ role, iat: Date.now(), nonce: crypto.randomBytes(8).toString('hex') })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string | undefined): { role: 'teacher' | 'judge' } | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed.role === 'teacher' || parsed.role === 'judge') {
      return { role: parsed.role };
    }
  } catch {
    return null;
  }
  return null;
}

function isEnvTeacherConfigured(): boolean {
  return Boolean(process.env.TEACHER_ACCESS_CODE && process.env.TEACHER_ACCESS_CODE.trim().length > 0);
}

function isEnvJudgeConfigured(): boolean {
  return Boolean(process.env.JUDGE_ACCESS_CODE && process.env.JUDGE_ACCESS_CODE.trim().length > 0);
}

// ============================================================================
// Authoritative Multiplayer Rooms
// ============================================================================

interface RoomClient {
  ws: WebSocket;
  clientId: string;
  role: 'teacher' | 'judge' | 'student';
  studentId?: string;
  displayName?: string;
}

interface RoomSession {
  code: string;
  hostClientId: string | null;
  hostConnected: boolean;
  state: unknown;
  clients: Map<string, RoomClient>;
  claimedSeats: Record<string, string>; // studentId -> clientId
  updatedAt: number;
}

const rooms = new Map<string, RoomSession>();
const DEFAULT_ROOM_CODE = 'CLASS';
const VALID_STUDENT_ID_RE = /^stu_(alpha|beta|gamma|delta)_[1-6]$/;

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

  // Check whether Teacher/Judge codes are already configured or need first-run setup
  app.get('/api/auth/status', (_req, res) => {
    const envTeacher = isEnvTeacherConfigured();
    const envJudge = isEnvJudgeConfigured();
    const needsSetup = !envTeacher && !claimedTeacherHash;
    res.json({
      needsSetup,
      hasEnvTeacherCode: envTeacher,
      hasEnvJudgeCode: envJudge,
      hasJudgeCode: envJudge || Boolean(claimedJudgeHash),
    });
  });

  // One-time first-run Teacher & Chief Judge code setup (locks automatically once claimed)
  app.post('/api/auth/setup', (req, res) => {
    if (isEnvTeacherConfigured() || claimedTeacherHash) {
      return res.status(409).json({ error: 'Access codes are already configured.' });
    }
    const teacherCode = typeof req.body?.teacherCode === 'string' ? req.body.teacherCode.trim() : '';
    const judgeCode = typeof req.body?.judgeCode === 'string' ? req.body.judgeCode.trim() : '';

    if (teacherCode.length < 4) {
      return res.status(400).json({ error: 'Teacher code must be at least 4 characters.' });
    }
    if (!isEnvJudgeConfigured() && judgeCode.length < 4) {
      return res.status(400).json({ error: 'Chief Judge code must be at least 4 characters.' });
    }
    if (judgeCode && judgeCode === teacherCode) {
      return res.status(400).json({ error: 'Chief Judge code must differ from Teacher code.' });
    }

    claimedTeacherHash = hashPasscode(teacherCode);
    if (judgeCode.length >= 4) {
      claimedJudgeHash = hashPasscode(judgeCode);
    }

    const token = issueSessionToken('teacher');
    return res.json({
      role: 'teacher',
      token,
      hasJudgeCode: isEnvJudgeConfigured() || Boolean(claimedJudgeHash),
    });
  });

  // Teacher-only authenticated route to set or update the Chief Judge code anytime
  app.post('/api/auth/judge-code', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const auth = verifySessionToken(token);
    if (!auth || auth.role !== 'teacher') {
      return res.status(403).json({ error: 'Teacher authentication required.' });
    }
    if (isEnvJudgeConfigured()) {
      return res.status(409).json({ error: 'Chief Judge code is managed by server environment secret.' });
    }
    const judgeCode = typeof req.body?.judgeCode === 'string' ? req.body.judgeCode.trim() : '';
    if (judgeCode.length < 4) {
      return res.status(400).json({ error: 'Chief Judge code must be at least 4 characters.' });
    }
    if (claimedTeacherHash && verifyPasscodeHash(judgeCode, claimedTeacherHash)) {
      return res.status(400).json({ error: 'Chief Judge code must differ from Teacher code.' });
    }
    if (isEnvTeacherConfigured() && verifyPlainSecret(judgeCode, process.env.TEACHER_ACCESS_CODE!.trim())) {
      return res.status(400).json({ error: 'Chief Judge code must differ from Teacher code.' });
    }

    claimedJudgeHash = hashPasscode(judgeCode);
    return res.json({ ok: true, hasJudgeCode: true });
  });

  // Verify Teacher or Chief Judge access code on server
  app.post('/api/auth/login', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code) {
      return res.status(400).json({ error: 'Please enter an access code.' });
    }

    // Check Teacher code (env overrides claimed hash)
    if (isEnvTeacherConfigured()) {
      if (verifyPlainSecret(code, process.env.TEACHER_ACCESS_CODE!.trim())) {
        return res.json({ role: 'teacher', token: issueSessionToken('teacher') });
      }
    } else if (claimedTeacherHash && verifyPasscodeHash(code, claimedTeacherHash)) {
      return res.json({ role: 'teacher', token: issueSessionToken('teacher') });
    }

    // Check Chief Judge code
    if (isEnvJudgeConfigured()) {
      if (verifyPlainSecret(code, process.env.JUDGE_ACCESS_CODE!.trim())) {
        return res.json({ role: 'judge', token: issueSessionToken('judge') });
      }
    } else if (claimedJudgeHash && verifyPasscodeHash(code, claimedJudgeHash)) {
      return res.json({ role: 'judge', token: issueSessionToken('judge') });
    }

    return res.status(401).json({ error: 'Invalid Teacher or Chief Judge code.' });
  });

  // Protected room status endpoint (Teacher / Chief Judge only)
  app.get('/api/rooms/:code', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const auth = verifySessionToken(token);
    if (!auth || (auth.role !== 'teacher' && auth.role !== 'judge')) {
      return res.status(403).json({ error: 'Teacher or Chief Judge authentication required.' });
    }
    const code = String(req.params.code || '').toUpperCase().trim() || DEFAULT_ROOM_CODE;
    const room = rooms.get(code);
    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }
    res.json({
      code: room.code,
      hostConnected: room.hostConnected,
      connectedCount: room.clients.size,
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

        if (msg.type === 'room:create' || msg.type === 'room:join') {
          const auth = verifySessionToken(msg.token);
          if (!auth || (auth.role !== 'teacher' && auth.role !== 'judge')) {
            ws.send(
              JSON.stringify({
                type: 'room:error',
                message: 'Valid Teacher or Chief Judge authentication required.',
              })
            );
            return;
          }

          const code = DEFAULT_ROOM_CODE;
          let room = rooms.get(code);
          if (!room) {
            room = {
              code,
              hostClientId: clientId,
              hostConnected: true,
              state: msg.state || null,
              clients: new Map(),
              claimedSeats: {},
              updatedAt: Date.now(),
            };
            rooms.set(code, room);
          } else {
            room.hostClientId = clientId;
            room.hostConnected = true;
            if (msg.type === 'room:create' && msg.state) {
              room.state = msg.state;
            }
            room.updatedAt = Date.now();
          }

          room.clients.set(clientId, {
            ws,
            clientId,
            role: auth.role,
            displayName: auth.role === 'teacher' ? 'Teacher Host' : 'Chief Judge',
          });
          activeRoomCode = code;

          ws.send(
            JSON.stringify({
              type: msg.type === 'room:create' ? 'room:created' : 'room:joined',
              code,
              clientId,
              hostConnected: true,
              state: room.state,
              claimedSeats: {},
              connectedCount: room.clients.size,
            })
          );

          broadcastRoom(
            room,
            {
              type: 'room:presence',
              hostConnected: room.hostConnected,
              claimedSeats: {},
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
          if (!sender || (sender.role !== 'teacher' && sender.role !== 'judge')) {
            ws.send(
              JSON.stringify({
                type: 'room:error',
                message: 'Teacher or Chief Judge authentication required.',
              })
            );
            return;
          }

          room.state = msg.state;
          room.hostConnected = true;
          room.updatedAt = Date.now();
          broadcastRoom(room, { type: 'state:updated', state: room.state, hostConnected: true }, clientId);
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
      if (room.hostClientId === clientId) {
        room.hostClientId = null;
        room.hostConnected = Array.from(room.clients.values()).some(
          (c) => c.role === 'teacher' || c.role === 'judge'
        );
      }
      broadcastRoom(room, {
        type: 'room:presence',
        hostConnected: room.hostConnected,
        claimedSeats: {},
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
