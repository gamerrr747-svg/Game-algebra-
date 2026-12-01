import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildRoundsPayload,
  createInitialTournamentState,
  getStudentDisplayName,
} from './data/defaultState';
import {
  DifficultyLevel,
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
  const [perspective, setPerspective] = useState<UserPerspective>('teacher');
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Authenticated Staff WebSocket Sync (syncs Teacher & Chief Judge screens)
  const wsRef = useRef<WebSocket | null>(null);
  const isRemoteSyncRef = useRef(false);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => {
        if (!res.ok) setServerOffline(true);
      })
      .catch(() => setServerOffline(true));
  }, []);

  useEffect(() => {
    if (accessMode !== 'app') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // storage full or restricted
    }
  }, [state, accessMode]);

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

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const connectStaffSync = useCallback((token: string, role: 'teacher' | 'judge', initialState: TournamentState) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: role === 'teacher' ? 'room:create' : 'room:join',
          state: initialState,
          token,
        })
      );
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: role === 'teacher' ? 'room:create' : 'room:join',
          state: initialState,
          token,
        })
      );
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if ((msg.type === 'room:joined' || msg.type === 'state:updated') && msg.state) {
          isRemoteSyncRef.current = true;
          setState(msg.state);
          setTimeout(() => {
            isRemoteSyncRef.current = false;
          }, 50);
        }
      } catch {
        // ignore invalid payload
      }
    };
  }, []);

  const handleUpdateState = useCallback(
    (updater: (prev: TournamentState) => TournamentState) => {
      setState((prev) => {
        const next = updater(prev);
        if (
          staffToken &&
          wsRef.current?.readyState === WebSocket.OPEN &&
          !isRemoteSyncRef.current
        ) {
          wsRef.current.send(JSON.stringify({ type: 'state:sync', state: next }));
        }
        return next;
      });
    },
    [staffToken]
  );

  const handleLogout = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setStaffToken(null);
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
    if (staffToken && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'state:sync', state: fresh }));
    }
    setActiveTab('tournament');
  };

  if (accessMode === 'gate' || !staffToken) {
    return (
      <AccessGate
        serverOffline={serverOffline}
        onAuthenticatedStaff={(role, token) => {
          setPerspective(role);
          setStaffToken(token);
          setActiveTab('tournament');
          setAccessMode('app');
          connectStaffSync(token, role, state);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FDFBF7] text-[#121E36] flex flex-col">
      <Header
        activeTab={activeTab}
        onSelectTab={(t) => {
          setActiveTab(t);
          if (t !== 'tournament') setProjectorMode(false);
        }}
        perspective={perspective}
        projectorMode={projectorMode}
        onToggleProjector={() => {
          setActiveTab('tournament');
          setProjectorMode((p) => !p);
        }}
        onLogout={handleLogout}
      />

      <MultiplayerBar
        state={state}
        perspective={perspective}
        muted={muted}
        onToggleMute={handleToggleMute}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        onSetTournamentMode={(m: TournamentMode) => {
          handleUpdateState((p) => ({
            ...p,
            mode: m,
            currentLesson: m === '80min' && p.currentLesson === 3 ? 2 : p.currentLesson,
          }));
        }}
        onLogout={handleLogout}
      />

      <div className="flex-1">
        {activeTab === 'tournament' && (
          <TournamentArena
            state={state}
            perspective={perspective}
            activeStudentId={state.chiefJudgeId}
            projectorMode={projectorMode}
            onUpdateState={handleUpdateState}
            onSound={handleSound}
            onSelectRandomPresenter={handleSelectRandomPresenter}
            onAdvanceRound={handleAdvanceRound}
            onRotateRoles={handleRotateRoles}
          />
        )}

        {activeTab === 'leaderboard' && <LeaderboardView state={state} />}

        {activeTab === 'practice' && <PracticeArena state={state} onSound={handleSound} />}

        {activeTab === 'assessment' && (
          <AssessmentView
            state={state}
            perspective={perspective}
            activeStudentId={state.chiefJudgeId}
            onUpdateState={handleUpdateState}
            onSound={handleSound}
          />
        )}

        {activeTab === 'controls' && (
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
            Quadratic League · Grade 8 IB MYP Mathematics ·{' '}
            {state.mode === '80min' ? '80-Minute (2 Lessons)' : '120-Minute (3 Lessons)'}
          </span>
          <span>
            Private Teacher &amp; Chief Judge Console · Criterion A &amp; B assessed independently
          </span>
        </div>
      </footer>
    </div>
  );
}
