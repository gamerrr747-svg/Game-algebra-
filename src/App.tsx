import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildRoundsPayload,
  createInitialTournamentState,
  getStudentDisplayName,
} from './data/defaultState';
import {
  DifficultyLevel,
  OperationMode,
  QuadraticTopic,
  ROUNDS_META,
  TEAM_ROLES,
  TeamId,
  TournamentMode,
  TournamentState,
  UserPerspective,
} from './types/tournament';
import { AccessGate } from './components/AccessGate';
import { Header, ActiveTab } from './components/Header';
import { MultiplayerBar } from './components/MultiplayerBar';
import { TournamentArena } from './components/TournamentArena';
import { PracticeArena } from './components/PracticeArena';
import { LeaderboardView } from './components/LeaderboardView';
import { AssessmentView } from './components/AssessmentView';
import { JudgeDashboard } from './components/JudgeDashboard';
import { TeacherDashboard } from './components/TeacherDashboard';
import { soundFX } from './utils/sound';

const STORAGE_KEY = 'quadratic_league_state_v2';

function loadInitialState(): TournamentState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TournamentState;
      if (parsed && parsed.teams && parsed.students && parsed.round1) {
        return {
          ...parsed,
          roundPhase: parsed.roundPhase || 'RULES_BRIEFING',
          activeSubStep: parsed.activeSubStep || 1,
          rulesAcknowledged: Boolean(parsed.rulesAcknowledged),
        };
      }
    }
  } catch {
    // ignore corrupted localStorage and fall back cleanly
  }
  return createInitialTournamentState('80min');
}

export default function App() {
  const [state, setState] = useState<TournamentState>(loadInitialState);
  const [accessMode, setAccessMode] = useState<'gate' | 'app'>('gate');
  const [staffToken, setStaffToken] = useState<string | null>(null);
  const [serverOffline, setServerOffline] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('tournament');
  const [projectorMode, setProjectorMode] = useState(false);
  const [operationMode, setOperationMode] = useState<OperationMode>('projector');
  const [perspective, setPerspective] = useState<UserPerspective>('teacher');
  const [activeStudentId, setActiveStudentId] = useState<string>('stu_alpha_1');
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // WebSocket Multiplayer State
  const wsRef = useRef<WebSocket | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [hostConnected, setHostConnected] = useState(false);
  const [connectedCount, setConnectedCount] = useState(0);
  const [claimedSeats, setClaimedSeats] = useState<Record<string, string>>({});
  const [roomError, setRoomError] = useState<string | null>(null);
  const isRemoteSyncRef = useRef(false);

  // Check backend health once on mount for offline fallback awareness
  useEffect(() => {
    fetch('/api/health')
      .then((res) => {
        if (!res.ok) setServerOffline(true);
      })
      .catch(() => setServerOffline(true));
  }, []);

  // Persist to localStorage automatically (staff only — students receive host state over WebSocket)
  useEffect(() => {
    if (perspective === 'student') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // storage full or restricted
    }
  }, [state, perspective]);

  // Countdown timer interval
  useEffect(() => {
    if (!state.timerRunning) return;
    const id = window.setInterval(() => {
      setState((prev) => {
        if (!prev.timerRunning) return prev;
        if (prev.timerSecondsRemaining <= 1) {
          soundFX.playRoundStart();
          return { ...prev, timerSecondsRemaining: 0, timerRunning: false };
        }
        if (prev.timerSecondsRemaining <= 11) {
          soundFX.playTick();
        }
        return { ...prev, timerSecondsRemaining: prev.timerSecondsRemaining - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.timerRunning]);

  // Fullscreen change listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Broadcast state over WebSocket when Teacher or Judge updates it in Multiplayer Mode
  const broadcastStateIfHost = useCallback(
    (nextState: TournamentState) => {
      if (
        operationMode === 'multiplayer' &&
        roomCode &&
        wsRef.current?.readyState === WebSocket.OPEN &&
        (perspective === 'teacher' || perspective === 'judge') &&
        !isRemoteSyncRef.current
      ) {
        wsRef.current.send(JSON.stringify({ type: 'state:sync', state: nextState }));
      }
    },
    [operationMode, roomCode, perspective]
  );

  const handleUpdateState = useCallback(
    (updater: (prev: TournamentState) => TournamentState) => {
      setState((prev) => {
        const next = updater(prev);
        if (
          operationMode === 'multiplayer' &&
          roomCode &&
          wsRef.current?.readyState === WebSocket.OPEN &&
          !isRemoteSyncRef.current
        ) {
          if (perspective === 'teacher' || perspective === 'judge') {
            wsRef.current.send(JSON.stringify({ type: 'state:sync', state: next }));
          } else if (perspective === 'student') {
            wsRef.current.send(
              JSON.stringify({
                type: 'student:action',
                studentId: activeStudentId,
                action: {
                  studentRecord: next.students.find((s) => s.id === activeStudentId),
                  round1Item: next.round1.find((a) => a.studentId === activeStudentId),
                  round2Stages: Object.fromEntries(
                    (['alpha', 'beta', 'gamma', 'delta'] as TeamId[]).map((tid) => [
                      tid,
                      next.round2[tid].stages.filter((st) => st.studentId === activeStudentId),
                    ])
                  ),
                  round3Case: next.round3.find((c) => c.studentId === activeStudentId),
                  round4Entries: Object.fromEntries(
                    (['alpha', 'beta', 'gamma', 'delta'] as TeamId[]).map((tid) => [
                      tid,
                      next.round4.teamEntries[tid].filter((e) => e.studentId === activeStudentId),
                    ])
                  ),
                  round5Stages: Object.fromEntries(
                    (['alpha', 'beta', 'gamma', 'delta'] as TeamId[]).map((tid) => [
                      tid,
                      next.round5.teamStages[tid].filter((s) => s.studentId === activeStudentId),
                    ])
                  ),
                  round6Stages: Object.fromEntries(
                    (['alpha', 'beta', 'gamma', 'delta'] as TeamId[]).map((tid) => [
                      tid,
                      next.round6.teamStages[tid].filter((s) => s.studentId === activeStudentId),
                    ])
                  ),
                },
              })
            );
          }
        }
        return next;
      });
    },
    [operationMode, roomCode, perspective, activeStudentId]
  );

  // Connect WebSocket helper
  const connectWebSocket = useCallback(
    (onOpenCallback: (ws: WebSocket) => void) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        onOpenCallback(wsRef.current);
        return;
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setRoomError(null);
        onOpenCallback(ws);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'room:created' || msg.type === 'room:joined') {
            setRoomCode(msg.code);
            setOperationMode('multiplayer');
            setHostConnected(Boolean(msg.hostConnected ?? msg.type === 'room:created'));
            setClaimedSeats(msg.claimedSeats || {});
            setConnectedCount(msg.connectedCount || 1);
            setRoomError(null);
            if (msg.type === 'room:joined') {
              setAccessMode('app');
              if (msg.state) {
                isRemoteSyncRef.current = true;
                setState(msg.state);
                setTimeout(() => {
                  isRemoteSyncRef.current = false;
                }, 50);
              }
            }
          } else if (msg.type === 'room:presence') {
            if (typeof msg.hostConnected === 'boolean') {
              setHostConnected(msg.hostConnected);
            }
            setClaimedSeats(msg.claimedSeats || {});
            setConnectedCount(msg.connectedCount || 1);
          } else if (msg.type === 'state:updated' && msg.state) {
            if (typeof msg.hostConnected === 'boolean') {
              setHostConnected(msg.hostConnected);
            } else {
              setHostConnected(true);
            }
            isRemoteSyncRef.current = true;
            setState(msg.state);
            setTimeout(() => {
              isRemoteSyncRef.current = false;
            }, 50);
          } else if (msg.type === 'student:action_received' && msg.action && msg.studentId) {
            setState((prev) => {
              const next = structuredClone(prev);
              const sid = msg.studentId as string;
              const act = msg.action;
              if (act.studentRecord) {
                const idx = next.students.findIndex((s) => s.id === sid);
                if (idx >= 0) {
                  const existing = next.students[idx];
                  // Preserve teacher-controlled roster & official MYP grade fields
                  next.students[idx] = {
                    ...act.studentRecord,
                    id: existing.id,
                    name: existing.name,
                    teamId: existing.teamId,
                    seatIndex: existing.seatIndex,
                    role: existing.role,
                    accommodations: existing.accommodations,
                    criterionALevel: existing.criterionALevel,
                    criterionBLevel: existing.criterionBLevel,
                    teacherComment: existing.teacherComment,
                  };
                }
              }
              if (act.round1Item) {
                const idx = next.round1.findIndex((a) => a.studentId === sid);
                if (idx >= 0) next.round1[idx] = act.round1Item;
              }
              if (act.round3Case) {
                const idx = next.round3.findIndex((c) => c.studentId === sid);
                if (idx >= 0) next.round3[idx] = act.round3Case;
              }
              (['alpha', 'beta', 'gamma', 'delta'] as TeamId[]).forEach((tid) => {
                if (act.round2Stages?.[tid]) {
                  for (const st of act.round2Stages[tid]) {
                    const idx = next.round2[tid].stages.findIndex((x) => x.stage === st.stage);
                    if (idx >= 0) next.round2[tid].stages[idx] = st;
                  }
                }
                if (act.round4Entries?.[tid]) {
                  for (const en of act.round4Entries[tid]) {
                    const idx = next.round4.teamEntries[tid].findIndex((x) => x.studentId === en.studentId);
                    if (idx >= 0) next.round4.teamEntries[tid][idx] = en;
                  }
                }
                if (act.round5Stages?.[tid]) {
                  for (const st of act.round5Stages[tid]) {
                    const idx = next.round5.teamStages[tid].findIndex((x) => x.stage === st.stage);
                    if (idx >= 0) next.round5.teamStages[tid][idx] = st;
                  }
                }
                if (act.round6Stages?.[tid]) {
                  for (const st of act.round6Stages[tid]) {
                    const idx = next.round6.teamStages[tid].findIndex((x) => x.stage === st.stage);
                    if (idx >= 0) next.round6.teamStages[tid][idx] = st;
                  }
                }

                // Authoritative score & accuracy recomputation per team
                const r1Items = next.round1.filter((a) => a.teamId === tid);
                const r1All = r1Items.length === 6 && r1Items.every((a) => a.status === 'completed');
                next.teams[tid].roundScores[1] = Math.min(
                  r1All ? 12 : 11,
                  r1Items.reduce((s, a) => s + a.pointsAwarded, 0)
                );

                const r2Stages = next.round2[tid].stages;
                const r2All = r2Stages.length === 6 && r2Stages.every((s) => s.status === 'completed');
                next.teams[tid].roundScores[2] = Math.min(
                  r2All ? 12 : 11,
                  r2Stages.reduce((s, a) => s + a.pointsAwarded, 0)
                );

                const r3Items = next.round3.filter((c) => c.teamId === tid);
                const r3All = r3Items.length === 6 && r3Items.every((c) => c.status === 'completed');
                next.teams[tid].roundScores[3] = Math.min(
                  r3All ? 12 : 11,
                  r3Items.reduce((s, a) => s + a.pointsAwarded, 0)
                );

                const r4Entries = next.round4.teamEntries[tid];
                const r4All = r4Entries.length === 6 && r4Entries.every((e) => e.status === 'completed');
                next.teams[tid].roundScores[4] = Math.min(
                  r4All ? 16 : 15,
                  r4Entries.reduce((s, e) => s + e.pointsAwarded, 0)
                );

                const r5Stages = next.round5.teamStages[tid];
                const r5All = r5Stages.length === 6 && r5Stages.every((s) => s.status === 'completed');
                next.teams[tid].roundScores[5] = Math.min(
                  r5All ? 24 : 23,
                  r5Stages.reduce((s, a) => s + a.pointsAwarded, 0)
                );

                const r6Stages = next.round6.teamStages[tid];
                const r6All = r6Stages.length === 6 && r6Stages.every((s) => s.status === 'completed');
                next.teams[tid].roundScores[6] = Math.min(
                  r6All ? 24 : 23,
                  r6Stages.reduce((s, a) => s + a.pointsAwarded, 0)
                );

                const teamMembers = next.students.filter((s) => s.teamId === tid);
                next.teams[tid].totalTasksAttempted = teamMembers.reduce(
                  (sum, m) => sum + m.questionsAttempted,
                  0
                );
                next.teams[tid].totalTasksCorrect = teamMembers.reduce(
                  (sum, m) => sum + m.questionsCorrect,
                  0
                );
                next.teams[tid].completedTasksCount = next.teams[tid].totalTasksAttempted;
              });
              if (ws.readyState === WebSocket.OPEN && perspective === 'teacher') {
                ws.send(JSON.stringify({ type: 'state:sync', state: next }));
              }
              return next;
            });
          } else if (msg.type === 'room:error') {
            setRoomError(msg.message || 'Multiplayer error');
          }
        } catch {
          // ignore invalid socket payload
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
      };

      ws.onerror = () => {
        setWsConnected(false);
        setRoomError('Multiplayer server unavailable; Classroom Projector mode remains fully functional.');
      };
    },
    [perspective]
  );

  const handleCreateRoom = (overrideToken?: string) => {
    const tokenToUse = overrideToken ?? staffToken;
    if (!tokenToUse) {
      setRoomError('Teacher or Chief Judge authentication required for live student sync.');
      return;
    }
    setOperationMode('multiplayer');
    connectWebSocket((ws) => {
      ws.send(JSON.stringify({ type: 'room:create', state, token: tokenToUse }));
    });
  };

  const handleJoinStudentRoom = (studentId: string) => {
    setPerspective('student');
    setActiveStudentId(studentId);
    setProjectorMode(false);
    setActiveTab('tournament');
    setOperationMode('multiplayer');
    const chosen = state.students.find((s) => s.id === studentId);
    connectWebSocket((ws) => {
      ws.send(
        JSON.stringify({
          type: 'room:join',
          code: 'CLASS',
          role: 'student',
          studentId,
          displayName: chosen ? getStudentDisplayName(chosen) : studentId,
        })
      );
    });
  };

  const handleLeaveRoom = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setRoomCode(null);
    setWsConnected(false);
    setHostConnected(false);
    setConnectedCount(0);
    setClaimedSeats({});
    setOperationMode('projector');
  };

  const handleLogout = () => {
    handleLeaveRoom();
    setStaffToken(null);
    setRoomError(null);
    setProjectorMode(false);
    setActiveTab('tournament');
    setAccessMode('gate');
  };

  const handleSound = (type: 'correct' | 'incorrect' | 'roundStart' | 'victory') => {
    if (type === 'correct') soundFX.playCorrect();
    else if (type === 'incorrect') soundFX.playIncorrect();
    else if (type === 'roundStart') soundFX.playRoundStart();
    else soundFX.playVictory();
  };

  const handleToggleMute = () => {
    const nextMuted = !muted;
    soundFX.muted = nextMuted;
    setMuted(nextMuted);
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleRotateRoles = () => {
    handleUpdateState((prev) => {
      const next = structuredClone(prev);
      const teamIds: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];
      teamIds.forEach((tid) => {
        const members = next.students
          .filter((s) => s.teamId === tid)
          .sort((a, b) => a.seatIndex - b.seatIndex);
        members.forEach((stu) => {
          const curIdx = TEAM_ROLES.indexOf(stu.role as (typeof TEAM_ROLES)[number]);
          const nextIdx = curIdx >= 0 ? (curIdx + 1) % TEAM_ROLES.length : stu.seatIndex;
          stu.role = TEAM_ROLES[nextIdx];
        });
      });
      return next;
    });
  };

  const handleAdvanceRound = () => {
    handleUpdateState((prev) => {
      const next = structuredClone(prev);
      if (next.currentRound < 6) {
        const nextRound = (next.currentRound + 1) as 1 | 2 | 3 | 4 | 5 | 6;
        next.currentRound = nextRound;
        next.roundPhase = 'RULES_BRIEFING';
        next.activeSubStep = 1;
        next.rulesAcknowledged = false;
        next.timerRunning = false;
        next.timerSecondsRemaining =
          next.roundDurations[nextRound] ||
          ROUNDS_META.find((r) => r.number === nextRound)!.durationMinutes * 60;

        // Auto-rotate roles after each round
        const teamIds: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];
        teamIds.forEach((tid) => {
          const members = next.students
            .filter((s) => s.teamId === tid)
            .sort((a, b) => a.seatIndex - b.seatIndex);
          members.forEach((stu) => {
            const curIdx = TEAM_ROLES.indexOf(stu.role as (typeof TEAM_ROLES)[number]);
            const nextIdx = curIdx >= 0 ? (curIdx + 1) % TEAM_ROLES.length : stu.seatIndex;
            stu.role = TEAM_ROLES[nextIdx];
          });
        });

        // Update suggested lesson transition
        if (next.mode === '80min' && nextRound >= 5) {
          next.currentLesson = 2;
        } else if (next.mode === '120min') {
          next.currentLesson = nextRound <= 2 ? 1 : nextRound <= 4 ? 2 : 3;
        }
        soundFX.playRoundStart();
      } else {
        next.tournamentCompleted = true;
        next.timerRunning = false;
        soundFX.playVictory();
      }
      return next;
    });
    if (state.currentRound === 6) {
      setActiveTab('leaderboard');
    }
  };

  const handleSelectRandomPresenter = (teamId?: TeamId) => {
    handleUpdateState((prev) => {
      const next = structuredClone(prev);
      const pool = next.students.filter(
        (s) => s.teamId !== 'judge' && (!teamId || s.teamId === teamId)
      );
      if (pool.length === 0) return prev;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      next.lastSelectedPresenter = {
        teamId: chosen.teamId as TeamId,
        studentId: chosen.id,
        studentName: getStudentDisplayName(chosen),
      };
      return next;
    });
  };

  const handleRegenerateQuestions = (difficulty: DifficultyLevel, topics: QuadraticTopic[]) => {
    handleUpdateState((prev) => {
      const next = structuredClone(prev);
      next.difficulty = difficulty;
      next.enabledTopics = topics;
      const payload = buildRoundsPayload(
        next.students,
        difficulty,
        topics,
        Math.floor(Math.random() * 4),
        Math.floor(Math.random() * 3)
      );
      next.round1 = payload.round1;
      next.round2 = payload.round2;
      next.round3 = payload.round3;
      next.round4 = payload.round4;
      next.round5 = payload.round5;
      next.round6 = payload.round6;
      next.roundPhase = 'RULES_BRIEFING';
      next.activeSubStep = 1;
      next.rulesAcknowledged = false;
      return next;
    });
  };

  const handleResetTournament = () => {
    const fresh = createInitialTournamentState(state.mode);
    setState(fresh);
    broadcastStateIfHost(fresh);
    setActiveTab('tournament');
  };

  if (accessMode === 'gate') {
    return (
      <AccessGate
        state={state}
        serverOffline={serverOffline}
        roomError={roomError}
        onAuthenticatedStaff={(role, token) => {
          setPerspective(role);
          setStaffToken(token);
          setRoomError(null);
          setActiveTab('tournament');
          setAccessMode('app');
          // Auto-start live classroom sync so students can join by group + number immediately
          handleCreateRoom(token);
        }}
        onJoinStudentRoom={handleJoinStudentRoom}
        onEnterOfflineProjector={() => {
          setPerspective('teacher');
          setStaffToken(null);
          setOperationMode('projector');
          setActiveTab('tournament');
          setAccessMode('app');
        }}
      />
    );
  }

  const effectiveTab: ActiveTab =
    perspective === 'student' && (activeTab === 'controls' || activeTab === 'practice')
      ? 'tournament'
      : activeTab;

  const activeStuObj = state.students.find((s) => s.id === activeStudentId);
  const waitingForHost = perspective === 'student' && !hostConnected;

  return (
    <div className="min-h-screen bg-[#FDFBF7] text-[#121E36] flex flex-col">
      <Header
        activeTab={effectiveTab}
        onSelectTab={(t) => {
          if (perspective === 'student' && (t === 'controls' || t === 'practice')) return;
          setActiveTab(t);
          if (t !== 'tournament') setProjectorMode(false);
        }}
        perspective={perspective}
        projectorMode={projectorMode}
        onToggleProjector={() => {
          if (perspective === 'student') return;
          setActiveTab('tournament');
          setProjectorMode((p) => !p);
        }}
        onLogout={handleLogout}
      />

      <MultiplayerBar
        state={state}
        perspective={perspective}
        activeStudentId={activeStudentId}
        muted={muted}
        onToggleMute={handleToggleMute}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        roomCode={roomCode}
        wsConnected={wsConnected}
        connectedCount={connectedCount}
        claimedSeats={claimedSeats}
        roomError={roomError}
        onCreateRoom={() => handleCreateRoom()}
        onLeaveRoom={handleLeaveRoom}
        onSetTournamentMode={(m: TournamentMode) => {
          if (perspective === 'student') return;
          handleUpdateState((p) => ({
            ...p,
            mode: m,
            currentLesson: m === '80min' && p.currentLesson === 3 ? 2 : p.currentLesson,
          }));
        }}
        onLogout={handleLogout}
      />

      <div className="flex-1">
        {waitingForHost ? (
          <main className="max-w-2xl mx-auto px-4 py-16">
            <div className="rounded-3xl border-2 border-[#46178F] bg-white p-8 text-center space-y-4 shadow-lg">
              <div className="text-xs font-bold tracking-wider text-[#46178F]">
                CONNECTED TO LIVE CLASSROOM
              </div>
              <h1 className="font-display text-3xl font-bold text-[#121E36]">
                Waiting for Teacher to Start
              </h1>
              <p className="text-sm text-[#4A5873]">
                You are seated as{' '}
                <strong className="text-[#121E36]">
                  {activeStuObj ? getStudentDisplayName(activeStuObj) : 'Student'}
                </strong>{' '}
                in{' '}
                <strong className="text-[#121E36]">
                  {activeStuObj && activeStuObj.teamId !== 'judge'
                    ? state.teams[activeStuObj.teamId].name
                    : 'Your Group'}
                </strong>
                . As soon as your Teacher opens the session, the Rules Briefing and active wave will appear automatically.
              </p>
            </div>
          </main>
        ) : (
          <>
            {effectiveTab === 'tournament' && (
              <TournamentArena
                state={state}
                perspective={perspective}
                activeStudentId={activeStudentId}
                projectorMode={perspective === 'student' ? false : projectorMode}
                onUpdateState={handleUpdateState}
                onSound={handleSound}
                onSelectRandomPresenter={handleSelectRandomPresenter}
                onAdvanceRound={handleAdvanceRound}
                onRotateRoles={handleRotateRoles}
              />
            )}

            {effectiveTab === 'leaderboard' && <LeaderboardView state={state} />}

            {effectiveTab === 'practice' && perspective !== 'student' && (
              <PracticeArena state={state} onSound={handleSound} />
            )}

            {effectiveTab === 'assessment' && (
              <AssessmentView
                state={state}
                perspective={perspective}
                activeStudentId={activeStudentId}
                onUpdateState={handleUpdateState}
                onSound={handleSound}
              />
            )}
          </>
        )}

        {effectiveTab === 'controls' && perspective !== 'student' && (
          <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 space-y-8">
            {perspective === 'judge' && (
              <JudgeDashboard
                state={state}
                onUpdateState={handleUpdateState}
                onGoToTournament={() => setActiveTab('tournament')}
              />
            )}
            {perspective === 'teacher' && (
              <>
                <TeacherDashboard
                  state={state}
                  staffToken={staffToken}
                  onUpdateState={handleUpdateState}
                  onRegenerateQuestions={handleRegenerateQuestions}
                  onRotateRoles={handleRotateRoles}
                  onResetTournament={handleResetTournament}
                  onSound={handleSound}
                />
                <JudgeDashboard
                  state={state}
                  onUpdateState={handleUpdateState}
                  onGoToTournament={() => setActiveTab('tournament')}
                />
              </>
            )}
          </main>
        )}
      </div>

      <footer className="no-print border-t border-[#E4E1D6] bg-[#FDFBF7] py-4 px-4 sm:px-8 text-xs text-[#4A5873]">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            Quadratic League · Grade 8 IB MYP Mathematics · {state.mode === '80min' ? '80-Minute (2 Lessons)' : '120-Minute (3 Lessons)'}
          </span>
          <span>
            Offline-ready localStorage persistence · Optional WebSocket multiplayer · Criterion A &amp; B assessed independently
          </span>
        </div>
      </footer>
    </div>
  );
}
