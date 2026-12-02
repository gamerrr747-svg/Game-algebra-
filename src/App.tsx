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
  StudentActionPayload,
  TEAM_ROLES,
  TeamId,
  TeamMessage,
  TeamMessageKind,
  TournamentState,
  UserPerspective,
} from './types/tournament';
import {
  checkEquivalentQuadraticEquation,
  checkStudentRoots,
  evaluateSafeNumericExpression,
} from './math/quadraticEngine';
import { AccessGate } from './components/AccessGate';
import { Header, ActiveTab } from './components/Header';
import { TournamentArena } from './components/TournamentArena';
import { PracticeArena } from './components/PracticeArena';
import { LeaderboardView } from './components/LeaderboardView';
import { AssessmentView } from './components/AssessmentView';
import { JudgeDashboard } from './components/JudgeDashboard';
import { TeacherDashboard } from './components/TeacherDashboard';
import { soundFX } from './utils/sound';
import { Clock, Users } from 'lucide-react';

const STORAGE_KEY = 'quadratic_league_state_v2';

const EMPTY_TEAM_MESSAGES: Record<TeamId, TeamMessage[]> = {
  alpha: [],
  beta: [],
  gamma: [],
  delta: [],
};

function detectPortalModeFromUrl(): 'student' | 'host' {
  if (typeof window === 'undefined') return 'student';
  const path = window.location.pathname.toLowerCase();
  if (
    path.startsWith('/host') ||
    path.startsWith('/teacher') ||
    path.startsWith('/judge') ||
    path.startsWith('/staff')
  ) {
    return 'host';
  }
  const params = new URLSearchParams(window.location.search);
  const portalParam = (params.get('portal') || params.get('role') || '').toLowerCase();
  if (portalParam === 'host' || portalParam === 'teacher' || portalParam === 'judge') {
    return 'host';
  }
  return 'student';
}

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

function recomputeTeamScoreOnHost(
  draft: TournamentState,
  teamId: TeamId,
  roundNum: 1 | 2 | 3 | 4 | 5 | 6
) {
  let rawScore = 0;
  let allSixContributed = false;

  if (roundNum === 1) {
    const items = draft.round1.filter((a) => a.teamId === teamId);
    rawScore = items.reduce((sum, a) => sum + a.pointsAwarded, 0);
    allSixContributed = items.length === 6 && items.every((a) => a.status === 'completed');
  } else if (roundNum === 2) {
    const stages = draft.round2[teamId].stages;
    rawScore = stages.reduce((sum, s) => sum + s.pointsAwarded, 0);
    allSixContributed = stages.length === 6 && stages.every((s) => s.status === 'completed');
  } else if (roundNum === 3) {
    const items = draft.round3.filter((c) => c.teamId === teamId);
    rawScore = items.reduce((sum, c) => sum + c.pointsAwarded, 0);
    allSixContributed = items.length === 6 && items.every((c) => c.status === 'completed');
  } else if (roundNum === 4) {
    const entries = draft.round4.teamEntries[teamId];
    rawScore = entries.reduce((sum, e) => sum + e.pointsAwarded, 0);
    allSixContributed = entries.length === 6 && entries.every((e) => e.status === 'completed');
  } else if (roundNum === 5) {
    const stages = draft.round5.teamStages[teamId];
    rawScore = stages.reduce((sum, s) => sum + s.pointsAwarded, 0);
    allSixContributed = stages.length === 6 && stages.every((s) => s.status === 'completed');
  } else if (roundNum === 6) {
    const stages = draft.round6.teamStages[teamId];
    rawScore = stages.reduce((sum, s) => sum + s.pointsAwarded, 0);
    allSixContributed = stages.length === 6 && stages.every((s) => s.status === 'completed');
  }

  const maxPts = ROUNDS_META.find((r) => r.number === roundNum)!.maxPoints;
  const capped = allSixContributed ? Math.min(maxPts, rawScore) : Math.min(maxPts - 1, rawScore);
  draft.teams[teamId].roundScores[roundNum] = Math.max(0, capped);
  if (allSixContributed && !draft.teams[teamId].completionTimestamps[roundNum]) {
    draft.teams[teamId].completionTimestamps[roundNum] = Date.now();
  }
}

export default function App() {
  const [state, setState] = useState<TournamentState>(loadInitialState);
  const [portalMode, setPortalMode] = useState<'student' | 'host'>(detectPortalModeFromUrl);
  const [accessMode, setAccessMode] = useState<'gate' | 'app'>('gate');
  const [staffToken, setStaffToken] = useState<string | null>(null);
  const [perspective, setPerspective] = useState<UserPerspective>('teacher');
  const [activeStudentId, setActiveStudentId] = useState<string>('stu_judge_1');
  const [activeStudentName, setActiveStudentName] = useState<string>('');
  const [waitingForHost, setWaitingForHost] = useState<boolean>(false);
  const [claimedSeatIds, setClaimedSeatIds] = useState<string[]>([]);
  const [gateError, setGateError] = useState<string | null>(null);
  const [teamMessages, setTeamMessages] = useState<Record<TeamId, TeamMessage[]>>(EMPTY_TEAM_MESSAGES);

  useEffect(() => {
    const onPopState = () => {
      setPortalMode(detectPortalModeFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleSwitchPortal = useCallback((mode: 'student' | 'host') => {
    const targetPath = mode === 'host' ? '/host' : '/student';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setGateError(null);
    setPortalMode(mode);
  }, []);

  const [activeTab, setActiveTab] = useState<ActiveTab>('tournament');
  const [setupSubTab, setSetupSubTab] = useState<'controls' | 'assessment' | 'practice' | 'judge'>('controls');
  const [projectorMode, setProjectorMode] = useState(false);
  const [muted, setMuted] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const isRemoteSyncRef = useRef(false);
  const perspectiveRef = useRef<UserPerspective>(perspective);
  perspectiveRef.current = perspective;
  const staffTokenRef = useRef<string | null>(staffToken);
  staffTokenRef.current = staffToken;

  useEffect(() => {
    // Only Teacher/Judge persist the authoritative local tournament snapshot
    if (accessMode !== 'app' || perspective === 'student') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // storage full or restricted
    }
  }, [state, accessMode, perspective]);

  useEffect(() => {
    if (!state.timerRunning || perspective === 'student') return;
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
  }, [state.timerRunning, perspective]);

  const handleUpdateState = useCallback(
    (updater: (prev: TournamentState) => TournamentState) => {
      setState((prev) => {
        const next = updater(prev);
        if (
          staffTokenRef.current &&
          wsRef.current?.readyState === WebSocket.OPEN &&
          !isRemoteSyncRef.current
        ) {
          wsRef.current.send(JSON.stringify({ type: 'state:sync', state: next }));
        }
        return next;
      });
    },
    []
  );

  // Authoritative grading of student submissions on the Teacher/Judge host
  const applyAuthoritativeStudentAction = useCallback(
    (studentId: string, teamId: TeamId, payload: StudentActionPayload) => {
      handleUpdateState((prev) => {
        const next = structuredClone(prev);
        const wave = Math.max(1, Math.min(6, next.activeSubStep || 1));
        if (next.roundPhase !== 'ACTIVE_QUESTION') return prev;

        if (payload.actionType === 'round1_submit' && next.currentRound === 1) {
          const item = next.round1.find((a) => a.studentId === studentId);
          if (!item) return prev;
          const teamItems = next.round1.filter((a) => a.teamId === item.teamId);
          if (teamItems[wave - 1]?.studentId !== studentId) return prev;

          const methodInput = (payload.methodInput || '').trim();
          const rootsInput = (payload.rootsInput || '').trim();
          const methodOk = methodInput.length > 0;
          const rootsOk = checkStudentRoots(rootsInput, item.problem);
          const pts = (methodOk ? 1 : 0) + (rootsOk ? 1 : 0);

          const prevPts = item.pointsAwarded;
          const wasCompleted = item.status === 'completed';

          item.methodInput = methodInput;
          item.rootsInput = rootsInput;
          item.methodCorrect = methodOk;
          item.rootsCorrect = rootsOk;
          item.pointsAwarded = pts;
          item.status = 'completed';

          const stu = next.students.find((s) => s.id === studentId);
          if (stu) {
            stu.individualPoints += pts - prevPts;
            if (!wasCompleted) {
              stu.questionsAttempted += 1;
              next.teams[item.teamId].totalTasksAttempted += 1;
              next.teams[item.teamId].completedTasksCount += 1;
            }
            if (rootsOk && (!wasCompleted || prevPts < 2)) {
              stu.questionsCorrect += 1;
              next.teams[item.teamId].totalTasksCorrect += 1;
              stu.criterionAEvidence.push(`R1 (${item.topic}): Solved ${item.problem.latexEquation}`);
            }
          }
          recomputeTeamScoreOnHost(next, item.teamId, 1);
          return next;
        }

        if (payload.actionType === 'round2_submit' && next.currentRound === 2) {
          const relay = next.round2[teamId];
          const stageObj = relay?.stages[wave - 1];
          if (!stageObj || stageObj.studentId !== studentId) return prev;

          const answerInput = payload.answerInput || '';
          const correctedNote = payload.correctedNote || '';
          const valToCheck = correctedNote.trim() || answerInput.trim();
          const p = relay.problem;
          let autoCorrect = false;

          if (stageObj.stage === 1) {
            autoCorrect = checkEquivalentQuadraticEquation(valToCheck, p.a, p.b, p.c);
          } else if (stageObj.stage === 2) {
            const nums = valToCheck.match(/-?\d+/g)?.map(Number) || [];
            autoCorrect = nums.length >= 3 && nums[0] === p.a && nums[1] === p.b && nums[2] === p.c;
          } else if (stageObj.stage === 3) {
            autoCorrect = valToCheck.length >= 6;
          } else if (stageObj.stage === 4) {
            autoCorrect = valToCheck.length >= 4;
          } else if (stageObj.stage === 5) {
            autoCorrect = checkStudentRoots(valToCheck, p);
          } else if (stageObj.stage === 6) {
            autoCorrect =
              valToCheck.includes('0') ||
              valToCheck.toLowerCase().includes('verified') ||
              valToCheck.length >= 6;
          }

          const pts = autoCorrect ? 2 : 1;
          const prevPts = stageObj.pointsAwarded;
          const wasCompleted = stageObj.status === 'completed';

          stageObj.answerInput = answerInput;
          stageObj.correctedByTeacherOrNext = correctedNote;
          stageObj.isCorrect = autoCorrect;
          stageObj.pointsAwarded = pts;
          stageObj.status = 'completed';

          const nextStage = relay.stages.find((s) => s.stage === stageObj.stage + 1);
          if (nextStage && nextStage.status === 'pending') {
            nextStage.status = 'active';
          }

          const stu = next.students.find((s) => s.id === studentId);
          if (stu) {
            stu.individualPoints += pts - prevPts;
            if (!wasCompleted) {
              stu.questionsAttempted += 1;
              next.teams[teamId].totalTasksAttempted += 1;
              next.teams[teamId].completedTasksCount += 1;
            }
            if (autoCorrect) {
              stu.questionsCorrect += 1;
              next.teams[teamId].totalTasksCorrect += 1;
              stu.criterionAEvidence.push(`R2 Stage ${stageObj.stage}: ${stageObj.title}`);
            }
          }
          recomputeTeamScoreOnHost(next, teamId, 2);
          return next;
        }

        if (payload.actionType === 'round3_submit' && next.currentRound === 3) {
          const teamCases = next.round3.filter((c) => c.teamId === teamId);
          const item = teamCases[wave - 1];
          if (!item || item.studentId !== studentId) return prev;

          const identifiedErrorInput = payload.identifiedErrorInput || '';
          const correctionInput = payload.correctionInput || '';
          const idOk = identifiedErrorInput === item.errorType;
          const fixOk =
            checkStudentRoots(correctionInput, item.problem) || correctionInput.trim().length >= 8;
          const pts = (idOk ? 1 : 0) + (fixOk ? 1 : 0);

          const prevPts = item.pointsAwarded;
          const wasCompleted = item.status === 'completed';

          item.identifiedErrorInput = identifiedErrorInput;
          item.correctionInput = correctionInput;
          item.identifiedCorrectly = idOk;
          item.correctedAndExplained = fixOk;
          item.pointsAwarded = pts;
          item.status = 'completed';

          const stu = next.students.find((s) => s.id === studentId);
          if (stu) {
            stu.individualPoints += pts - prevPts;
            if (!wasCompleted) {
              stu.questionsAttempted += 1;
              next.teams[teamId].totalTasksAttempted += 1;
              next.teams[teamId].completedTasksCount += 1;
            }
            if (pts === 2) {
              stu.questionsCorrect += 1;
              stu.reasoningScore += 2;
              next.teams[teamId].totalTasksCorrect += 1;
              stu.criterionAEvidence.push(`R3 Error Detective: Diagnosed ${item.errorType}`);
            }
          }
          recomputeTeamScoreOnHost(next, teamId, 3);
          return next;
        }

        if (payload.actionType === 'round4_submit' && next.currentRound === 4) {
          const entries = next.round4.teamEntries[teamId];
          const entry = entries?.[wave - 1];
          if (!entry || entry.studentId !== studentId) return prev;

          const answerInput = payload.answerInput || '';
          const workInput = payload.workInput || '';
          const idx = wave - 1;
          let pts = 0;
          let ok = false;

          if (idx < 4) {
            const rootsOk = checkStudentRoots(answerInput, next.round4.problem);
            const hasWork = workInput.trim().length >= 4;
            pts = (rootsOk ? 2 : 0) + (hasWork ? 1 : 0);
            ok = rootsOk;
          } else {
            const hasExplanation = answerInput.trim().length >= 8 || workInput.trim().length >= 8;
            pts = hasExplanation ? 2 : 1;
            ok = hasExplanation;
          }

          const prevPts = entry.pointsAwarded;
          const wasCompleted = entry.status === 'completed';

          entry.answerInput = answerInput;
          entry.workInput = workInput;
          entry.isCorrect = ok;
          entry.pointsAwarded = pts;
          entry.status = 'completed';

          const stu = next.students.find((s) => s.id === studentId);
          if (stu) {
            stu.individualPoints += pts - prevPts;
            if (!wasCompleted) {
              stu.questionsAttempted += 1;
              next.teams[teamId].totalTasksAttempted += 1;
              next.teams[teamId].completedTasksCount += 1;
            }
            if (ok) {
              stu.questionsCorrect += 1;
              stu.reasoningScore += idx >= 4 ? 2 : 1;
              next.teams[teamId].totalTasksCorrect += 1;
              stu.criterionAEvidence.push(`R4 Method Duel (${entry.roleLabel})`);
            }
          }
          recomputeTeamScoreOnHost(next, teamId, 4);
          return next;
        }

        if (payload.actionType === 'round5_submit' && next.currentRound === 5) {
          const stageObj = next.round5.teamStages[teamId]?.[wave - 1];
          if (!stageObj || stageObj.studentId !== studentId) return prev;
          const fields = payload.fields || {};
          const allowedFieldKeys = [
            'tableData',
            'relationshipNotes',
            'predictionInput',
            'generalRuleInput',
            'verificationInput',
            'justificationInput',
          ] as const;
          allowedFieldKeys.forEach((k) => {
            if (typeof fields[k] === 'string') {
              stageObj[k] = fields[k];
            }
          });

          const combined =
            stageObj.tableData +
            stageObj.relationshipNotes +
            stageObj.predictionInput +
            stageObj.generalRuleInput +
            stageObj.verificationInput +
            stageObj.justificationInput;

          let pts = 1;
          if (stageObj.stage === 3 && stageObj.predictionInput) {
            const target = next.round5.prompt.expectedPredictionAnswer;
            const match = target.replace(/\s+/g, '') === stageObj.predictionInput.replace(/\s+/g, '');
            pts = match ? 4 : combined.trim().length > 6 ? 2 : 1;
          } else {
            pts = combined.trim().length >= 24 ? 4 : combined.trim().length >= 10 ? 3 : 1;
          }
          const ok = pts >= 3;
          const prevPts = stageObj.pointsAwarded;
          const wasCompleted = stageObj.status === 'completed';
          stageObj.pointsAwarded = pts;
          stageObj.status = 'completed';

          const stu = next.students.find((s) => s.id === studentId);
          if (stu) {
            stu.individualPoints += pts - prevPts;
            if (!wasCompleted) {
              stu.questionsAttempted += 1;
              next.teams[teamId].totalTasksAttempted += 1;
              next.teams[teamId].completedTasksCount += 1;
            }
            if (ok) {
              stu.questionsCorrect += 1;
              stu.reasoningScore += pts;
              next.teams[teamId].totalTasksCorrect += 1;
              stu.criterionBEvidence.push(
                `R5 Pattern Discovery Stage ${stageObj.stage}: ${stageObj.title}`
              );
            }
          }
          recomputeTeamScoreOnHost(next, teamId, 5);
          return next;
        }

        if (payload.actionType === 'round6_submit' && next.currentRound === 6) {
          const stageObj = next.round6.teamStages[teamId]?.[wave - 1];
          if (!stageObj || stageObj.studentId !== studentId) return prev;
          const responseInput = payload.responseInput || '';
          stageObj.responseInput = responseInput;

          let pts = 1;
          if (stageObj.stage === 3) {
            const expectedNums = next.round6.prompt.unfamiliarExpectedRoots
              .map((r) => evaluateSafeNumericExpression(r) ?? NaN)
              .filter((n) => !Number.isNaN(n))
              .sort((a, b) => a - b);
            const parts = responseInput
              .replace(/[{}[\]]/g, '')
              .replace(/x_?[12]?\s*=/gi, '')
              .split(/[,;]+/)
              .map((p) => evaluateSafeNumericExpression(p.trim()))
              .filter((v): v is number => v !== null)
              .sort((a, b) => a - b);

            const exactMatch =
              parts.length === expectedNums.length &&
              expectedNums.every((e, i) => Math.abs(e - parts[i]) < 1e-4);
            pts = exactMatch ? 4 : responseInput.trim().length > 4 ? 2 : 1;
          } else {
            pts = responseInput.trim().length >= 20 ? 4 : responseInput.trim().length >= 8 ? 3 : 1;
          }
          const ok = pts >= 3;
          const prevPts = stageObj.pointsAwarded;
          const wasCompleted = stageObj.status === 'completed';
          stageObj.pointsAwarded = pts;
          stageObj.status = 'completed';

          const stu = next.students.find((s) => s.id === studentId);
          if (stu) {
            stu.individualPoints += pts - prevPts;
            if (!wasCompleted) {
              stu.questionsAttempted += 1;
              next.teams[teamId].totalTasksAttempted += 1;
              next.teams[teamId].completedTasksCount += 1;
            }
            if (ok) {
              stu.questionsCorrect += 1;
              stu.reasoningScore += pts;
              next.teams[teamId].totalTasksCorrect += 1;
              stu.criterionBEvidence.push(`R6 Final Boss Stage ${stageObj.stage}: ${stageObj.title}`);
            }
          }
          recomputeTeamScoreOnHost(next, teamId, 6);
          return next;
        }

        return prev;
      });
    },
    [handleUpdateState]
  );

  const openWebSocketAndSend = useCallback(
    (joinMessage: Record<string, unknown>) => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify(joinMessage));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'room:error') {
            setGateError(msg.message || 'Connection error');
            if (perspectiveRef.current === 'student') {
              setAccessMode('gate');
            }
            return;
          }

          if (msg.type === 'room:created' || msg.type === 'room:joined') {
            if (Array.isArray(msg.claimedSeatIds)) {
              setClaimedSeatIds(msg.claimedSeatIds);
            }

            if (msg.role === 'student') {
              if (msg.state) {
                setWaitingForHost(false);
                isRemoteSyncRef.current = true;
                setState(msg.state);
                setTimeout(() => {
                  isRemoteSyncRef.current = false;
                }, 50);
              } else {
                setWaitingForHost(true);
              }
              if (Array.isArray(msg.teamMessages) && msg.teamId) {
                setTeamMessages((prev) => ({
                  ...prev,
                  [msg.teamId as TeamId]: msg.teamMessages,
                }));
              }
            } else {
              // Teacher / Judge joined or created room
              if (msg.state) {
                isRemoteSyncRef.current = true;
                setState(msg.state);
                setTimeout(() => {
                  isRemoteSyncRef.current = false;
                }, 50);
              }
              if (msg.allTeamMessages) {
                setTeamMessages(msg.allTeamMessages);
              }
            }
            return;
          }

          if (msg.type === 'room:presence') {
            if (Array.isArray(msg.claimedSeatIds)) {
              setClaimedSeatIds(msg.claimedSeatIds);
            }
            return;
          }

          if (msg.type === 'state:updated' && msg.state) {
            setWaitingForHost(false);
            if (Array.isArray(msg.claimedSeatIds)) {
              setClaimedSeatIds(msg.claimedSeatIds);
            }
            isRemoteSyncRef.current = true;
            setState(msg.state);
            setTimeout(() => {
              isRemoteSyncRef.current = false;
            }, 50);
            return;
          }

          if (msg.type === 'student:name_updated' && msg.studentId && msg.studentName) {
            if (perspectiveRef.current !== 'student') {
              handleUpdateState((prev) => {
                const next = structuredClone(prev);
                const stu = next.students.find((s) => s.id === msg.studentId);
                if (stu) stu.name = msg.studentName;
                return next;
              });
            }
            return;
          }

          if (msg.type === 'student:action_received' && msg.fromStudentId && msg.payload) {
            if (perspectiveRef.current === 'teacher' || perspectiveRef.current === 'judge') {
              applyAuthoritativeStudentAction(
                msg.fromStudentId,
                msg.fromTeamId as TeamId,
                msg.payload as StudentActionPayload
              );
            }
            return;
          }

          if (msg.type === 'team:message_received' && msg.teamId && msg.message) {
            const tid = msg.teamId as TeamId;
            const entry = msg.message as TeamMessage;
            setTeamMessages((prev) => {
              const existing = prev[tid] || [];
              if (existing.some((m) => m.id === entry.id)) return prev;
              const nextList = [...existing, entry].slice(-30);
              return { ...prev, [tid]: nextList };
            });
          }
        } catch {
          // ignore malformed payload
        }
      };
    },
    [applyAuthoritativeStudentAction, handleUpdateState]
  );

  const handleJoinStudentRoom = useCallback(
    (studentId: string, studentName: string) => {
      setGateError(null);
      setPerspective('student');
      setStaffToken(null);
      setActiveStudentId(studentId);
      setActiveStudentName(studentName);
      setProjectorMode(false);
      setActiveTab('tournament');
      setAccessMode('app');
      openWebSocketAndSend({
        type: 'room:join',
        role: 'student',
        studentId,
        studentName,
      });
    },
    [openWebSocketAndSend]
  );

  const handleSendTeamMessage = useCallback(
    (teamId: TeamId, kind: TeamMessageKind, text: string, suggestedMethod?: QuadraticTopic) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'team:message',
            teamId,
            kind,
            text,
            suggestedMethod,
          })
        );
      }
    },
    []
  );

  const handleStudentAction = useCallback((payload: StudentActionPayload) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'student:action',
          payload,
        })
      );
    }
  }, []);

  const handleLogout = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    const targetMode = perspective === 'student' ? 'student' : 'host';
    setStaffToken(null);
    setWaitingForHost(false);
    setProjectorMode(false);
    setActiveTab('tournament');
    handleSwitchPortal(targetMode);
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

  const handleRegenerateQuestions = (
    difficulty: DifficultyLevel,
    topics: QuadraticTopic[],
    keepActive = false
  ) => {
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
      (['alpha', 'beta', 'gamma', 'delta'] as TeamId[]).forEach((tid) => {
        next.teams[tid].roundScores = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
        next.teams[tid].completionTimestamps = {};
      });
      if (keepActive) {
        next.tournamentStarted = true;
        next.rulesAcknowledged = true;
        next.roundPhase = 'ACTIVE_QUESTION';
        next.activeSubStep = 1;
        next.timerSecondsRemaining =
          next.roundDurations[next.currentRound] ||
          ROUNDS_META.find((r) => r.number === next.currentRound)!.durationMinutes * 60;
        next.timerRunning = true;
      } else {
        next.roundPhase = 'RULES_BRIEFING';
        next.activeSubStep = 1;
        next.rulesAcknowledged = false;
      }
      return next;
    });
    if (keepActive) {
      soundFX.playRoundStart();
    }
  };

  const handleResetTournament = () => {
    const fresh = createInitialTournamentState(state.mode);
    setState(fresh);
    if (staffToken && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'state:sync', state: fresh }));
    }
    setActiveTab('tournament');
    soundFX.playRoundStart();
  };

  if (accessMode === 'gate' || (perspective !== 'student' && !staffToken)) {
    return (
      <AccessGate
        portalMode={portalMode}
        onSwitchPortal={handleSwitchPortal}
        externalError={gateError}
        onAuthenticatedStaff={(role, token) => {
          setGateError(null);
          setPerspective(role);
          setStaffToken(token);
          setActiveStudentId(state.chiefJudgeId);
          setWaitingForHost(false);
          setActiveTab('tournament');
          setAccessMode('app');
          openWebSocketAndSend({
            type: role === 'teacher' ? 'room:create' : 'room:join',
            role,
            state,
            token,
          });
        }}
        onJoinStudent={handleJoinStudentRoom}
      />
    );
  }

  const effectiveTab: ActiveTab =
    perspective === 'student' && activeTab !== 'tournament' && activeTab !== 'leaderboard'
      ? 'tournament'
      : activeTab;

  return (
    <div className="min-h-screen bg-[#FDFBF7] text-[#121E36] flex flex-col">
      <Header
        state={state}
        activeTab={effectiveTab}
        onSelectTab={(t) => {
          if (perspective === 'student' && t !== 'tournament' && t !== 'leaderboard') {
            return;
          }
          setActiveTab(t);
          if (t !== 'tournament') setProjectorMode(false);
        }}
        perspective={perspective}
        activeStudentId={activeStudentId}
        activeStudentName={activeStudentName}
        claimedSeatIds={claimedSeatIds}
        projectorMode={projectorMode}
        onToggleProjector={() => {
          if (perspective === 'student') return;
          setActiveTab('tournament');
          setProjectorMode((p) => !p);
        }}
        muted={muted}
        onToggleMute={handleToggleMute}
        onLogout={handleLogout}
      />

      <div className="flex-1">
        {perspective === 'student' && waitingForHost && effectiveTab === 'tournament' ? (
          <main className="max-w-lg mx-auto px-4 py-12">
            <div className="rounded-3xl border-2 border-[#46178F] bg-white p-8 text-center space-y-4 shadow-lg">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#EAE4FA] text-[#46178F] flex items-center justify-center">
                <Clock className="w-6 h-6" />
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#26890C] bg-[#DFF6EB] px-3 py-1 rounded-lg">
                <Users className="w-3.5 h-3.5" /> {activeStudentName || 'Student'}
              </div>
              <h1 className="font-display text-2xl font-bold text-[#121E36]">
                Waiting for Teacher to Start
              </h1>
              <p className="text-sm text-[#4A5873]">
                Questions will appear here automatically when the match starts.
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
                projectorMode={projectorMode}
                claimedSeatIds={claimedSeatIds}
                teamMessages={teamMessages}
                onSendTeamMessage={handleSendTeamMessage}
                onStudentAction={handleStudentAction}
                onUpdateState={handleUpdateState}
                onSound={handleSound}
                onSelectRandomPresenter={handleSelectRandomPresenter}
                onAdvanceRound={handleAdvanceRound}
                onRotateRoles={handleRotateRoles}
                onRefreshQuestions={() =>
                  handleRegenerateQuestions(state.difficulty, state.enabledTopics, true)
                }
                onResetTournament={handleResetTournament}
              />
            )}

            {effectiveTab === 'leaderboard' && <LeaderboardView state={state} />}

            {effectiveTab === 'setup' && perspective !== 'student' && (
              <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {perspective === 'teacher' && (
                      <button
                        type="button"
                        onClick={() => setSetupSubTab('controls')}
                        className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                          setupSubTab === 'controls'
                            ? 'bg-[#46178F] text-white'
                            : 'bg-white border border-[#E4E1D6] text-[#4A5873]'
                        }`}
                      >
                        Teams &amp; Controls
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSetupSubTab('judge')}
                      className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        setupSubTab === 'judge' || (perspective === 'judge' && setupSubTab === 'controls')
                          ? 'bg-[#46178F] text-white'
                          : 'bg-white border border-[#E4E1D6] text-[#4A5873]'
                      }`}
                    >
                      Chief Judge
                    </button>
                    <button
                      type="button"
                      onClick={() => setSetupSubTab('assessment')}
                      className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        setupSubTab === 'assessment'
                          ? 'bg-[#46178F] text-white'
                          : 'bg-white border border-[#E4E1D6] text-[#4A5873]'
                      }`}
                    >
                      MYP Assessment
                    </button>
                    <button
                      type="button"
                      onClick={() => setSetupSubTab('practice')}
                      className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        setupSubTab === 'practice'
                          ? 'bg-[#46178F] text-white'
                          : 'bg-white border border-[#E4E1D6] text-[#4A5873]'
                      }`}
                    >
                      Practice
                    </button>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-[#F3F1EA] rounded-xl text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateState((p) => ({
                          ...p,
                          mode: '80min',
                          currentLesson: p.currentLesson === 3 ? 2 : p.currentLesson,
                        }))
                      }
                      className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                        state.mode === '80min' ? 'bg-white text-[#121E36] shadow-xs' : 'text-[#4A5873]'
                      }`}
                    >
                      80 min
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateState((p) => ({ ...p, mode: '120min' }))}
                      className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                        state.mode === '120min' ? 'bg-white text-[#121E36] shadow-xs' : 'text-[#4A5873]'
                      }`}
                    >
                      120 min
                    </button>
                  </div>
                </div>

                {setupSubTab === 'controls' && perspective === 'teacher' && (
                  <TeacherDashboard
                    state={state}
                    staffToken={staffToken}
                    onUpdateState={handleUpdateState}
                    onRegenerateQuestions={handleRegenerateQuestions}
                    onRotateRoles={handleRotateRoles}
                    onResetTournament={handleResetTournament}
                    onSound={handleSound}
                  />
                )}

                {(setupSubTab === 'judge' || (perspective === 'judge' && setupSubTab === 'controls')) && (
                  <JudgeDashboard
                    state={state}
                    onUpdateState={handleUpdateState}
                    onGoToTournament={() => setActiveTab('tournament')}
                  />
                )}

                {setupSubTab === 'assessment' && (
                  <AssessmentView
                    state={state}
                    perspective={perspective}
                    activeStudentId={activeStudentId}
                    onUpdateState={handleUpdateState}
                    onSound={handleSound}
                  />
                )}

                {setupSubTab === 'practice' && <PracticeArena state={state} onSound={handleSound} />}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
