import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  HelpCircle,
  Lock,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Shuffle,
  Sparkles,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  ALL_TOPICS,
  ErrorType,
  ParticipationStatus,
  QuadraticTopic,
  ROUNDS_META,
  Student,
  StudentActionPayload,
  TeamId,
  TeamMessage,
  TeamMessageKind,
  TournamentState,
  UserPerspective,
} from '../types/tournament';
import {
  checkEquivalentQuadraticEquation,
  checkStudentRoots,
  evaluateSafeNumericExpression,
} from '../math/quadraticEngine';
import { getStudentDisplayName } from '../data/defaultState';
import { MathTex } from './MathTex';

interface TournamentArenaProps {
  state: TournamentState;
  perspective: UserPerspective;
  activeStudentId: string;
  projectorMode: boolean;
  claimedSeatIds?: string[];
  teamMessages?: Record<TeamId, TeamMessage[]>;
  onSendTeamMessage?: (
    teamId: TeamId,
    kind: TeamMessageKind,
    text: string,
    suggestedMethod?: QuadraticTopic
  ) => void;
  onStudentAction?: (payload: StudentActionPayload) => void;
  onUpdateState: (updater: (prev: TournamentState) => TournamentState) => void;
  onSound: (type: 'correct' | 'incorrect' | 'roundStart' | 'victory') => void;
  onSelectRandomPresenter: (teamId?: TeamId) => void;
  onAdvanceRound: () => void;
  onRotateRoles: () => void;
}

const TEAM_ORDER: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];

// Kahoot-inspired geometric emblems + high-contrast colors for each team
const TEAM_BRAND: Record<
  TeamId,
  { shape: string; bgBold: string; bgCard: string; border: string; textDark: string }
> = {
  alpha: {
    shape: '▲',
    bgBold: '#46178F',
    bgCard: '#EAE4FA',
    border: '#7C5CBF',
    textDark: '#2E1163',
  },
  beta: {
    shape: '◆',
    bgBold: '#26890C',
    bgCard: '#DFF6EB',
    border: '#2FA877',
    textDark: '#104D33',
  },
  gamma: {
    shape: '●',
    bgBold: '#C98A00',
    bgCard: '#FEF5D4',
    border: '#D4A017',
    textDark: '#5C4000',
  },
  delta: {
    shape: '■',
    bgBold: '#E21B3C',
    bgCard: '#FDE4E1',
    border: '#E05A47',
    textDark: '#751423',
  },
};

const ERROR_TYPE_OPTIONS: ErrorType[] = [
  'Incorrect Factorization',
  'Incorrect Discriminant',
  'Quadratic Formula Sign Error',
  'Completing the Square Error',
  'Vieta Theorem Misuse',
  'Missing or Extraneous Root',
];

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ParticipationPillIndicator: React.FC<{
  status: ParticipationStatus;
  studentName: string;
  role: string;
  compact?: boolean;
}> = ({ status, studentName, role, compact = false }) => {
  const cfg =
    status === 'completed'
      ? {
          bg: 'bg-[#DFF6EB] border-[#26890C] text-[#104D33]',
          label: 'Done',
          Icon: CheckCircle2,
        }
      : status === 'active'
      ? {
          bg: 'bg-[#FEF5D4] border-[#D89E00] text-[#5C4000]',
          label: 'Live',
          Icon: Sparkles,
        }
      : {
          bg: 'bg-white/90 border-[#E4E1D6] text-[#4A5873]',
          label: 'Wait',
          Icon: Clock,
        };
  const Icon = cfg.Icon;

  return (
    <div
      className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs ${cfg.bg}`}
      title={`${studentName} (${role}) — ${cfg.label}`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span className="font-semibold truncate">{studentName}</span>
      </div>
      {!compact && <span className="shrink-0 opacity-85">{cfg.label}</span>}
    </div>
  );
};

export const TournamentArena: React.FC<TournamentArenaProps> = ({
  state,
  perspective,
  activeStudentId,
  projectorMode,
  claimedSeatIds = [],
  teamMessages = { alpha: [], beta: [], gamma: [], delta: [] },
  onSendTeamMessage,
  onStudentAction,
  onUpdateState,
  onSound,
  onSelectRandomPresenter,
  onAdvanceRound,
  onRotateRoles,
}) => {
  const activeStudent = state.students.find((s) => s.id === activeStudentId);
  const myTeamId: TeamId =
    activeStudent && activeStudent.teamId !== 'judge' ? (activeStudent.teamId as TeamId) : 'alpha';

  const [selectedTeamTab, setSelectedTeamTab] = useState<TeamId>(myTeamId);
  const [rulesChecked, setRulesChecked] = useState(state.rulesAcknowledged);
  const [optimisticLocked, setOptimisticLocked] = useState<Record<string, boolean>>({});

  React.useEffect(() => {
    setRulesChecked(state.rulesAcknowledged);
  }, [state.currentRound, state.rulesAcknowledged]);

  React.useEffect(() => {
    if (perspective === 'student' && activeStudent && activeStudent.teamId !== 'judge') {
      setSelectedTeamTab(activeStudent.teamId as TeamId);
    }
  }, [perspective, activeStudent]);

  React.useEffect(() => {
    setOptimisticLocked({});
  }, [state.currentRound, state.activeSubStep, state.roundPhase]);

  const currentRoundMeta = ROUNDS_META.find((r) => r.number === state.currentRound)!;
  const canTeacherOrJudgeEdit = perspective === 'teacher' || perspective === 'judge';
  const wave = Math.max(1, Math.min(6, state.activeSubStep || 1));
  const isStudent = perspective === 'student';

  const canEditStudentTask = (studentId: string): boolean => {
    if (canTeacherOrJudgeEdit) return true;
    return perspective === 'student' && activeStudentId === studentId;
  };

  // Compute live team participation status for the active round
  const getTeamRoundStatuses = (teamId: TeamId): { student: Student; status: ParticipationStatus }[] => {
    const teamStudents = state.students
      .filter((s) => s.teamId === teamId)
      .sort((a, b) => a.seatIndex - b.seatIndex);

    return teamStudents.map((stu, idx) => {
      let status: ParticipationStatus = 'pending';
      if (state.currentRound === 1) {
        status = state.round1.find((a) => a.studentId === stu.id)?.status || 'pending';
      } else if (state.currentRound === 2) {
        status = state.round2[teamId]?.stages[idx]?.status || 'pending';
      } else if (state.currentRound === 3) {
        status = state.round3.find((c) => c.studentId === stu.id)?.status || 'pending';
      } else if (state.currentRound === 4) {
        status = state.round4.teamEntries[teamId]?.[idx]?.status || 'pending';
      } else if (state.currentRound === 5) {
        status = state.round5.teamStages[teamId]?.[idx]?.status || 'pending';
      } else if (state.currentRound === 6) {
        status = state.round6.teamStages[teamId]?.[idx]?.status || 'pending';
      }
      if (status === 'pending' && state.roundPhase === 'ACTIVE_QUESTION' && idx + 1 === wave) {
        status = 'active';
      }
      return { student: stu, status };
    });
  };

  // Count how many of the 4 teams submitted the current wave/stage
  const currentWaveSubmittedCount = TEAM_ORDER.filter((tid) => {
    const teamStudents = state.students
      .filter((s) => s.teamId === tid)
      .sort((a, b) => a.seatIndex - b.seatIndex);
    const targetStu = teamStudents[wave - 1];
    if (!targetStu) return false;
    if (state.currentRound === 1) {
      return state.round1.find((a) => a.studentId === targetStu.id)?.status === 'completed';
    }
    if (state.currentRound === 2) {
      return state.round2[tid]?.stages[wave - 1]?.status === 'completed';
    }
    if (state.currentRound === 3) {
      return state.round3.find((c) => c.studentId === targetStu.id)?.status === 'completed';
    }
    if (state.currentRound === 4) {
      return state.round4.teamEntries[tid]?.[wave - 1]?.status === 'completed';
    }
    if (state.currentRound === 5) {
      return state.round5.teamStages[tid]?.[wave - 1]?.status === 'completed';
    }
    return state.round6.teamStages[tid]?.[wave - 1]?.status === 'completed';
  }).length;

  const recomputeTeamRoundScore = (
    draft: TournamentState,
    teamId: TeamId,
    roundNum: 1 | 2 | 3 | 4 | 5 | 6
  ) => {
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
  };

  // ============================================================================
  // Phase Control Actions (Rules -> Active Question -> Answer Reveal -> Podium)
  // ============================================================================
  const startRoundFromRules = () => {
    onSound('roundStart');
    onUpdateState((prev) => ({
      ...prev,
      tournamentStarted: true,
      rulesAcknowledged: true,
      roundPhase: 'ACTIVE_QUESTION',
      activeSubStep: 1,
      timerRunning: true,
    }));
  };

  const revealAnswerForCurrentWave = () => {
    onSound('correct');
    onUpdateState((prev) => ({
      ...prev,
      roundPhase: 'REVEAL_ANSWER',
      timerRunning: false,
    }));
  };

  const advanceToNextWaveOrPodium = () => {
    onUpdateState((prev) => {
      const curWave = Math.max(1, Math.min(6, prev.activeSubStep || 1));
      if (curWave < 6) {
        onSound('roundStart');
        return {
          ...prev,
          activeSubStep: curWave + 1,
          roundPhase: 'ACTIVE_QUESTION',
          timerRunning: true,
        };
      }
      onSound('victory');
      return {
        ...prev,
        roundPhase: 'ROUND_PODIUM',
        timerRunning: false,
      };
    });
  };

  // ============================================================================
  // Submission Handlers (Only active wave/stage can be submitted!)
  // ============================================================================
  const submitRound1 = (
    studentId: string,
    rootsInput: string,
    methodInput: string,
    teacherMark?: { methodOk: boolean; rootsOk: boolean }
  ) => {
    if (isStudent && onStudentAction) {
      setOptimisticLocked((prev) => ({ ...prev, [studentId]: true }));
      onStudentAction({
        actionType: 'round1_submit',
        rootsInput,
        methodInput,
      });
      onSound('roundStart');
      return;
    }

    let wasCorrect = false;
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const item = next.round1.find((a) => a.studentId === studentId);
      if (!item) return prev;

      const methodOk = teacherMark ? teacherMark.methodOk : methodInput.trim().length > 0;
      const rootsOk = teacherMark ? teacherMark.rootsOk : checkStudentRoots(rootsInput, item.problem);
      const pts = (methodOk ? 1 : 0) + (rootsOk ? 1 : 0);

      const prevPts = item.pointsAwarded;
      const wasCompleted = item.status === 'completed';

      item.rootsInput = rootsInput;
      item.methodInput = methodInput;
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

      wasCorrect = rootsOk;
      recomputeTeamRoundScore(next, item.teamId, 1);
      return next;
    });
    onSound(wasCorrect ? 'correct' : 'incorrect');
  };

  const submitRound2Stage = (
    teamId: TeamId,
    stageNum: 1 | 2 | 3 | 4 | 5 | 6,
    answerInput: string,
    correctedNote: string,
    overrideCorrect?: boolean
  ) => {
    if (isStudent && onStudentAction) {
      setOptimisticLocked((prev) => ({ ...prev, [`r2_${teamId}_${stageNum}`]: true }));
      onStudentAction({
        actionType: 'round2_submit',
        teamId,
        stage: stageNum,
        answerInput,
        correctedNote,
      });
      onSound('roundStart');
      return;
    }
    let isOk = false;
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const relay = next.round2[teamId];
      const stageObj = relay.stages.find((s) => s.stage === stageNum);
      if (!stageObj) return prev;

      const p = relay.problem;
      const valToCheck = correctedNote.trim() || answerInput.trim();
      let autoCorrect = false;

      if (stageNum === 1) {
        autoCorrect = checkEquivalentQuadraticEquation(valToCheck, p.a, p.b, p.c);
      } else if (stageNum === 2) {
        const nums = valToCheck.match(/-?\d+/g)?.map(Number) || [];
        autoCorrect = nums.length >= 3 && nums[0] === p.a && nums[1] === p.b && nums[2] === p.c;
      } else if (stageNum === 3) {
        autoCorrect = valToCheck.length >= 6;
      } else if (stageNum === 4) {
        autoCorrect = valToCheck.length >= 4;
      } else if (stageNum === 5) {
        autoCorrect = checkStudentRoots(valToCheck, p);
      } else if (stageNum === 6) {
        autoCorrect =
          valToCheck.includes('0') ||
          valToCheck.toLowerCase().includes('verified') ||
          valToCheck.length >= 6;
      }

      isOk = overrideCorrect !== undefined ? overrideCorrect : autoCorrect;
      const pts = isOk ? 2 : 1;
      const prevPts = stageObj.pointsAwarded;
      const wasCompleted = stageObj.status === 'completed';

      stageObj.answerInput = answerInput;
      stageObj.correctedByTeacherOrNext = correctedNote;
      stageObj.isCorrect = isOk;
      stageObj.pointsAwarded = pts;
      stageObj.status = 'completed';

      const nextStage = relay.stages.find((s) => s.stage === stageNum + 1);
      if (nextStage && nextStage.status === 'pending') {
        nextStage.status = 'active';
      }

      const stu = next.students.find((s) => s.id === stageObj.studentId);
      if (stu) {
        stu.individualPoints += pts - prevPts;
        if (!wasCompleted) {
          stu.questionsAttempted += 1;
          next.teams[teamId].totalTasksAttempted += 1;
          next.teams[teamId].completedTasksCount += 1;
        }
        if (isOk) {
          stu.questionsCorrect += 1;
          next.teams[teamId].totalTasksCorrect += 1;
          stu.criterionAEvidence.push(`R2 Stage ${stageNum}: ${stageObj.title}`);
        }
      }

      recomputeTeamRoundScore(next, teamId, 2);
      return next;
    });
    onSound(isOk ? 'correct' : 'incorrect');
  };

  const submitRound3Case = (
    caseId: string,
    identifiedErrorInput: string,
    correctionInput: string,
    manualAwards?: { idOk: boolean; fixOk: boolean }
  ) => {
    if (isStudent && onStudentAction) {
      setOptimisticLocked((prev) => ({ ...prev, [caseId]: true }));
      onStudentAction({
        actionType: 'round3_submit',
        caseId,
        identifiedErrorInput,
        correctionInput,
      });
      onSound('roundStart');
      return;
    }
    let fullOk = false;
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const item = next.round3.find((c) => c.id === caseId);
      if (!item) return prev;

      const idOk = manualAwards ? manualAwards.idOk : identifiedErrorInput === item.errorType;
      const fixOk = manualAwards
        ? manualAwards.fixOk
        : checkStudentRoots(correctionInput, item.problem) || correctionInput.trim().length >= 8;

      const pts = (idOk ? 1 : 0) + (fixOk ? 1 : 0);
      const prevPts = item.pointsAwarded;
      const wasCompleted = item.status === 'completed';

      item.identifiedErrorInput = identifiedErrorInput;
      item.correctionInput = correctionInput;
      item.identifiedCorrectly = idOk;
      item.correctedAndExplained = fixOk;
      item.pointsAwarded = pts;
      item.status = 'completed';

      const stu = next.students.find((s) => s.id === item.studentId);
      if (stu) {
        stu.individualPoints += pts - prevPts;
        if (!wasCompleted) {
          stu.questionsAttempted += 1;
          next.teams[item.teamId].totalTasksAttempted += 1;
          next.teams[item.teamId].completedTasksCount += 1;
        }
        if (pts === 2) {
          stu.questionsCorrect += 1;
          stu.reasoningScore += 2;
          next.teams[item.teamId].totalTasksCorrect += 1;
          stu.criterionAEvidence.push(`R3 Error Detective: Diagnosed ${item.errorType}`);
        }
      }

      fullOk = pts === 2;
      recomputeTeamRoundScore(next, item.teamId, 3);
      return next;
    });
    onSound(fullOk ? 'correct' : 'incorrect');
  };

  const submitRound4Entry = (
    teamId: TeamId,
    studentId: string,
    answerInput: string,
    workInput: string,
    manualPts?: number
  ) => {
    if (isStudent && onStudentAction) {
      setOptimisticLocked((prev) => ({ ...prev, [`r4_${studentId}`]: true }));
      onStudentAction({
        actionType: 'round4_submit',
        teamId,
        answerInput,
        workInput,
      });
      onSound('roundStart');
      return;
    }
    let ok = false;
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const entry = next.round4.teamEntries[teamId].find((e) => e.studentId === studentId);
      if (!entry) return prev;

      const idx = next.round4.teamEntries[teamId].indexOf(entry);
      let pts = 0;
      if (manualPts !== undefined) {
        pts = Math.max(0, Math.min(entry.maxPoints, manualPts));
        ok = pts >= Math.ceil(entry.maxPoints / 2);
      } else if (idx < 4) {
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

      recomputeTeamRoundScore(next, teamId, 4);
      return next;
    });
    onSound(ok ? 'correct' : 'incorrect');
  };

  const submitRound5Stage = (
    teamId: TeamId,
    stageNum: 1 | 2 | 3 | 4 | 5 | 6,
    fields: Record<string, string>,
    manualPts?: number
  ) => {
    if (isStudent && onStudentAction) {
      setOptimisticLocked((prev) => ({ ...prev, [`r5_${teamId}_${stageNum}`]: true }));
      onStudentAction({
        actionType: 'round5_submit',
        teamId,
        stage: stageNum,
        fields,
      });
      onSound('roundStart');
      return;
    }
    let ok = false;
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const stageObj = next.round5.teamStages[teamId].find((s) => s.stage === stageNum);
      if (!stageObj) return prev;

      Object.assign(stageObj, fields);

      let pts = manualPts ?? 0;
      if (manualPts === undefined) {
        const combined =
          (fields.tableData || stageObj.tableData) +
          (fields.relationshipNotes || stageObj.relationshipNotes) +
          (fields.predictionInput || stageObj.predictionInput) +
          (fields.generalRuleInput || stageObj.generalRuleInput) +
          (fields.verificationInput || stageObj.verificationInput) +
          (fields.justificationInput || stageObj.justificationInput);

        if (stageNum === 3 && fields.predictionInput) {
          const target = next.round5.prompt.expectedPredictionAnswer;
          const match = target.replace(/\s+/g, '') === fields.predictionInput.replace(/\s+/g, '');
          pts = match ? 4 : combined.trim().length > 6 ? 2 : 1;
        } else {
          pts = combined.trim().length >= 24 ? 4 : combined.trim().length >= 10 ? 3 : 1;
        }
      }
      pts = Math.max(0, Math.min(4, pts));
      ok = pts >= 3;

      const prevPts = stageObj.pointsAwarded;
      const wasCompleted = stageObj.status === 'completed';
      stageObj.pointsAwarded = pts;
      stageObj.status = 'completed';

      const stu = next.students.find((s) => s.id === stageObj.studentId);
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
          stu.criterionBEvidence.push(`R5 Pattern Discovery Stage ${stageNum}: ${stageObj.title}`);
        }
      }

      recomputeTeamRoundScore(next, teamId, 5);
      return next;
    });
    onSound(ok ? 'correct' : 'incorrect');
  };

  const submitRound6Stage = (
    teamId: TeamId,
    stageNum: 1 | 2 | 3 | 4 | 5 | 6,
    responseInput: string,
    manualPts?: number
  ) => {
    if (isStudent && onStudentAction) {
      setOptimisticLocked((prev) => ({ ...prev, [`r6_${teamId}_${stageNum}`]: true }));
      onStudentAction({
        actionType: 'round6_submit',
        teamId,
        stage: stageNum,
        responseInput,
      });
      onSound('roundStart');
      return;
    }
    let ok = false;
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const stageObj = next.round6.teamStages[teamId].find((s) => s.stage === stageNum);
      if (!stageObj) return prev;

      stageObj.responseInput = responseInput;
      let pts = manualPts ?? 0;

      if (manualPts === undefined) {
        if (stageNum === 3) {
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
      }
      pts = Math.max(0, Math.min(4, pts));
      ok = pts >= 3;

      const prevPts = stageObj.pointsAwarded;
      const wasCompleted = stageObj.status === 'completed';
      stageObj.pointsAwarded = pts;
      stageObj.status = 'completed';

      const stu = next.students.find((s) => s.id === stageObj.studentId);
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
          stu.criterionBEvidence.push(`R6 Final Boss Stage ${stageNum}: ${stageObj.title}`);
        }
      }

      recomputeTeamRoundScore(next, teamId, 6);
      return next;
    });
    onSound(ok ? 'correct' : 'incorrect');
  };

  // Compute sorted podium for ROUND_PODIUM
  const roundStandings = [...TEAM_ORDER]
    .map((tid) => ({
      team: state.teams[tid],
      roundPts: state.teams[tid].roundScores[state.currentRound] || 0,
      totalPts: ROUNDS_META.reduce((sum, r) => sum + (state.teams[tid].roundScores[r.number] || 0), 0),
    }))
    .sort((a, b) => b.roundPts - a.roundPts || b.totalPts - a.totalPts);

  // ============================================================================
  // SHARED KAHOOT-STYLE RULES BRIEFING SCREEN (Both Projector & Interactive)
  // ============================================================================
  if (state.roundPhase === 'RULES_BRIEFING') {
    const ruleColors = [
      'bg-[#EAE4FA] border-[#7C5CBF] text-[#2E1163]',
      'bg-[#DFF6EB] border-[#2FA877] text-[#104D33]',
      'bg-[#FEF5D4] border-[#D4A017] text-[#5C4000]',
      'bg-[#FDE4E1] border-[#E05A47] text-[#751423]',
    ];

    return (
      <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl overflow-hidden border-2 border-[#46178F] bg-white shadow-lg"
        >
          {/* Vibrant Kahoot Royal Purple Banner */}
          <div className="bg-[#46178F] text-white px-6 sm:px-10 py-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#FEF5D4]">
                <BookOpen className="w-4 h-4" />
                MANDATORY RULES BRIEFING · ROUND {currentRoundMeta.number} OF 6 ·{' '}
                {currentRoundMeta.criterionFocus.toUpperCase()}
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-bold text-balance">
                Round {currentRoundMeta.number}: {currentRoundMeta.title}
              </h1>
              <p className="text-sm sm:text-base text-white/85 max-w-2xl">
                {currentRoundMeta.subtitle} · Questions stay hidden until rules are confirmed!
              </p>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <div className="px-5 py-3 rounded-2xl bg-white/15 border border-white/25 text-center">
                <div className="text-xs text-white/80">Duration</div>
                <div className="font-mono-tabular text-2xl font-bold">
                  {currentRoundMeta.durationMinutes} min
                </div>
              </div>
              <div className="px-5 py-3 rounded-2xl bg-[#FEF5D4] text-[#5C4000] text-center">
                <div className="text-xs font-semibold">Max Points</div>
                <div className="font-mono-tabular text-2xl font-bold">
                  {currentRoundMeta.maxPoints} pts
                </div>
              </div>
            </div>
          </div>

          {/* Rules Grid */}
          <div className="p-6 sm:p-10 space-y-8 bg-[#FDFBF7]">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {currentRoundMeta.rules.map((rule, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl border-2 p-5 flex items-start gap-4 ${ruleColors[idx % 4]}`}
                >
                  <span className="w-9 h-9 rounded-xl bg-white/90 font-display font-bold text-lg flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <p className="text-sm sm:text-base font-semibold leading-relaxed">{rule}</p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#E4E1D6] bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-bold text-[#46178F]">Scoring System</div>
                <div className="text-sm font-semibold text-[#121E36]">
                  {currentRoundMeta.scoringRule}
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#4A5873] shrink-0">
                <Lock className="w-4 h-4 text-[#E21B3C]" />
                <span>All 6 waves/stages are currently locked</span>
              </div>
            </div>

            {/* 4-Team Ready Check */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {TEAM_ORDER.map((tid) => {
                const t = state.teams[tid];
                const brand = TEAM_BRAND[tid];
                const members = state.students
                  .filter((s) => s.teamId === tid)
                  .sort((a, b) => a.seatIndex - b.seatIndex);
                return (
                  <div
                    key={tid}
                    className="rounded-2xl border-2 p-4"
                    style={{ backgroundColor: brand.bgCard, borderColor: brand.border }}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-display font-bold text-base" style={{ color: brand.textDark }}>
                        {brand.shape} {t.name}
                      </span>
                      <span className="text-xs font-semibold text-[#121E36]">6/6 Ready</span>
                    </div>
                    <div className="text-xs space-y-0.5 text-[#121E36]/85">
                      {members.map((m, i) => (
                        <div key={m.id} className="truncate">
                          {i + 1}. {getStudentDisplayName(m)} · <span className="opacity-75">{m.role}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Mandatory Rule Acknowledgment & Launch CTA */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-[#E4E1D6]">
              {canTeacherOrJudgeEdit ? (
                <>
                  <label className="flex items-center gap-3 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rulesChecked}
                      onChange={(e) => setRulesChecked(e.target.checked)}
                      className="w-5 h-5 accent-[#46178F] cursor-pointer"
                    />
                    <span className="text-sm font-semibold text-[#121E36]">
                      All teams have read and understood the rules for Round {currentRoundMeta.number}
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setRulesChecked(true);
                      startRoundFromRules();
                    }}
                    className="px-7 py-3.5 rounded-xl font-display text-base font-bold transition-transform cursor-pointer bg-[#26890C] text-white hover:scale-[1.02] shadow-md"
                  >
                    {rulesChecked
                      ? 'Start Round & Reveal Question 1 of 6 →'
                      : 'Confirm Rules Read & Start Question 1 →'}
                  </button>
                </>
              ) : (
                <div className="w-full text-center py-2 text-sm font-semibold text-[#46178F]">
                  Read the rules carefully! Waiting for Teacher or Chief Judge to reveal Question 1...
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </main>
    );
  }

  // ============================================================================
  // ROUND PODIUM SCREEN (Kahoot-style Top 4 Standings after Wave 6)
  // ============================================================================
  if (state.roundPhase === 'ROUND_PODIUM') {
    const maxPossible = Math.max(1, ...roundStandings.map((r) => r.totalPts));

    return (
      <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-3xl overflow-hidden border-2 border-[#46178F] bg-[#25094D] text-white p-6 sm:p-10 space-y-8 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FEF5D4]">
                <Trophy className="w-4 h-4" /> ROUND {state.currentRound} COMPLETE
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-bold mt-1">
                {currentRoundMeta.title} — Podium Standings
              </h1>
            </div>
            {canTeacherOrJudgeEdit && (
              <button
                type="button"
                onClick={onAdvanceRound}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#26890C] text-white font-display font-bold text-base hover:bg-[#2FA877] cursor-pointer shadow-lg"
              >
                {state.currentRound < 6
                  ? `Proceed to Round ${state.currentRound + 1} Rules (Rotate Roles)`
                  : 'Reveal Championship Final Leaderboard'}
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            {roundStandings.map((row, idx) => {
              const brand = TEAM_BRAND[row.team.id];
              const heightPct = Math.round((row.totalPts / maxPossible) * 100);
              return (
                <motion.div
                  key={row.team.id}
                  initial={{ y: 24, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: idx * 0.1 }}
                  className="rounded-2xl p-5 border-2 flex flex-col justify-between"
                  style={{
                    backgroundColor: brand.bgCard,
                    borderColor: brand.border,
                    color: brand.textDark,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-2xl font-bold">#{idx + 1}</span>
                    <span className="text-2xl">{brand.shape}</span>
                  </div>
                  <div className="my-4">
                    <div className="font-display text-xl font-bold">{row.team.name}</div>
                    <div className="text-xs font-semibold mt-1">
                      This Round: +{row.roundPts}/{currentRoundMeta.maxPoints} pts
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-3 rounded-full bg-white/80 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(12, heightPct)}%`,
                          backgroundColor: brand.bgBold,
                        }}
                      />
                    </div>
                    <div className="font-mono-tabular text-lg font-bold">
                      Total: {row.totalPts} / 100
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      </main>
    );
  }

  // ============================================================================
  // ACTIVE QUESTION & ANSWER REVEAL — KAHOOT SEQUENTIAL STAGE (1 WAVE AT A TIME!)
  // ============================================================================
  const isReveal = state.roundPhase === 'REVEAL_ANSWER';

  const currentWaveTitle =
    state.currentRound === 1
      ? `Wave ${wave} of 6 · Seat ${wave} Independent Battle`
      : state.currentRound === 2
      ? `Relay Link ${wave} of 6 · ${state.round2.alpha.stages[wave - 1]?.title}`
      : state.currentRound === 3
      ? `Case ${wave} of 6 · Error Audit`
      : state.currentRound === 4
      ? `Role ${wave} of 6 · ${state.round4.teamEntries.alpha[wave - 1]?.roleLabel}`
      : state.currentRound === 5
      ? `Investigation Stage ${wave} of 6 · ${state.round5.teamStages.alpha[wave - 1]?.title}`
      : `Final Boss Stage ${wave} of 6 · ${state.round6.teamStages.alpha[wave - 1]?.title}`;

  return (
    <main className={`max-w-[1440px] mx-auto px-4 sm:px-8 py-6 space-y-6 ${projectorMode ? 'aspect-video' : ''}`}>
      {/* KAHOOT-STYLE VIBRANT ARENA STAGE HEADER */}
      <section className="rounded-3xl overflow-hidden border-2 border-[#46178F] bg-[#25094D] text-white shadow-lg">
        <div className="px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/15">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#FEF5D4]">
              <span>
                ROUND {currentRoundMeta.number}: {currentRoundMeta.title.toUpperCase()}
              </span>
              <span aria-hidden="true">·</span>
              <span>{currentWaveTitle}</span>
              <span aria-hidden="true">·</span>
              <span>{currentWaveSubmittedCount}/4 TEAMS LOCKED IN</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold">
              {isReveal ? 'Official Answer Reveal & Scoring' : currentWaveTitle}
            </h1>
          </div>

          {/* Countdown + Kahoot Stage Controls */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="px-4 py-2 rounded-2xl bg-white/10 border border-white/20 text-center min-w-[116px]">
              <div className="text-[11px] text-white/75">Timer</div>
              <div
                className={`font-mono-tabular text-3xl font-bold ${
                  state.timerSecondsRemaining <= 60 ? 'text-[#FF8A9B]' : 'text-white'
                }`}
              >
                {formatTimer(state.timerSecondsRemaining)}
              </div>
            </div>

            {canTeacherOrJudgeEdit && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateState((p) => ({
                      ...p,
                      roundPhase: 'RULES_BRIEFING',
                      timerRunning: false,
                    }))
                  }
                  className="px-3 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer"
                >
                  View Rules
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateState((p) => ({ ...p, timerRunning: !p.timerRunning }))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white text-[#121E36] text-xs font-bold cursor-pointer"
                >
                  {state.timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {state.timerRunning ? 'Pause' : 'Resume'}
                </button>
                {!isReveal ? (
                  <button
                    type="button"
                    onClick={revealAnswerForCurrentWave}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#D89E00] text-white text-xs font-bold hover:bg-[#E5A900] cursor-pointer shadow"
                  >
                    <Eye className="w-4 h-4" /> Lock &amp; Reveal Answer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={advanceToNextWaveOrPodium}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#26890C] text-white text-xs font-bold hover:bg-[#2FA877] cursor-pointer shadow"
                  >
                    {wave < 6 ? `Reveal Question ${wave + 1} of 6` : 'View Round Podium'}
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sequential Progress Bar (1..6) */}
        <div className="px-6 py-3 bg-[#1B0638] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {[1, 2, 3, 4, 5, 6].map((step) => {
              const isCurrent = step === wave;
              const isPast = step < wave;
              return (
                <div
                  key={step}
                  className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
                    isCurrent
                      ? 'bg-[#FEF5D4] text-[#5C4000]'
                      : isPast
                      ? 'bg-[#26890C] text-white'
                      : 'bg-white/10 text-white/60'
                  }`}
                >
                  {step > wave && <Lock className="w-3 h-3" />}
                  Q{step}
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-white/80">
            <Lock className="w-3.5 h-3.5 text-[#FEF5D4]" />
            <span>
              {wave < 6
                ? `Questions ${wave + 1}–6 remain hidden until revealed`
                : 'Final question of this round'}
            </span>
          </div>
        </div>
      </section>

      {/* Student Turn Banner (Multiplayer Sync View) */}
      {perspective === 'student' && activeStudent && (
        <div
          className={`rounded-2xl border-2 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
            activeStudent.seatIndex + 1 === wave && !isReveal
              ? 'bg-[#DFF6EB] border-[#26890C] text-[#104D33]'
              : 'bg-[#EAE4FA] border-[#7C5CBF] text-[#2E1163]'
          }`}
        >
          <div className="text-sm font-bold">
            {isReveal
              ? `Answer Reveal for Wave ${wave} — wait for the Teacher to launch the next question.`
              : activeStudent.seatIndex + 1 === wave
              ? `Your Turn! Wave ${wave} is assigned to ${getStudentDisplayName(activeStudent)} (${
                  activeStudent.teamId === 'judge'
                    ? 'Chief Judge'
                    : state.teams[activeStudent.teamId].name
                }). Choose or write your answer below.`
              : `Wave ${wave} is live for Seat ${wave}. Watch the Teacher's screen — your turn is Wave ${
                  activeStudent.seatIndex + 1
                }.`}
          </div>
          <span className="text-xs font-semibold opacity-80">
            Synced to Teacher Screen
          </span>
        </div>
      )}

      {/* Teacher / Judge Quick Round Jump & Random Explainer */}
      {!projectorMode && canTeacherOrJudgeEdit && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-[#E4E1D6] px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {ROUNDS_META.map((r) => (
              <button
                key={r.number}
                type="button"
                onClick={() =>
                  onUpdateState((prev) => ({
                    ...prev,
                    currentRound: r.number,
                    roundPhase: 'RULES_BRIEFING',
                    activeSubStep: 1,
                    rulesAcknowledged: false,
                    timerSecondsRemaining: prev.roundDurations[r.number] || r.durationMinutes * 60,
                    timerRunning: false,
                  }))
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  r.number === state.currentRound
                    ? 'bg-[#46178F] text-white'
                    : 'bg-[#F3F1EA] text-[#4A5873] hover:text-[#121E36]'
                }`}
              >
                R{r.number}: {r.title}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectRandomPresenter(selectedTeamTab)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EAE4FA] border border-[#C7B8EE] text-[#3B2373] text-xs font-semibold cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" /> Pick Explainer
            </button>
            {perspective === 'teacher' && (
              <button
                type="button"
                onClick={onRotateRoles}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E4E1D6] bg-white text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Rotate Roles
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onUpdateState((p) => ({
                  ...p,
                  timerRunning: false,
                  timerSecondsRemaining:
                    p.roundDurations[p.currentRound] || currentRoundMeta.durationMinutes * 60,
                }))
              }
              className="p-1.5 rounded-lg border border-[#E4E1D6] text-[#4A5873] hover:text-[#121E36] cursor-pointer"
              title="Reset Timer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Random Student Explanation Banner */}
      {state.lastSelectedPresenter && (
        <div className="rounded-2xl border-2 border-[#7C5CBF] bg-[#EAE4FA] px-5 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[#2E1163]">
            <UserCheck className="w-4 h-4" />
            <span>
              Selected to explain solution: {state.lastSelectedPresenter.studentName} (
              {state.teams[state.lastSelectedPresenter.teamId].name})
            </span>
          </div>
          {canTeacherOrJudgeEdit && (
            <button
              type="button"
              onClick={() => {
                const pid = state.lastSelectedPresenter?.studentId;
                if (!pid) return;
                onUpdateState((prev) => {
                  const next = structuredClone(prev);
                  const stu = next.students.find((s) => s.id === pid);
                  if (stu) {
                    stu.explanationCount += 1;
                    stu.reasoningScore += 2;
                    stu.criterionAEvidence.push(`Oral explanation delivered in Round ${next.currentRound}`);
                  }
                  next.lastSelectedPresenter = null;
                  return next;
                });
                onSound('correct');
              }}
              className="px-3.5 py-1.5 rounded-lg bg-[#46178F] text-white text-xs font-bold cursor-pointer"
            >
              Confirm Explanation (+2 Reasoning)
            </button>
          )}
        </div>
      )}

      {/* ========================================================================
          4-TEAM KAHOOT GEOMETRIC SCOREBOARD + LIVE PARTICIPATION RACE BAR
      ======================================================================== */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {TEAM_ORDER.map((tid) => {
          const team = state.teams[tid];
          const brand = TEAM_BRAND[tid];
          const statuses = getTeamRoundStatuses(tid);
          const completedCount = statuses.filter((s) => s.status === 'completed').length;
          const onlineCount = statuses.filter(({ student }) => claimedSeatIds.includes(student.id)).length;
          const roundScore = team.roundScores[state.currentRound] || 0;
          const isSelected = selectedTeamTab === tid;
          const isMyTeam = isStudent && myTeamId === tid;
          const racePct = Math.round((completedCount / 6) * 100);

          return (
            <div
              key={tid}
              onClick={() => setSelectedTeamTab(tid)}
              className={`rounded-2xl border-2 p-4 cursor-pointer transition-transform ${
                isSelected ? 'ring-2 ring-[#121E36] scale-[1.01]' : ''
              }`}
              style={{ backgroundColor: brand.bgCard, borderColor: brand.border }}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="font-display text-lg font-bold flex items-center gap-1.5" style={{ color: brand.textDark }}>
                  <span>{brand.shape} {team.name}</span>
                  {isMyTeam && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white text-[#121E36]">
                      YOU
                    </span>
                  )}
                </div>
                <div
                  className="px-2.5 py-1 rounded-lg text-white font-mono-tabular text-sm font-bold"
                  style={{ backgroundColor: brand.bgBold }}
                >
                  {roundScore}/{currentRoundMeta.maxPoints}
                </div>
              </div>

              {/* Teamwork Race Bar */}
              <div className="space-y-1 mb-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#4A5873]">
                  <span>
                    Team Progress: <strong className="text-[#121E36]">{completedCount}/6</strong>
                  </span>
                  <span>{onlineCount}/6 live</span>
                </div>
                <div className="h-2 rounded-full bg-white/80 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(8, racePct)}%`, backgroundColor: brand.bgBold }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {statuses.map(({ student, status }) => (
                  <ParticipationPillIndicator
                    key={student.id}
                    status={status}
                    studentName={getStudentDisplayName(student)}
                    role={student.role}
                    compact
                  />
                ))}
              </div>
            </div>
          );
        })}
      </section>

      {/* ========================================================================
          INTERACTIVE TEAM STRATEGY HUDDLE & TEAMMATE ASSIST (REAL-TIME GROUP SYNC)
      ======================================================================== */}
      {!projectorMode && onSendTeamMessage && (
        <TeamHuddlePanel
          team={state.teams[isStudent ? myTeamId : selectedTeamTab]}
          brand={TEAM_BRAND[isStudent ? myTeamId : selectedTeamTab]}
          messages={teamMessages[isStudent ? myTeamId : selectedTeamTab] || []}
          wave={wave}
          isStudent={isStudent}
          isActiveSeatTurn={
            isStudent && Boolean(activeStudent && activeStudent.seatIndex + 1 === wave)
          }
          claimedSeatIds={claimedSeatIds}
          teamStudents={state.students
            .filter((s) => s.teamId === (isStudent ? myTeamId : selectedTeamTab))
            .sort((a, b) => a.seatIndex - b.seatIndex)}
          onSend={(kind, text, suggestedMethod) =>
            onSendTeamMessage(isStudent ? myTeamId : selectedTeamTab, kind, text, suggestedMethod)
          }
        />
      )}

      {/* ========================================================================
          SEQUENTIAL SINGLE-QUESTION / SINGLE-STAGE CONTENT BY ROUND
      ======================================================================== */}

      {/* ROUND 1 — ONLY WAVE `wave` OF 6 IS SHOWN */}
      {state.currentRound === 1 && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {TEAM_ORDER.map((tid) => {
            const brand = TEAM_BRAND[tid];
            const teamItems = state.round1.filter((a) => a.teamId === tid);
            const item = teamItems[wave - 1];
            if (!item) return null;
            const stu = state.students.find((s) => s.id === item.studentId)!;
            return (
              <Round1WaveCard
                key={`${stu.id}_${wave}`}
                brand={brand}
                teamName={state.teams[tid].name}
                item={item}
                student={stu}
                projectorMode={projectorMode}
                editable={!isReveal && canEditStudentTask(stu.id)}
                canTeacherOrJudgeEdit={canTeacherOrJudgeEdit}
                isStudent={isStudent}
                isOptimisticLocked={Boolean(optimisticLocked[stu.id])}
                isReveal={isReveal}
                onSubmit={(roots, method, mark) => submitRound1(stu.id, roots, method, mark)}
              />
            );
          })}
        </section>
      )}

      {/* ROUND 2 — ONLY STAGES 1..wave ARE VISIBLE; FUTURE STAGES ARE LOCKED */}
      {state.currentRound === 2 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {TEAM_ORDER.map((tid) => (
              <button
                key={tid}
                type="button"
                onClick={() => setSelectedTeamTab(tid)}
                className={`px-4 py-2 rounded-xl text-sm font-bold border-2 cursor-pointer ${
                  selectedTeamTab === tid
                    ? 'text-white'
                    : 'bg-white text-[#121E36] border-[#E4E1D6]'
                }`}
                style={
                  selectedTeamTab === tid
                    ? { backgroundColor: TEAM_BRAND[tid].bgBold, borderColor: TEAM_BRAND[tid].bgBold }
                    : undefined
                }
              >
                {TEAM_BRAND[tid].shape} {state.teams[tid].name}
              </button>
            ))}
          </div>

          <Round2WaveView
            relay={state.round2[selectedTeamTab]}
            wave={wave}
            isReveal={isReveal}
            projectorMode={projectorMode}
            students={state.students}
            isStudent={isStudent}
            isOptimisticLocked={Boolean(optimisticLocked[`r2_${selectedTeamTab}_${wave}`])}
            canEditStudentTask={canEditStudentTask}
            canTeacherOrJudgeEdit={canTeacherOrJudgeEdit}
            onSubmitStage={(stage, ans, corr, override) =>
              submitRound2Stage(selectedTeamTab, stage, ans, corr, override)
            }
          />
        </section>
      )}

      {/* ROUND 3 — ONLY CASE `wave` OF 6 IS SHOWN */}
      {state.currentRound === 3 && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {TEAM_ORDER.map((tid) => {
            const teamCases = state.round3.filter((c) => c.teamId === tid);
            const c = teamCases[wave - 1];
            if (!c) return null;
            const stu = state.students.find((s) => s.id === c.studentId)!;
            return (
              <Round3WaveCard
                key={`${c.id}_${wave}`}
                brand={TEAM_BRAND[tid]}
                teamName={state.teams[tid].name}
                caseNumber={wave}
                caseItem={c}
                student={stu}
                projectorMode={projectorMode}
                editable={!isReveal && canEditStudentTask(stu.id)}
                canTeacherOrJudgeEdit={canTeacherOrJudgeEdit}
                isStudent={isStudent}
                isOptimisticLocked={Boolean(optimisticLocked[c.id])}
                isReveal={isReveal}
                onSubmit={(errType, correction, manual) =>
                  submitRound3Case(c.id, errType, correction, manual)
                }
              />
            );
          })}
        </section>
      )}

      {/* ROUND 4 — METHOD DUEL (SHARED EQUATION, ONLY ACTIVE ROLE `wave` FOCUS) */}
      {state.currentRound === 4 && (
        <section className="space-y-5">
          <div className="rounded-2xl border-2 border-[#46178F] bg-white p-6 text-center space-y-3">
            <div className="text-xs font-bold text-[#46178F]">
              SHARED METHOD DUEL EQUATION · ACTIVE STAGE {wave} OF 6
            </div>
            <div className="text-3xl sm:text-4xl font-bold text-[#121E36]">
              <MathTex tex={state.round4.problem.latexEquation} block />
            </div>
            {isReveal && (
              <div className="mt-3 p-4 rounded-xl bg-[#DFF6EB] border border-[#26890C] text-xs text-[#104D33] space-y-1 text-left max-w-2xl mx-auto">
                <div className="font-bold">
                  Verified Roots: {state.round4.problem.roots.join(', ')} (Δ ={' '}
                  {state.round4.problem.discriminant})
                </div>
                {state.round4.problem.solutions.map((s) => (
                  <div key={s.method}>
                    <strong>{s.method}:</strong> {s.summary}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {TEAM_ORDER.map((tid) => {
              const entry = state.round4.teamEntries[tid][wave - 1];
              if (!entry) return null;
              const stu = state.students.find((s) => s.id === entry.studentId)!;
              return (
                <Round4WaveCard
                  key={`${stu.id}_${wave}`}
                  brand={TEAM_BRAND[tid]}
                  teamName={state.teams[tid].name}
                  entry={entry}
                  student={stu}
                  projectorMode={projectorMode}
                  editable={!isReveal && canEditStudentTask(stu.id)}
                  canTeacherOrJudgeEdit={canTeacherOrJudgeEdit}
                  isStudent={isStudent}
                  isReveal={isReveal}
                  isOptimisticLocked={Boolean(optimisticLocked[`r4_${stu.id}`])}
                  onSubmit={(ans, work, pts) => submitRound4Entry(tid, stu.id, ans, work, pts)}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* ROUND 5 — PATTERN DISCOVERY (ONLY STAGE `wave` OF 6 REVEALED) */}
      {state.currentRound === 5 && (
        <Round5WaveView
          investigation={state.round5}
          teams={state.teams}
          wave={wave}
          isReveal={isReveal}
          projectorMode={projectorMode}
          students={state.students}
          isStudent={isStudent}
          optimisticLocked={optimisticLocked}
          canEditStudentTask={canEditStudentTask}
          canTeacherOrJudgeEdit={canTeacherOrJudgeEdit}
          onSubmitStage={(tid, stage, fields, pts) => submitRound5Stage(tid, stage, fields, pts)}
        />
      )}

      {/* ROUND 6 — FINAL BOSS (ONLY STAGE `wave` OF 6 REVEALED) */}
      {state.currentRound === 6 && (
        <Round6WaveView
          boss={state.round6}
          teams={state.teams}
          wave={wave}
          isReveal={isReveal}
          projectorMode={projectorMode}
          students={state.students}
          isStudent={isStudent}
          optimisticLocked={optimisticLocked}
          canEditStudentTask={canEditStudentTask}
          canTeacherOrJudgeEdit={canTeacherOrJudgeEdit}
          onSubmitStage={(tid, stage, resp, pts) => submitRound6Stage(tid, stage, resp, pts)}
        />
      )}

      {/* Locked Future Waves Footer Reminder */}
      {wave < 6 && (
        <div className="rounded-2xl border border-dashed border-[#C7B8EE] bg-[#EAE4FA]/30 p-4 flex items-center justify-center gap-2 text-xs font-semibold text-[#46178F]">
          <Lock className="w-4 h-4" />
          <span>
            Upcoming Waves {wave + 1}–6 are hidden until the current wave finishes and answers are revealed.
          </span>
        </div>
      )}
    </main>
  );
};

// ============================================================================
// Interactive Math Quick-Insert Keypad & Real-Time Team Strategy Huddle
// ============================================================================

const MATH_CHIPS = ['-', '/', ', ', '√(', '±', 'x = '];

const MathKeypad: React.FC<{
  disabled: boolean;
  onInsert: (token: string) => void;
}> = ({ disabled, onInsert }) => {
  if (disabled) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[10px] font-semibold text-[#4A5873] mr-1">Math keys:</span>
      {MATH_CHIPS.map((tok) => (
        <button
          key={tok}
          type="button"
          onClick={() => onInsert(tok)}
          className="px-2 py-1 rounded-md border border-[#E4E1D6] bg-[#FDFBF7] hover:bg-[#EAE4FA] font-mono-tabular text-xs font-bold text-[#121E36] cursor-pointer"
        >
          {tok.trim()}
        </button>
      ))}
    </div>
  );
};

const QUICK_HUDDLE_CHIPS = [
  'Check Δ = b² − 4ac!',
  'Watch the −b sign!',
  'Vieta: x₁+x₂ = −b/a',
  'Plug roots back to verify!',
  'Great work team! 🔥',
];

const METHOD_TILE_STYLE: Record<QuadraticTopic, { shape: string; color: string; short: string }> = {
  Factoring: { shape: '▲', color: '#46178F', short: 'Factoring' },
  'Discriminant & Formula': { shape: '◆', color: '#26890C', short: 'Formula / Δ' },
  'Completing the Square': { shape: '●', color: '#C98A00', short: 'Complete Sq' },
  'Vieta Theorem': { shape: '■', color: '#E21B3C', short: 'Vieta' },
};

const TeamHuddlePanel: React.FC<{
  team: TournamentState['teams'][TeamId];
  brand: (typeof TEAM_BRAND)[TeamId];
  messages: TeamMessage[];
  wave: number;
  isStudent: boolean;
  isActiveSeatTurn: boolean;
  claimedSeatIds: string[];
  teamStudents: Student[];
  onSend: (kind: TeamMessageKind, text: string, suggestedMethod?: QuadraticTopic) => void;
}> = ({
  team,
  brand,
  messages,
  wave,
  isStudent,
  isActiveSeatTurn,
  claimedSeatIds,
  teamStudents,
  onSend,
}) => {
  const [note, setNote] = useState('');
  const activePlayer = teamStudents[wave - 1];
  const onlineCount = teamStudents.filter((s) => claimedSeatIds.includes(s.id)).length;

  // Tally teammate method votes
  const voteCounts: Record<QuadraticTopic, number> = {
    Factoring: 0,
    'Discriminant & Formula': 0,
    'Completing the Square': 0,
    'Vieta Theorem': 0,
  };
  messages.forEach((m) => {
    if (m.kind === 'method_vote' && m.suggestedMethod && voteCounts[m.suggestedMethod] !== undefined) {
      voteCounts[m.suggestedMethod] += 1;
    }
  });

  const handleSubmitNote = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = note.trim();
    if (!trimmed) return;
    onSend('chat', trimmed);
    setNote('');
  };

  return (
    <section
      className="rounded-2xl border-2 bg-white p-5 space-y-4 shadow-xs"
      style={{ borderColor: brand.border }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4" style={{ color: brand.bgBold }} />
          <h2 className="font-display text-base font-bold text-[#121E36]">
            {brand.shape} {team.name} — Live Team Strategy Huddle
          </h2>
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-[#F3F1EA] text-[#4A5873]">
            <Users className="w-3 h-3" /> {onlineCount}/6 teammates online
          </span>
        </div>

        <div className="text-xs font-semibold text-[#4A5873]">
          {isStudent
            ? isActiveSeatTurn
              ? 'You are in the hot seat! Ask teammates for a strategy tip if needed.'
              : `Teammate Assist Mode: Help ${activePlayer ? getStudentDisplayName(activePlayer) : `Seat #${wave}`} with method votes & hints!`
            : `Monitoring ${team.name} group collaboration`}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Interactive Teammate Assist Controls */}
        <div className="lg:col-span-6 space-y-3">
          {isStudent && isActiveSeatTurn ? (
            <button
              type="button"
              onClick={() =>
                onSend(
                  'hint_request',
                  `Need a team strategy hint for Wave ${wave} — which method should I check?`
                )
              }
              className="w-full py-2.5 px-4 rounded-xl border-2 font-display font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-transform hover:scale-[1.01]"
              style={{
                backgroundColor: brand.bgCard,
                borderColor: brand.border,
                color: brand.textDark,
              }}
            >
              <HelpCircle className="w-4 h-4" /> Ask Teammates for a Strategy Hint
            </button>
          ) : (
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-[#4A5873]">
                Recommend Best Method to {activePlayer ? getStudentDisplayName(activePlayer) : `Seat #${wave}`}:
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ALL_TOPICS.map((topic) => {
                  const cfg = METHOD_TILE_STYLE[topic];
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() =>
                        onSend('method_vote', `Recommends ${topic}`, topic)
                      }
                      className="px-2.5 py-2 rounded-xl text-white text-xs font-bold flex items-center justify-between gap-1 cursor-pointer hover:opacity-95"
                      style={{ backgroundColor: cfg.color }}
                    >
                      <span className="truncate">
                        {cfg.shape} {cfg.short}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-black/20 font-mono-tabular text-[10px]">
                        {voteCounts[topic]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick 1-Tap Math Check Chips */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_HUDDLE_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => onSend(chip.includes('🔥') ? 'cheer' : 'chat', chip)}
                className="px-2.5 py-1 rounded-lg border border-[#E4E1D6] bg-[#FDFBF7] hover:bg-[#EAE4FA] text-[11px] font-semibold text-[#121E36] cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmitNote} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={160}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Write a strategy clue or encouragement for your group..."
              className="flex-1 px-3 py-2 rounded-xl border border-[#E4E1D6] text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer"
              style={{ backgroundColor: brand.bgBold }}
            >
              <Send className="w-3.5 h-3.5" /> Send
            </button>
          </form>
        </div>

        {/* Right: Live Group Messages Feed */}
        <div className="lg:col-span-6 rounded-xl border border-[#E4E1D6] bg-[#FDFBF7] p-3 max-h-44 overflow-y-auto space-y-2">
          {messages.length === 0 ? (
            <div className="text-xs text-[#4A5873] py-6 text-center">
              No team notes yet. Vote on a method or send a clue to help your teammate!
            </div>
          ) : (
            [...messages].reverse().map((m) => (
              <div
                key={m.id}
                className={`px-3 py-2 rounded-lg text-xs flex items-start justify-between gap-2 ${
                  m.kind === 'hint_request'
                    ? 'bg-[#FEF5D4] text-[#5C4000] border border-[#F2DA82]'
                    : m.kind === 'method_vote'
                    ? 'bg-[#EAE4FA] text-[#2E1163]'
                    : m.kind === 'cheer'
                    ? 'bg-[#DFF6EB] text-[#104D33]'
                    : 'bg-white border border-[#E4E1D6] text-[#121E36]'
                }`}
              >
                <div className="min-w-0">
                  <span className="font-bold">{m.senderName}: </span>
                  <span>{m.text}</span>
                </div>
                <span className="text-[10px] opacity-70 shrink-0 font-mono-tabular">
                  {m.timestamp}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
};

// ============================================================================
// Wave-Level Cards (Strict Single-Question Visibility + Interactive Inputs)
// ============================================================================

const Round1WaveCard: React.FC<{
  brand: (typeof TEAM_BRAND)[TeamId];
  teamName: string;
  item: TournamentState['round1'][number];
  student: Student;
  projectorMode: boolean;
  editable: boolean;
  canTeacherOrJudgeEdit: boolean;
  isStudent: boolean;
  isOptimisticLocked: boolean;
  isReveal: boolean;
  onSubmit: (roots: string, method: string, manual?: { methodOk: boolean; rootsOk: boolean }) => void;
}> = ({
  brand,
  teamName,
  item,
  student,
  projectorMode,
  editable,
  canTeacherOrJudgeEdit,
  isStudent,
  isOptimisticLocked,
  isReveal,
  onSubmit,
}) => {
  const [rootsInput, setRootsInput] = useState(item.rootsInput);
  const [methodInput, setMethodInput] = useState(item.methodInput || 'Factoring');
  const isLockedIn = isOptimisticLocked || item.status === 'completed';

  return (
    <div
      className="rounded-2xl border-2 bg-white p-5 space-y-4 shadow-xs"
      style={{ borderColor: brand.border }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-display font-bold text-base" style={{ color: brand.textDark }}>
          {brand.shape} {teamName} · {getStudentDisplayName(student)}
        </span>
        <span className="text-xs font-semibold text-[#4A5873]">
          {isStudent && !isReveal ? `Seat #${student.seatIndex + 1}` : item.topic}
        </span>
      </div>

      <div
        className="p-5 rounded-xl text-center text-2xl sm:text-3xl font-bold"
        style={{ backgroundColor: brand.bgCard, color: brand.textDark }}
      >
        <MathTex tex={item.problem.latexEquation} block />
      </div>

      {isReveal && (
        <div className="p-3.5 rounded-xl bg-[#DFF6EB] border border-[#26890C] text-xs text-[#104D33] space-y-1">
          <div className="font-bold">
            Answer: x = {item.problem.roots.join(', ')} · Team Scored {item.pointsAwarded}/2 pts
          </div>
          {item.problem.solutions
            .find((s) => s.method === item.topic)
            ?.steps.map((st, idx) => (
              <div key={idx}>
                <MathTex tex={st} />
              </div>
            ))}
        </div>
      )}

      {!projectorMode && (
        <div className="space-y-3">
          {/* Interactive Kahoot-Style 4-Method Chooser */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#4A5873]">
              Step 1 — Choose Method:
            </div>
            <div className="grid grid-cols-2 gap-2">
              {ALL_TOPICS.map((topic) => {
                const cfg = METHOD_TILE_STYLE[topic];
                const selected = methodInput === topic;
                return (
                  <button
                    key={topic}
                    type="button"
                    disabled={!editable}
                    onClick={() => setMethodInput(topic)}
                    className={`px-3 py-2 rounded-xl border-2 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:cursor-default ${
                      selected
                        ? 'text-white shadow-xs scale-[1.01]'
                        : 'bg-[#FDFBF7] border-[#E4E1D6] text-[#121E36] opacity-85 hover:opacity-100'
                    }`}
                    style={
                      selected
                        ? { backgroundColor: cfg.color, borderColor: cfg.color }
                        : undefined
                    }
                  >
                    <span>{cfg.shape}</span>
                    <span className="truncate">{cfg.short}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#4A5873]">
              Step 2 — Enter Roots (e.g. 2, 3 or -1/2, 4):
            </div>
            <input
              type="text"
              disabled={!editable}
              value={rootsInput}
              onChange={(e) => setRootsInput(e.target.value)}
              placeholder="Write roots here..."
              className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#E4E1D6] focus:border-[#46178F] focus:outline-none text-sm font-mono-tabular disabled:bg-[#F3F1EA]"
            />
            <MathKeypad
              disabled={!editable}
              onInsert={(tok) => setRootsInput((prev) => `${prev}${tok}`)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs font-semibold text-[#121E36]">
              {isLockedIn
                ? isStudent && !isReveal
                  ? 'Answer Locked In! Waiting for Teacher Reveal...'
                  : `Locked in (${item.pointsAwarded}/2 pts)`
                : editable
                ? 'Choose method & enter roots'
                : 'Awaiting live seat answer'}
            </span>
            {editable && (
              <button
                type="button"
                onClick={() => onSubmit(rootsInput, methodInput)}
                className="px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer shadow-xs"
                style={{ backgroundColor: brand.bgBold }}
              >
                {isLockedIn ? 'Update Answer' : 'Lock In Answer'}
              </button>
            )}
          </div>

          {canTeacherOrJudgeEdit && !isReveal && (
            <div className="flex items-center gap-1.5 pt-2 border-t border-[#E4E1D6] text-[11px]">
              <span className="text-[#4A5873]">Paper score:</span>
              <button
                type="button"
                onClick={() =>
                  onSubmit(item.problem.roots.join(', '), item.topic, { methodOk: true, rootsOk: true })
                }
                className="px-2 py-1 rounded bg-[#DFF6EB] text-[#104D33] font-bold cursor-pointer"
              >
                2/2
              </button>
              <button
                type="button"
                onClick={() =>
                  onSubmit(rootsInput || 'Method ok', item.topic, { methodOk: true, rootsOk: false })
                }
                className="px-2 py-1 rounded bg-[#FEF5D4] text-[#5C4000] font-bold cursor-pointer"
              >
                1/2
              </button>
              <button
                type="button"
                onClick={() =>
                  onSubmit(rootsInput || 'Attempted', item.topic, { methodOk: false, rootsOk: false })
                }
                className="px-2 py-1 rounded bg-[#FDE4E1] text-[#751423] font-bold cursor-pointer"
              >
                0/2
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const Round2WaveView: React.FC<{
  relay: TournamentState['round2'][TeamId];
  wave: number;
  isReveal: boolean;
  projectorMode: boolean;
  students: Student[];
  isStudent: boolean;
  isOptimisticLocked: boolean;
  canEditStudentTask: (id: string) => boolean;
  canTeacherOrJudgeEdit: boolean;
  onSubmitStage: (
    stage: 1 | 2 | 3 | 4 | 5 | 6,
    answer: string,
    correction: string,
    override?: boolean
  ) => void;
}> = ({
  relay,
  wave,
  isReveal,
  projectorMode,
  students,
  isStudent,
  isOptimisticLocked,
  canEditStudentTask,
  canTeacherOrJudgeEdit,
  onSubmitStage,
}) => {
  const activeStage = relay.stages[wave - 1];
  const prevStage = wave > 1 ? relay.stages[wave - 2] : null;
  const stu = students.find((s) => s.id === activeStage.studentId)!;
  const [ans, setAns] = useState(activeStage.answerInput);
  const [corr, setCorr] = useState(activeStage.correctedByTeacherOrNext);

  React.useEffect(() => {
    setAns(activeStage.answerInput);
    setCorr(activeStage.correctedByTeacherOrNext);
  }, [activeStage]);

  const editable = !isReveal && canEditStudentTask(stu.id);
  const isLockedIn = isOptimisticLocked || activeStage.status === 'completed';

  return (
    <div className="rounded-2xl border-2 border-[#46178F] bg-white p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E4E1D6] pb-4">
        <div>
          <div className="text-xs font-bold text-[#46178F]">
            Relay Starting Equation · Link {wave} of 6 ({activeStage.title})
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-[#121E36] mt-1">
            <MathTex tex={relay.scrambledLatex} />
          </div>
        </div>
        <div className="text-xs font-semibold text-[#121E36]">
          Assigned Student: {getStudentDisplayName(stu)}{' '}
          {(!isStudent || isReveal) && `(${activeStage.pointsAwarded}/2 pts)`}
        </div>
      </div>

      {prevStage && (
        <div className="p-4 rounded-xl bg-[#EAE4FA]/60 border border-[#C7B8EE] text-xs space-y-1">
          <div className="font-bold text-[#2E1163]">
            Previous Link Output (Stage {prevStage.stage}: {prevStage.title}):
          </div>
          <div className="font-mono-tabular text-sm text-[#121E36]">
            {prevStage.correctedByTeacherOrNext || prevStage.answerInput || 'No output recorded yet'}
          </div>
        </div>
      )}

      {isReveal && (
        <div className="p-4 rounded-xl bg-[#DFF6EB] border border-[#26890C] text-xs text-[#104D33]">
          <strong>Verified Reference:</strong> Standard Form <MathTex tex={relay.problem.latexEquation} /> ·
          a={relay.problem.a}, b={relay.problem.b}, c={relay.problem.c} · Roots:{' '}
          {relay.problem.roots.join(', ')}
        </div>
      )}

      {!projectorMode && (
        <div className="space-y-3">
          <textarea
            rows={2}
            disabled={!editable}
            value={ans}
            onChange={(e) => setAns(e.target.value)}
            placeholder={`Enter work for Stage ${wave}: ${activeStage.title}...`}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4E1D6] font-mono-tabular text-sm disabled:bg-[#F3F1EA]"
          />
          <MathKeypad disabled={!editable} onInsert={(tok) => setAns((prev) => `${prev}${tok}`)} />
          <input
            type="text"
            disabled={!editable}
            value={corr}
            onChange={(e) => setCorr(e.target.value)}
            placeholder="Optional correction to previous stage (never penalizes later teammates)"
            className="w-full px-3.5 py-2 rounded-xl border border-[#E4E1D6] text-xs disabled:bg-[#F3F1EA]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {editable ? (
              <button
                type="button"
                onClick={() => onSubmitStage(activeStage.stage, ans, corr)}
                className="px-5 py-2.5 rounded-xl bg-[#46178F] text-white text-xs font-bold cursor-pointer"
              >
                {isLockedIn ? `Update Relay Stage ${wave}` : `Lock In Relay Stage ${wave}`}
              </button>
            ) : (
              <span className="text-xs font-semibold text-[#4A5873]">
                {isLockedIn
                  ? 'Stage Locked In! Waiting for Teacher Reveal...'
                  : `Assigned to ${getStudentDisplayName(stu)}`}
              </span>
            )}
            {canTeacherOrJudgeEdit && !isReveal && (
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => onSubmitStage(activeStage.stage, ans || 'Verified', corr, true)}
                  className="px-3 py-1.5 rounded-lg bg-[#DFF6EB] text-[#104D33] font-bold cursor-pointer"
                >
                  Award 2/2
                </button>
                <button
                  type="button"
                  onClick={() => onSubmitStage(activeStage.stage, ans || 'Partial', corr, false)}
                  className="px-3 py-1.5 rounded-lg bg-[#FEF5D4] text-[#5C4000] font-bold cursor-pointer"
                >
                  Award 1/2
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const Round3WaveCard: React.FC<{
  brand: (typeof TEAM_BRAND)[TeamId];
  teamName: string;
  caseNumber: number;
  caseItem: TournamentState['round3'][number];
  student: Student;
  projectorMode: boolean;
  editable: boolean;
  canTeacherOrJudgeEdit: boolean;
  isStudent: boolean;
  isOptimisticLocked: boolean;
  isReveal: boolean;
  onSubmit: (errType: string, correction: string, manual?: { idOk: boolean; fixOk: boolean }) => void;
}> = ({
  brand,
  teamName,
  caseNumber,
  caseItem,
  student,
  projectorMode,
  editable,
  canTeacherOrJudgeEdit,
  isStudent,
  isOptimisticLocked,
  isReveal,
  onSubmit,
}) => {
  const [errType, setErrType] = useState(caseItem.identifiedErrorInput || ERROR_TYPE_OPTIONS[0]);
  const [correction, setCorrection] = useState(caseItem.correctionInput);
  const isLockedIn = isOptimisticLocked || caseItem.status === 'completed';

  return (
    <div
      className="rounded-2xl border-2 bg-white p-5 space-y-4"
      style={{ borderColor: brand.border }}
    >
      <div className="flex items-center justify-between text-xs">
        <span className="font-display font-bold text-base" style={{ color: brand.textDark }}>
          {brand.shape} {teamName} · Case #{caseNumber} ({getStudentDisplayName(student)})
        </span>
        <span className="font-mono-tabular font-bold">
          {isStudent && !isReveal ? (isLockedIn ? 'Locked' : 'Live') : `${caseItem.pointsAwarded}/2 pts`}
        </span>
      </div>

      <div className="p-4 rounded-xl bg-[#FDE4E1]/50 border border-[#F6B8B0] space-y-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#751423]">
          <AlertTriangle className="w-4 h-4" /> Spot &amp; Fix the Error
        </div>
        {caseItem.flawedStepsLatex.map((line, i) => (
          <div key={i} className="text-base text-[#121E36]">
            <MathTex tex={line} />
          </div>
        ))}
      </div>

      {isReveal && (
        <div className="p-3.5 rounded-xl bg-[#DFF6EB] border border-[#26890C] text-xs text-[#104D33] space-y-1">
          <div className="font-bold">Actual Error: {caseItem.errorType}</div>
          <div>{caseItem.actualErrorDescription}</div>
        </div>
      )}

      {!projectorMode && (
        <div className="space-y-3">
          {/* Interactive Error Type Choice Cards */}
          <div className="grid grid-cols-2 gap-1.5">
            {ERROR_TYPE_OPTIONS.map((opt) => {
              const selected = errType === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={!editable}
                  onClick={() => setErrType(opt)}
                  className={`px-2.5 py-2 rounded-lg border text-[11px] font-bold text-left transition-all cursor-pointer disabled:cursor-default ${
                    selected
                      ? 'text-white shadow-xs'
                      : 'bg-[#FDFBF7] border-[#E4E1D6] text-[#121E36] hover:border-[#7C5CBF]'
                  }`}
                  style={
                    selected
                      ? { backgroundColor: brand.bgBold, borderColor: brand.bgBold }
                      : undefined
                  }
                >
                  {opt}
                </button>
              );
            })}
          </div>

          <input
            type="text"
            disabled={!editable}
            value={correction}
            onChange={(e) => setCorrection(e.target.value)}
            placeholder="Correct roots and fix explanation..."
            className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs font-mono-tabular disabled:bg-[#F3F1EA]"
          />
          <MathKeypad
            disabled={!editable}
            onInsert={(tok) => setCorrection((prev) => `${prev}${tok}`)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {editable ? (
              <button
                type="button"
                onClick={() => onSubmit(errType, correction)}
                className="px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer"
                style={{ backgroundColor: brand.bgBold }}
              >
                {isLockedIn ? 'Update Diagnosis' : 'Lock In Diagnosis'}
              </button>
            ) : (
              <span className="text-xs font-semibold text-[#4A5873]">
                {isLockedIn
                  ? isStudent && !isReveal
                    ? 'Diagnosis Locked In! Waiting for Reveal...'
                    : 'Diagnosis locked'
                  : 'Waiting for live seat'}
              </span>
            )}
            {canTeacherOrJudgeEdit && !isReveal && (
              <div className="flex items-center gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    onSubmit(caseItem.errorType, caseItem.problem.roots.join(', '), {
                      idOk: true,
                      fixOk: true,
                    })
                  }
                  className="px-2 py-1 rounded bg-[#DFF6EB] text-[#104D33] font-bold cursor-pointer"
                >
                  2/2
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSubmit(caseItem.errorType, correction || 'Identified', {
                      idOk: true,
                      fixOk: false,
                    })
                  }
                  className="px-2 py-1 rounded bg-[#FEF5D4] text-[#5C4000] font-bold cursor-pointer"
                >
                  1/2
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const Round4WaveCard: React.FC<{
  brand: (typeof TEAM_BRAND)[TeamId];
  teamName: string;
  entry: TournamentState['round4']['teamEntries'][TeamId][number];
  student: Student;
  projectorMode: boolean;
  editable: boolean;
  canTeacherOrJudgeEdit: boolean;
  isStudent: boolean;
  isReveal: boolean;
  isOptimisticLocked: boolean;
  onSubmit: (ans: string, work: string, manualPts?: number) => void;
}> = ({
  brand,
  teamName,
  entry,
  student,
  projectorMode,
  editable,
  canTeacherOrJudgeEdit,
  isStudent,
  isReveal,
  isOptimisticLocked,
  onSubmit,
}) => {
  const [ans, setAns] = useState(entry.answerInput);
  const [work, setWork] = useState(entry.workInput);
  const isLockedIn = isOptimisticLocked || entry.status === 'completed';

  return (
    <div
      className="rounded-2xl border-2 bg-white p-5 space-y-3"
      style={{ borderColor: brand.border }}
    >
      <div className="flex items-center justify-between">
        <span className="font-display font-bold text-base" style={{ color: brand.textDark }}>
          {brand.shape} {teamName} · {getStudentDisplayName(student)}
        </span>
        <span className="font-mono-tabular text-xs font-bold">
          {isStudent && !isReveal
            ? isLockedIn
              ? 'Locked'
              : 'Live'
            : `${entry.pointsAwarded}/${entry.maxPoints} pts`}
        </span>
      </div>
      <div className="text-xs font-bold text-[#46178F]">{entry.roleLabel}</div>

      {!projectorMode && (
        <div className="space-y-2">
          <input
            type="text"
            disabled={!editable}
            value={ans}
            onChange={(e) => setAns(e.target.value)}
            placeholder={entry.maxPoints === 3 ? 'Roots (e.g. 2, 4)' : 'Summary conclusion...'}
            className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs font-mono-tabular disabled:bg-[#F3F1EA]"
          />
          <MathKeypad disabled={!editable} onInsert={(tok) => setAns((prev) => `${prev}${tok}`)} />
          <textarea
            rows={2}
            disabled={!editable}
            value={work}
            onChange={(e) => setWork(e.target.value)}
            placeholder="Method steps / substitution / efficiency reasoning..."
            className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs disabled:bg-[#F3F1EA]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {editable ? (
              <button
                type="button"
                onClick={() => onSubmit(ans, work)}
                className="px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer"
                style={{ backgroundColor: brand.bgBold }}
              >
                {isLockedIn ? 'Update Entry' : 'Lock In Entry'}
              </button>
            ) : (
              <span className="text-xs font-semibold text-[#4A5873]">
                {isLockedIn
                  ? isStudent && !isReveal
                    ? 'Entry Locked In! Waiting for Reveal...'
                    : 'Submitted'
                  : 'Waiting for live seat'}
              </span>
            )}
            {canTeacherOrJudgeEdit && (
              <div className="flex items-center gap-1 text-[11px]">
                {Array.from({ length: entry.maxPoints + 1 }, (_, p) => p).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onSubmit(ans || 'Reviewed', work || 'Reviewed', p)}
                    className="px-2 py-1 rounded bg-[#F3F1EA] font-bold cursor-pointer"
                  >
                    {p} pt
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const Round5WaveView: React.FC<{
  investigation: TournamentState['round5'];
  teams: TournamentState['teams'];
  wave: number;
  isReveal: boolean;
  projectorMode: boolean;
  students: Student[];
  isStudent: boolean;
  optimisticLocked: Record<string, boolean>;
  canEditStudentTask: (id: string) => boolean;
  canTeacherOrJudgeEdit: boolean;
  onSubmitStage: (
    teamId: TeamId,
    stage: 1 | 2 | 3 | 4 | 5 | 6,
    fields: Record<string, string>,
    manualPts?: number
  ) => void;
}> = ({
  investigation,
  teams,
  wave,
  isReveal,
  projectorMode,
  students,
  isStudent,
  optimisticLocked,
  canEditStudentTask,
  canTeacherOrJudgeEdit,
  onSubmitStage,
}) => {
  const { prompt } = investigation;
  const fieldKey =
    wave === 1
      ? 'tableData'
      : wave === 2
      ? 'relationshipNotes'
      : wave === 3
      ? 'predictionInput'
      : wave === 4
      ? 'generalRuleInput'
      : wave === 5
      ? 'verificationInput'
      : 'justificationInput';

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border-2 border-[#46178F] bg-white p-6 space-y-4">
        <div className="text-xs font-bold text-[#46178F]">
          Criterion B Investigation · {prompt.title} · Stage {wave} of 6
        </div>
        <div className="flex flex-wrap gap-3">
          {prompt.examplesLatex.map((ex, i) => (
            <div key={i} className="px-5 py-3 rounded-xl bg-[#EAE4FA] border border-[#7C5CBF] text-lg font-bold">
              <MathTex tex={ex} />
            </div>
          ))}
        </div>
        <p className="text-sm font-semibold text-[#121E36]">
          Current Stage Prompt:{' '}
          {wave === 3
            ? prompt.predictionPrompt
            : wave === 4
            ? prompt.generalRuleHint
            : wave === 5
            ? prompt.verificationPrompt
            : investigation.teamStages.alpha[wave - 1].title}
        </p>
        {isReveal && (
          <div className="p-4 rounded-xl bg-[#DFF6EB] border border-[#26890C] text-xs text-[#104D33] space-y-1">
            <div>
              <strong>Expected Prediction:</strong> {prompt.expectedPredictionAnswer}
            </div>
            <div>
              <strong>General Rule:</strong> {prompt.expectedGeneralRuleSummary}
            </div>
            <div>
              <strong>Justification:</strong> {prompt.algebraicJustificationSummary}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {TEAM_ORDER.map((tid) => {
          const brand = TEAM_BRAND[tid];
          const stageObj = investigation.teamStages[tid][wave - 1];
          const stu = students.find((s) => s.id === stageObj.studentId)!;
          return (
            <WaveTextStageCard
              key={`${tid}_${wave}`}
              brand={brand}
              teamName={teams[tid].name}
              title={`Stage ${wave}: ${stageObj.title}`}
              student={stu}
              points={stageObj.pointsAwarded}
              status={stageObj.status}
              initialVal={(stageObj as unknown as Record<string, string>)[fieldKey] || ''}
              projectorMode={projectorMode}
              editable={!isReveal && canEditStudentTask(stu.id)}
              canTeacherOrJudgeEdit={canTeacherOrJudgeEdit}
              isStudent={isStudent}
              isReveal={isReveal}
              isOptimisticLocked={Boolean(optimisticLocked[`r5_${tid}_${stageObj.stage}`])}
              onSave={(val, pts) => onSubmitStage(tid, stageObj.stage, { [fieldKey]: val }, pts)}
            />
          );
        })}
      </div>
    </section>
  );
};

const Round6WaveView: React.FC<{
  boss: TournamentState['round6'];
  teams: TournamentState['teams'];
  wave: number;
  isReveal: boolean;
  projectorMode: boolean;
  students: Student[];
  isStudent: boolean;
  optimisticLocked: Record<string, boolean>;
  canEditStudentTask: (id: string) => boolean;
  canTeacherOrJudgeEdit: boolean;
  onSubmitStage: (
    teamId: TeamId,
    stage: 1 | 2 | 3 | 4 | 5 | 6,
    resp: string,
    manualPts?: number
  ) => void;
}> = ({
  boss,
  teams,
  wave,
  isReveal,
  projectorMode,
  students,
  isStudent,
  optimisticLocked,
  canEditStudentTask,
  canTeacherOrJudgeEdit,
  onSubmitStage,
}) => {
  const { prompt } = boss;

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border-2 border-[#D89E00] bg-[#FEF5D4]/60 p-6 space-y-4">
        <div className="flex items-center justify-between text-xs font-bold text-[#5C4000]">
          <span>FINAL BOSS · {prompt.title}</span>
          <span>Stage {wave} of 6</span>
        </div>
        <div className="p-4 rounded-xl bg-white border border-[#F2DA82] text-center text-2xl sm:text-3xl font-bold">
          <MathTex tex={prompt.familyLatex} block />
        </div>
        {isReveal && (
          <div className="p-4 rounded-xl bg-[#DFF6EB] border border-[#26890C] text-xs text-[#104D33] space-y-1">
            <div>
              <strong>Cases (k = {prompt.casesK.join(', ')}):</strong>{' '}
              {prompt.casesRoots.map((r, i) => `k=${prompt.casesK[i]} → {${r.join(', ')}}`).join(' · ')}
            </div>
            <div>
              <strong>Unfamiliar k = {prompt.unfamiliarK}:</strong> {prompt.unfamiliarExpectedRoots.join(', ')}
            </div>
            <div>
              <strong>General Proof:</strong> {prompt.justificationKey}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {TEAM_ORDER.map((tid) => {
          const brand = TEAM_BRAND[tid];
          const stageObj = boss.teamStages[tid][wave - 1];
          const stu = students.find((s) => s.id === stageObj.studentId)!;
          return (
            <WaveTextStageCard
              key={`${tid}_${wave}`}
              brand={brand}
              teamName={teams[tid].name}
              title={`Stage ${wave}: ${stageObj.title}`}
              student={stu}
              points={stageObj.pointsAwarded}
              status={stageObj.status}
              initialVal={stageObj.responseInput}
              projectorMode={projectorMode}
              editable={!isReveal && canEditStudentTask(stu.id)}
              canTeacherOrJudgeEdit={canTeacherOrJudgeEdit}
              isStudent={isStudent}
              isReveal={isReveal}
              isOptimisticLocked={Boolean(optimisticLocked[`r6_${tid}_${stageObj.stage}`])}
              onSave={(val, pts) => onSubmitStage(tid, stageObj.stage, val, pts)}
            />
          );
        })}
      </div>
    </section>
  );
};

const WaveTextStageCard: React.FC<{
  brand: (typeof TEAM_BRAND)[TeamId];
  teamName: string;
  title: string;
  student: Student;
  points: number;
  status: ParticipationStatus;
  initialVal: string;
  projectorMode: boolean;
  editable: boolean;
  canTeacherOrJudgeEdit: boolean;
  isStudent: boolean;
  isReveal: boolean;
  isOptimisticLocked: boolean;
  onSave: (val: string, manualPts?: number) => void;
}> = ({
  brand,
  teamName,
  title,
  student,
  points,
  status,
  initialVal,
  projectorMode,
  editable,
  canTeacherOrJudgeEdit,
  isStudent,
  isReveal,
  isOptimisticLocked,
  onSave,
}) => {
  const [val, setVal] = useState(initialVal);
  const isLockedIn = isOptimisticLocked || status === 'completed';

  React.useEffect(() => {
    setVal(initialVal);
  }, [initialVal]);

  return (
    <div
      className="rounded-2xl border-2 bg-white p-5 space-y-3"
      style={{ borderColor: brand.border }}
    >
      <div className="flex items-center justify-between">
        <span className="font-display font-bold text-base" style={{ color: brand.textDark }}>
          {brand.shape} {teamName} · {getStudentDisplayName(student)}
        </span>
        <span className="font-mono-tabular text-xs font-bold">
          {isStudent && !isReveal ? (isLockedIn ? 'Locked' : 'Live') : `${points}/4 pts`}
        </span>
      </div>
      <div className="text-xs font-semibold text-[#46178F]">{title}</div>

      {!projectorMode && (
        <>
          <textarea
            rows={3}
            disabled={!editable}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            placeholder="Write mathematical reasoning, prediction, general rule, or algebraic proof..."
            className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs font-mono-tabular disabled:bg-[#F3F1EA]"
          />
          <MathKeypad disabled={!editable} onInsert={(tok) => setVal((prev) => `${prev}${tok}`)} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {editable ? (
              <button
                type="button"
                onClick={() => onSave(val)}
                className="px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer"
                style={{ backgroundColor: brand.bgBold }}
              >
                {isLockedIn ? 'Update Stage' : 'Lock In Stage'}
              </button>
            ) : (
              <span className="text-xs font-semibold text-[#4A5873]">
                {isLockedIn
                  ? isStudent && !isReveal
                    ? 'Stage Locked In! Waiting for Reveal...'
                    : 'Submitted'
                  : 'Waiting for live seat'}
              </span>
            )}
            {canTeacherOrJudgeEdit && (
              <div className="flex items-center gap-1 text-[11px]">
                {[1, 2, 3, 4].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onSave(val || 'Verified', p)}
                    className="px-2.5 py-1 rounded bg-[#F3F1EA] font-bold cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
