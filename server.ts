import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';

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
// Authoritative Classroom Rooms & Student Redaction
// ============================================================================

type TeamId = 'alpha' | 'beta' | 'gamma' | 'delta';
const TEAM_IDS: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];
const VALID_STUDENT_ID_RE = /^stu_(alpha|beta|gamma|delta)_([1-6])$/;

const DEFAULT_TEAM_NAMES: Record<TeamId, string> = {
  alpha: 'Discriminant',
  beta: 'Factoring',
  gamma: 'Vieta',
  delta: 'Complete the Square',
};

interface TeamMessage {
  id: string;
  teamId: TeamId;
  studentId: string;
  senderName: string;
  kind: 'chat' | 'hint_request' | 'method_vote' | 'cheer';
  text: string;
  suggestedMethod?: string;
  timestamp: string;
}

interface RoomClient {
  ws: WebSocket;
  clientId: string;
  role: 'teacher' | 'judge' | 'student';
  studentId?: string;
  teamId?: TeamId;
  displayName: string;
}

interface RoomSession {
  code: string;
  hostClientId: string | null;
  hostConnected: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  state: any;
  clients: Map<string, RoomClient>;
  claimedSeats: Record<string, string>; // studentId -> clientId
  studentNames: Record<string, string>; // studentId -> self-entered name
  teamMessages: Record<TeamId, TeamMessage[]>;
  updatedAt: number;
}

const rooms = new Map<string, RoomSession>();
const DEFAULT_ROOM_CODE = 'CLASS';

function createEmptyRoom(code: string): RoomSession {
  return {
    code,
    hostClientId: null,
    hostConnected: false,
    state: null,
    clients: new Map(),
    claimedSeats: {},
    studentNames: {},
    teamMessages: {
      alpha: [],
      beta: [],
      gamma: [],
      delta: [],
    },
    updatedAt: Date.now(),
  };
}

function parseStudentSeat(studentId: string): { teamId: TeamId; seatNum: number } | null {
  const m = VALID_STUDENT_ID_RE.exec(studentId);
  if (!m) return null;
  return { teamId: m[1] as TeamId, seatNum: Number(m[2]) };
}

function buildLockedProblemStub(id: string) {
  return {
    id,
    a: 1,
    b: 0,
    c: 0,
    latexEquation: '\\text{Waiting for Teacher}',
    roots: [],
    numericRoots: [],
    discriminant: 0,
    sumOfRoots: '',
    productOfRoots: '',
    recommendedTopic: 'Factoring',
    difficulty: 'Standard',
    solutions: [],
    verified: false,
  };
}

// Strip answers, solutions, and future waves before broadcasting state to student sockets
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function sanitizeStateForStudent(rawState: any): any {
  if (!rawState || typeof rawState !== 'object') return rawState;
  const copy = structuredClone(rawState);
  const phase = copy.roundPhase || 'RULES_BRIEFING';
  const curRound = Number(copy.currentRound) || 1;
  const wave = Math.max(1, Math.min(6, Number(copy.activeSubStep) || 1));
  const showAllCurrentAnswers = phase === 'REVEAL_ANSWER' || phase === 'ROUND_PODIUM';
  const isBriefing = phase === 'RULES_BRIEFING';

  // Never expose teacher-only rubric notes, Chief Judge independent tasks, or audit logs to students
  copy.judgeTasks = [];
  copy.disputes = [];
  copy.auditLog = [];
  if (Array.isArray(copy.students)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    copy.students = copy.students.map((s: any) => ({
      ...s,
      criterionALevel: null,
      criterionBLevel: null,
      teacherComment: '',
      criterionAEvidence: [],
      criterionBEvidence: [],
      exitTicketAnswers: {
        q1: '',
        q2: '',
        q3: '',
        q4: '',
        critBPattern: '',
        critBRule: '',
        critBVerify: '',
        critBJustify: '',
      },
    }));
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scrubProblem = (prob: any, hideEquation: boolean, hideAnswer: boolean) => {
    if (!prob) return prob;
    if (hideEquation) return buildLockedProblemStub(prob.id || 'locked');
    if (!hideAnswer) return prob;
    return {
      ...prob,
      roots: [],
      numericRoots: [],
      discriminant: 0,
      sumOfRoots: '',
      productOfRoots: '',
      recommendedTopic: 'Factoring',
      solutions: [],
    };
  };

  // Round 1
  if (Array.isArray(copy.round1)) {
    const teamWaveIndex: Record<string, number> = {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    copy.round1 = copy.round1.map((item: any) => {
      const idx = (teamWaveIndex[item.teamId] = (teamWaveIndex[item.teamId] ?? 0) + 1);
      const isFutureRound = curRound !== 1;
      const isFutureWave = idx > wave;
      const hideEq = isFutureRound || isBriefing || isFutureWave;
      const hideAns = hideEq || !showAllCurrentAnswers;
      return {
        ...item,
        topic: hideAns ? 'Pending' : item.topic,
        methodInput: hideAns && item.status !== 'completed' ? '' : item.methodInput,
        problem: scrubProblem(item.problem, hideEq, hideAns),
        methodCorrect: hideAns ? false : item.methodCorrect,
        rootsCorrect: hideAns ? false : item.rootsCorrect,
        pointsAwarded: hideAns ? 0 : item.pointsAwarded,
      };
    });
  }

  // Round 2
  if (copy.round2 && typeof copy.round2 === 'object') {
    for (const tid of TEAM_IDS) {
      const relay = copy.round2[tid];
      if (!relay) continue;
      const hideEq = curRound !== 2 || isBriefing;
      const hideAns = hideEq || !showAllCurrentAnswers;
      relay.scrambledLatex = hideEq ? '\\text{Waiting for Round 2}' : relay.scrambledLatex;
      relay.problem = scrubProblem(relay.problem, hideEq, hideAns);
      if (Array.isArray(relay.stages)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        relay.stages = relay.stages.map((st: any, i: number) => {
          const isFutureStage = curRound !== 2 || isBriefing || i + 1 > wave;
          if (isFutureStage) {
            return {
              ...st,
              answerInput: '',
              correctedByTeacherOrNext: '',
              isCorrect: false,
              pointsAwarded: 0,
            };
          }
          return {
            ...st,
            isCorrect: hideAns ? false : st.isCorrect,
            pointsAwarded: hideAns ? 0 : st.pointsAwarded,
          };
        });
      }
    }
  }

  // Round 3
  if (Array.isArray(copy.round3)) {
    const teamCaseIndex: Record<string, number> = {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    copy.round3 = copy.round3.map((c: any) => {
      const idx = (teamCaseIndex[c.teamId] = (teamCaseIndex[c.teamId] ?? 0) + 1);
      const hideEq = curRound !== 3 || isBriefing || idx > wave;
      const hideAns = hideEq || !showAllCurrentAnswers;
      return {
        ...c,
        errorType: hideAns ? 'Hidden' : c.errorType,
        flawedStepsLatex: hideEq ? ['\\text{Waiting for Teacher}'] : c.flawedStepsLatex,
        flawedConclusion: hideEq ? '' : c.flawedConclusion,
        actualErrorDescription: hideAns ? '' : c.actualErrorDescription,
        problem: scrubProblem(c.problem, hideEq, hideAns),
        identifiedCorrectly: hideAns ? false : c.identifiedCorrectly,
        correctedAndExplained: hideAns ? false : c.correctedAndExplained,
        pointsAwarded: hideAns ? 0 : c.pointsAwarded,
      };
    });
  }

  // Round 4
  if (copy.round4 && typeof copy.round4 === 'object') {
    const hideEq = curRound !== 4 || isBriefing;
    const hideAns = hideEq || !showAllCurrentAnswers;
    copy.round4.problem = scrubProblem(copy.round4.problem, hideEq, hideAns);
    if (copy.round4.teamEntries) {
      for (const tid of TEAM_IDS) {
        if (!Array.isArray(copy.round4.teamEntries[tid])) continue;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        copy.round4.teamEntries[tid] = copy.round4.teamEntries[tid].map((e: any, i: number) => {
          const isFuture = hideEq || i + 1 > wave;
          return {
            ...e,
            answerInput: isFuture ? '' : e.answerInput,
            workInput: isFuture ? '' : e.workInput,
            isCorrect: hideAns ? false : e.isCorrect,
            pointsAwarded: hideAns ? 0 : e.pointsAwarded,
          };
        });
      }
    }
  }

  // Round 5
  if (copy.round5 && typeof copy.round5 === 'object') {
    const hideEq = curRound !== 5 || isBriefing;
    const hideAns = hideEq || !showAllCurrentAnswers;
    if (copy.round5.prompt) {
      copy.round5.prompt = {
        ...copy.round5.prompt,
        title: hideEq ? 'Round 5 Investigation' : copy.round5.prompt.title,
        examplesLatex: hideEq ? ['\\text{Waiting for Teacher}'] : copy.round5.prompt.examplesLatex,
        tableRows: hideEq ? [] : copy.round5.prompt.tableRows,
        predictionPrompt: hideEq ? '' : copy.round5.prompt.predictionPrompt,
        expectedPredictionAnswer: hideAns ? '' : copy.round5.prompt.expectedPredictionAnswer,
        generalRuleHint: hideEq ? '' : copy.round5.prompt.generalRuleHint,
        expectedGeneralRuleSummary: hideAns ? '' : copy.round5.prompt.expectedGeneralRuleSummary,
        verificationPrompt: hideEq ? '' : copy.round5.prompt.verificationPrompt,
        algebraicJustificationSummary: hideAns ? '' : copy.round5.prompt.algebraicJustificationSummary,
      };
    }
    if (copy.round5.teamStages) {
      for (const tid of TEAM_IDS) {
        if (!Array.isArray(copy.round5.teamStages[tid])) continue;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        copy.round5.teamStages[tid] = copy.round5.teamStages[tid].map((st: any, i: number) => {
          const isFuture = hideEq || i + 1 > wave;
          return {
            ...st,
            tableData: isFuture ? '' : st.tableData,
            relationshipNotes: isFuture ? '' : st.relationshipNotes,
            predictionInput: isFuture ? '' : st.predictionInput,
            generalRuleInput: isFuture ? '' : st.generalRuleInput,
            verificationInput: isFuture ? '' : st.verificationInput,
            justificationInput: isFuture ? '' : st.justificationInput,
            pointsAwarded: hideAns ? 0 : st.pointsAwarded,
          };
        });
      }
    }
  }

  // Round 6
  if (copy.round6 && typeof copy.round6 === 'object') {
    const hideEq = curRound !== 6 || isBriefing;
    const hideAns = hideEq || !showAllCurrentAnswers;
    if (copy.round6.prompt) {
      copy.round6.prompt = {
        ...copy.round6.prompt,
        title: hideEq ? 'Round 6 Final Boss' : copy.round6.prompt.title,
        familyLatex: hideEq ? '\\text{Waiting for Teacher}' : copy.round6.prompt.familyLatex,
        casesLatex: hideEq ? [] : copy.round6.prompt.casesLatex,
        casesRoots: hideAns ? [] : copy.round6.prompt.casesRoots,
        unfamiliarExpectedRoots: hideAns ? [] : copy.round6.prompt.unfamiliarExpectedRoots,
        generalRootsLatex: hideAns ? '' : copy.round6.prompt.generalRootsLatex,
        discriminantFormulaLatex: hideAns ? '' : copy.round6.prompt.discriminantFormulaLatex,
        justificationKey: hideAns ? '' : copy.round6.prompt.justificationKey,
      };
    }
    if (copy.round6.teamStages) {
      for (const tid of TEAM_IDS) {
        if (!Array.isArray(copy.round6.teamStages[tid])) continue;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        copy.round6.teamStages[tid] = copy.round6.teamStages[tid].map((st: any, i: number) => {
          const isFuture = hideEq || i + 1 > wave;
          return {
            ...st,
            responseInput: isFuture ? '' : st.responseInput,
            pointsAwarded: hideAns ? 0 : st.pointsAwarded,
          };
        });
      }
    }
  }

  return copy;
}

function getClassroomLobbySnapshot(room?: RoomSession) {
  const teamNames: Record<TeamId, string> = { ...DEFAULT_TEAM_NAMES };
  const studentNames: Record<string, string> = {};

  if (room?.state?.teams) {
    for (const tid of TEAM_IDS) {
      const name = room.state.teams[tid]?.name;
      if (typeof name === 'string' && name.trim()) {
        teamNames[tid] = name.trim();
      }
    }
  }
  if (room?.state?.students && Array.isArray(room.state.students)) {
    for (const stu of room.state.students) {
      if (stu?.id && typeof stu.name === 'string' && stu.name.trim()) {
        studentNames[stu.id] = stu.name.trim();
      }
    }
  }
  if (room?.studentNames) {
    for (const [sid, name] of Object.entries(room.studentNames)) {
      if (name.trim()) studentNames[sid] = name.trim();
    }
  }

  const claimedSeatIds = room ? Object.keys(room.claimedSeats) : [];
  return {
    hostConnected: Boolean(room?.hostConnected),
    connectedCount: room ? room.clients.size : 0,
    claimedSeatIds,
    teamNames,
    studentNames,
  };
}

function applySavedStudentNamesToState(room: RoomSession) {
  if (!room.state || !Array.isArray(room.state.students)) return;
  for (const stu of room.state.students) {
    if (stu?.id && room.studentNames[stu.id]) {
      stu.name = room.studentNames[stu.id];
    }
  }
}

function broadcastStateUpdated(room: RoomSession, excludeClientId?: string) {
  const sanitizedForStudent = sanitizeStateForStudent(room.state);
  const staffPayload = JSON.stringify({
    type: 'state:updated',
    state: room.state,
    hostConnected: room.hostConnected,
    claimedSeatIds: Object.keys(room.claimedSeats),
    studentNames: room.studentNames,
  });
  const studentPayload = JSON.stringify({
    type: 'state:updated',
    state: sanitizedForStudent,
    hostConnected: room.hostConnected,
    claimedSeatIds: Object.keys(room.claimedSeats),
    studentNames: room.studentNames,
  });

  room.clients.forEach((client) => {
    if (client.clientId !== excludeClientId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(client.role === 'student' ? studentPayload : staffPayload);
    }
  });
}

function broadcastPresence(room: RoomSession, excludeClientId?: string) {
  const payload = JSON.stringify({
    type: 'room:presence',
    hostConnected: room.hostConnected,
    claimedSeatIds: Object.keys(room.claimedSeats),
    studentNames: room.studentNames,
    connectedCount: room.clients.size,
  });
  room.clients.forEach((client) => {
    if (client.clientId !== excludeClientId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  // Public non-sensitive classroom lobby info (zero questions/answers/scores)
  app.get('/api/classroom', (_req, res) => {
    const room = rooms.get(DEFAULT_ROOM_CODE);
    res.json(getClassroomLobbySnapshot(room));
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

    if (!isEnvTeacherConfigured() && !claimedTeacherHash) {
      return res.status(409).json({
        error: 'No codes are set yet. Create your Teacher & Judge codes first.',
        needsSetup: true,
      });
    }

    if (isEnvTeacherConfigured()) {
      if (verifyPlainSecret(code, process.env.TEACHER_ACCESS_CODE!.trim())) {
        return res.json({ role: 'teacher', token: issueSessionToken('teacher') });
      }
    } else if (claimedTeacherHash && verifyPasscodeHash(code, claimedTeacherHash)) {
      return res.json({ role: 'teacher', token: issueSessionToken('teacher') });
    }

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
      claimedSeatIds: Object.keys(room.claimedSeats),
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

        // 1. Staff Create / Join OR Student Join (no room code required for students)
        if (msg.type === 'room:create' || msg.type === 'room:join') {
          const requestedRole = msg.role === 'student' ? 'student' : 'staff';

          if (requestedRole === 'student') {
            const studentId = typeof msg.studentId === 'string' ? msg.studentId.trim() : '';
            const studentName = typeof msg.studentName === 'string' ? msg.studentName.trim().slice(0, 40) : '';
            const seatInfo = parseStudentSeat(studentId);
            if (!seatInfo) {
              ws.send(JSON.stringify({ type: 'room:error', message: 'Please choose a valid Group and Student Number (#1–#6).' }));
              return;
            }
            if (!studentName) {
              ws.send(JSON.stringify({ type: 'room:error', message: 'Please write your name before joining.' }));
              return;
            }

            const code = DEFAULT_ROOM_CODE;
            let room = rooms.get(code);
            if (!room) {
              room = createEmptyRoom(code);
              rooms.set(code, room);
            }

            // Release any prior seat held by this same socket
            const prevClient = room.clients.get(clientId);
            if (prevClient?.studentId && room.claimedSeats[prevClient.studentId] === clientId) {
              delete room.claimedSeats[prevClient.studentId];
            }

            const existingOwnerId = room.claimedSeats[studentId];
            if (existingOwnerId && existingOwnerId !== clientId) {
              const ownerClient = room.clients.get(existingOwnerId);
              if (ownerClient && ownerClient.ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    type: 'room:error',
                    message: 'That Student Number is currently connected on another device. Pick another number or ask your Teacher.',
                  })
                );
                return;
              }
            }

            room.claimedSeats[studentId] = clientId;
            room.studentNames[studentId] = studentName;
            room.clients.set(clientId, {
              ws,
              clientId,
              role: 'student',
              studentId,
              teamId: seatInfo.teamId,
              displayName: studentName,
            });
            activeRoomCode = code;

            if (room.state && Array.isArray(room.state.students)) {
              const stu = room.state.students.find((s: { id: string }) => s.id === studentId);
              if (stu) stu.name = studentName;
            }

            ws.send(
              JSON.stringify({
                type: 'room:joined',
                code,
                clientId,
                role: 'student',
                studentId,
                studentName,
                teamId: seatInfo.teamId,
                hostConnected: room.hostConnected,
                state: sanitizeStateForStudent(room.state),
                claimedSeatIds: Object.keys(room.claimedSeats),
                studentNames: room.studentNames,
                teamMessages: room.teamMessages[seatInfo.teamId],
                connectedCount: room.clients.size,
              })
            );

            // Notify Teacher/Judge of the self-entered student name so host state syncs cleanly
            room.clients.forEach((client) => {
              if (client.role !== 'student' && client.ws.readyState === WebSocket.OPEN) {
                client.ws.send(
                  JSON.stringify({
                    type: 'student:name_updated',
                    studentId,
                    studentName,
                    teamId: seatInfo.teamId,
                  })
                );
              }
            });

            broadcastPresence(room, clientId);
            return;
          }

          // Staff authentication required for Teacher / Chief Judge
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
            room = createEmptyRoom(code);
            room.hostClientId = clientId;
            room.hostConnected = true;
            room.state = msg.state || null;
            applySavedStudentNamesToState(room);
            rooms.set(code, room);
          } else {
            room.hostClientId = clientId;
            room.hostConnected = true;
            if ((msg.type === 'room:create' || !room.state) && msg.state) {
              room.state = msg.state;
              applySavedStudentNamesToState(room);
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
              role: auth.role,
              hostConnected: true,
              state: room.state,
              claimedSeatIds: Object.keys(room.claimedSeats),
              studentNames: room.studentNames,
              allTeamMessages: room.teamMessages,
              connectedCount: room.clients.size,
            })
          );

          // Immediately sync sanitized live match state to any waiting students
          if (room.state) {
            broadcastStateUpdated(room, clientId);
          }
          broadcastPresence(room, clientId);
          return;
        }

        // 2. Authoritative State Sync (Strictly Teacher or Chief Judge only!)
        if (msg.type === 'state:sync') {
          if (!activeRoomCode) return;
          const room = rooms.get(activeRoomCode);
          if (!room) return;
          const sender = room.clients.get(clientId);
          if (!sender || (sender.role !== 'teacher' && sender.role !== 'judge')) {
            ws.send(
              JSON.stringify({
                type: 'room:error',
                message: 'Only the Teacher or Chief Judge can advance or update tournament state.',
              })
            );
            return;
          }

          const prevId = room.state?.id;
          const nextId = msg.state?.id;
          const isNewMatch = Boolean(prevId && nextId && prevId !== nextId);
          room.state = msg.state;

          if (isNewMatch) {
            room.studentNames = {};
            room.teamMessages = { alpha: [], beta: [], gamma: [], delta: [] };
          } else if (room.state && Array.isArray(room.state.students)) {
            // Preserve any connected student self-entered names if blank in incoming payload
            for (const stu of room.state.students) {
              if (stu?.id) {
                const incoming = typeof stu.name === 'string' ? stu.name.trim() : '';
                if (incoming) {
                  room.studentNames[stu.id] = incoming.slice(0, 40);
                } else if (room.studentNames[stu.id]) {
                  stu.name = room.studentNames[stu.id];
                }
              }
            }
          }
          room.hostConnected = true;
          room.updatedAt = Date.now();
          broadcastStateUpdated(room, clientId);
          return;
        }

        // 3. Student Answer Submission (Forwarded to Teacher Host for Authoritative Grading)
        if (msg.type === 'student:action') {
          if (!activeRoomCode) return;
          const room = rooms.get(activeRoomCode);
          if (!room) return;
          const sender = room.clients.get(clientId);
          if (!sender || sender.role !== 'student' || !sender.studentId || !sender.teamId) {
            return;
          }

          const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : null;
          if (!payload || typeof payload.actionType !== 'string') return;

          // Enforce seat identity server-side
          const sanitizedPayload = {
            ...payload,
            studentId: sender.studentId,
            teamId: sender.teamId,
          };

          const hostClient =
            (room.hostClientId && room.clients.get(room.hostClientId)) ||
            Array.from(room.clients.values()).find((c) => c.role === 'teacher') ||
            Array.from(room.clients.values()).find((c) => c.role === 'judge');

          if (hostClient && hostClient.ws.readyState === WebSocket.OPEN) {
            hostClient.ws.send(
              JSON.stringify({
                type: 'student:action_received',
                fromStudentId: sender.studentId,
                fromTeamId: sender.teamId,
                payload: sanitizedPayload,
              })
            );
          } else {
            ws.send(
              JSON.stringify({
                type: 'room:error',
                message: 'Teacher host is currently offline. Wait for the Teacher screen to reconnect.',
              })
            );
          }
          return;
        }

        // 4. Real-Time Team Huddle & Teammate Assist Channel (Isolated per Group + Staff)
        if (msg.type === 'team:message') {
          if (!activeRoomCode) return;
          const room = rooms.get(activeRoomCode);
          if (!room) return;
          const sender = room.clients.get(clientId);
          if (!sender) return;

          const targetTeamId: TeamId | null =
            sender.role === 'student'
              ? sender.teamId || null
              : TEAM_IDS.includes(msg.teamId)
              ? msg.teamId
              : null;

          if (!targetTeamId) return;

          const rawText = typeof msg.text === 'string' ? msg.text.trim().slice(0, 200) : '';
          if (!rawText) return;

          const allowedKinds = ['chat', 'hint_request', 'method_vote', 'cheer'] as const;
          const kind = allowedKinds.includes(msg.kind) ? msg.kind : 'chat';
          const suggestedMethod =
            typeof msg.suggestedMethod === 'string' ? msg.suggestedMethod.slice(0, 40) : undefined;

          const entry: TeamMessage = {
            id: `tm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            teamId: targetTeamId,
            studentId: sender.studentId || sender.role,
            senderName: sender.displayName,
            kind,
            text: rawText,
            suggestedMethod,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };

          const list = room.teamMessages[targetTeamId];
          list.push(entry);
          if (list.length > 30) {
            list.splice(0, list.length - 30);
          }

          const outMsg = JSON.stringify({
            type: 'team:message_received',
            teamId: targetTeamId,
            message: entry,
          });

          room.clients.forEach((client) => {
            if (
              client.ws.readyState === WebSocket.OPEN &&
              (client.role !== 'student' || client.teamId === targetTeamId)
            ) {
              client.ws.send(outMsg);
            }
          });
        }
      } catch {
        ws.send(JSON.stringify({ type: 'room:error', message: 'Invalid message payload.' }));
      }
    });

    ws.on('close', () => {
      if (!activeRoomCode) return;
      const room = rooms.get(activeRoomCode);
      if (!room) return;
      const departed = room.clients.get(clientId);
      room.clients.delete(clientId);

      if (departed?.studentId && room.claimedSeats[departed.studentId] === clientId) {
        delete room.claimedSeats[departed.studentId];
      }

      if (room.hostClientId === clientId) {
        const nextHost =
          Array.from(room.clients.values()).find((c) => c.role === 'teacher') ||
          Array.from(room.clients.values()).find((c) => c.role === 'judge') ||
          null;
        room.hostClientId = nextHost?.clientId || null;
        room.hostConnected = Boolean(nextHost);
      } else {
        room.hostConnected = Array.from(room.clients.values()).some(
          (c) => c.role === 'teacher' || c.role === 'judge'
        );
      }

      broadcastPresence(room);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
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
