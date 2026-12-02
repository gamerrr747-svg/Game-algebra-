import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  BookOpen,
  ChevronRight,
  Eye,
  FileSpreadsheet,
  HelpCircle,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Send,
  Shuffle,
  SlidersHorizontal,
  Trophy,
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
import { exportTournamentXLSX } from '../utils/export';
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
  onRefreshQuestions?: () => void;
  onResetTournament?: () => void;
}

const TEAM_ORDER: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];

const TEAM_BRAND: Record<
  TeamId,
  { shape: string; bgBold: string; bgCard: string; border: string; textDark: string }
> = {
  alpha: { shape: '▲', bgBold: '#46178F', bgCard: '#EAE4FA', border: '#7C5CBF', textDark: '#2E1163' },
  beta: { shape: '◆', bgBold: '#26890C', bgCard: '#DFF6EB', border: '#2FA877', textDark: '#104D33' },
  gamma: { shape: '●', bgBold: '#C98A00', bgCard: '#FEF5D4', border: '#D4A017', textDark: '#5C4000' },
  delta: { shape: '■', bgBold: '#E21B3C', bgCard: '#FDE4E1', border: '#E05A47', textDark: '#751423' },
};

const ERROR_TYPE_OPTIONS: ErrorType[] = [
  'Incorrect Factorization',
  'Incorrect Discriminant',
  'Quadratic Formula Sign Error',
  'Completing the Square Error',
  'Vieta Theorem Misuse',
  'Missing or Extraneous Root',
];

const METHOD_TILE_STYLE: Record<QuadraticTopic, { shape: string; color: string; short: string }> = {
  Factoring: { shape: '▲', color: '#46178F', short: 'Factoring' },
  'Discriminant & Formula': { shape: '◆', color: '#26890C', short: 'Formula / Δ' },
  'Completing the Square': { shape: '●', color: '#C98A00', short: 'Complete Sq' },
  'Vieta Theorem': { shape: '■', color: '#E21B3C', short: 'Vieta' },
};

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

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
  onAdvanceRound,
  onRefreshQuestions,
  onResetTournament,
}) => {
  const activeStudent = state.students.find((s) => s.id === activeStudentId);
  const myTeamId: TeamId =
    activeStudent && activeStudent.teamId !== 'judge' ? (activeStudent.teamId as TeamId) : 'alpha';

  const [selectedTeamTab, setSelectedTeamTab] = useState<TeamId>(myTeamId);
  const [showHostDrawer, setShowHostDrawer] = useState(false);
  const [confirmNewClass, setConfirmNewClass] = useState(false);
  const [optimisticLocked, setOptimisticLocked] = useState<Record<string, boolean>>({});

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
  const isStudent = perspective === 'student';
  const wave = Math.max(1, Math.min(6, state.activeSubStep || 1));

  const canEditStudentTask = (studentId: string): boolean => {
    if (canTeacherOrJudgeEdit) return true;
    return isStudent && activeStudentId === studentId;
  };

  const getTeamCompletedCount = (teamId: TeamId): number => {
    if (state.currentRound === 1) {
      return state.round1.filter((a) => a.teamId === teamId && a.status === 'completed').length;
    }
    if (state.currentRound === 2) {
      return state.round2[teamId].stages.filter((s) => s.status === 'completed').length;
    }
    if (state.currentRound === 3) {
      return state.round3.filter((c) => c.teamId === teamId && c.status === 'completed').length;
    }
    if (state.currentRound === 4) {
      return state.round4.teamEntries[teamId].filter((e) => e.status === 'completed').length;
    }
    if (state.currentRound === 5) {
      return state.round5.teamStages[teamId].filter((s) => s.status === 'completed').length;
    }
    return state.round6.teamStages[teamId].filter((s) => s.status === 'completed').length;
  };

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
    } else {
      const stages = draft.round6.teamStages[teamId];
      rawScore = stages.reduce((sum, s) => sum + s.pointsAwarded, 0);
      allSixContributed = stages.length === 6 && stages.every((s) => s.status === 'completed');
    }

    const maxPts = ROUNDS_META.find((r) => r.number === roundNum)!.maxPoints;
    const capped = allSixContributed ? Math.min(maxPts, rawScore) : Math.min(maxPts - 1, rawScore);
    draft.teams[teamId].roundScores[roundNum] = Math.max(0, capped);
  };

  // Phase Actions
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

  // Submission Handlers
  const submitRound1 = (
    studentId: string,
    rootsInput: string,
    methodInput: string,
    teacherMark?: { methodOk: boolean; rootsOk: boolean }
  ) => {
    if (isStudent && onStudentAction) {
      setOptimisticLocked((prev) => ({ ...prev, [studentId]: true }));
      onStudentAction({ actionType: 'round1_submit', rootsInput, methodInput });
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
      if (stageNum === 1) autoCorrect = checkEquivalentQuadraticEquation(valToCheck, p.a, p.b, p.c);
      else if (stageNum === 2) {
        const nums = valToCheck.match(/-?\d+/g)?.map(Number) || [];
        autoCorrect = nums.length >= 3 && nums[0] === p.a && nums[1] === p.b && nums[2] === p.c;
      } else if (stageNum === 3) autoCorrect = valToCheck.length >= 6;
      else if (stageNum === 4) autoCorrect = valToCheck.length >= 4;
      else if (stageNum === 5) autoCorrect = checkStudentRoots(valToCheck, p);
      else {
        autoCorrect = valToCheck.includes('0') || valToCheck.toLowerCase().includes('verified') || valToCheck.length >= 6;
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
      onStudentAction({ actionType: 'round3_submit', caseId, identifiedErrorInput, correctionInput });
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
      onStudentAction({ actionType: 'round4_submit', teamId, answerInput, workInput });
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
      onStudentAction({ actionType: 'round5_submit', teamId, stage: stageNum, fields });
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
      onStudentAction({ actionType: 'round6_submit', teamId, stage: stageNum, responseInput });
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

  // ============================================================================
  // 1. SIMPLE RULES BRIEFING SCREEN
  // ============================================================================
  if (state.roundPhase === 'RULES_BRIEFING') {
    const ruleColors = [
      'bg-[#EAE4FA] text-[#2E1163]',
      'bg-[#DFF6EB] text-[#104D33]',
      'bg-[#FEF5D4] text-[#5C4000]',
      'bg-[#FDE4E1] text-[#751423]',
    ];

    return (
      <main className="max-w-4xl mx-auto px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl overflow-hidden border-2 border-[#46178F] bg-white shadow-lg"
        >
          <div className="bg-[#46178F] text-white p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FEF5D4]">
                <BookOpen className="w-4 h-4" />
                ROUND {currentRoundMeta.number} OF 6 · RULES
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold mt-1">
                {currentRoundMeta.title}
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <div className="px-4 py-2 rounded-xl bg-white/15 text-center">
                <div className="text-[11px] text-white/75">Time</div>
                <div className="font-mono-tabular text-xl font-bold">{currentRoundMeta.durationMinutes}m</div>
              </div>
              <div className="px-4 py-2 rounded-xl bg-[#FEF5D4] text-[#5C4000] text-center">
                <div className="text-[11px] font-semibold">Max</div>
                <div className="font-mono-tabular text-xl font-bold">{currentRoundMeta.maxPoints} pts</div>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-5 bg-[#FDFBF7]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {currentRoundMeta.rules.map((rule, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl p-4 flex items-start gap-3 ${ruleColors[idx % 4]}`}
                >
                  <span className="w-7 h-7 rounded-lg bg-white/90 font-display font-bold text-sm flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <p className="text-sm font-semibold leading-snug">{rule}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#E4E1D6]">
              <p className="text-xs font-medium text-[#4A5873]">{currentRoundMeta.scoringRule}</p>
              {canTeacherOrJudgeEdit ? (
                <button
                  type="button"
                  onClick={startRoundFromRules}
                  className="px-6 py-3 rounded-xl bg-[#26890C] text-white font-display font-bold text-base hover:bg-[#2FA877] cursor-pointer shadow-md"
                >
                  Start Question 1 →
                </button>
              ) : (
                <span className="text-sm font-bold text-[#46178F]">
                  Waiting for Teacher to start Question 1...
                </span>
              )}
            </div>
          </div>
        </motion.div>
      </main>
    );
  }

  // ============================================================================
  // 2. SIMPLE ROUND PODIUM SCREEN
  // ============================================================================
  if (state.roundPhase === 'ROUND_PODIUM') {
    const standings = [...TEAM_ORDER]
      .map((tid) => ({
        team: state.teams[tid],
        roundPts: state.teams[tid].roundScores[state.currentRound] || 0,
        totalPts: ROUNDS_META.reduce((s, r) => s + (state.teams[tid].roundScores[r.number] || 0), 0),
      }))
      .sort((a, b) => b.roundPts - a.roundPts || b.totalPts - a.totalPts);

    return (
      <main className="max-w-4xl mx-auto px-4 py-8">
        <div className="rounded-3xl bg-[#25094D] text-white p-6 sm:p-8 space-y-6 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FEF5D4]">
                <Trophy className="w-4 h-4" /> ROUND {state.currentRound} COMPLETE
              </div>
              <h1 className="font-display text-3xl font-bold mt-1">{currentRoundMeta.title} Standings</h1>
            </div>
            {canTeacherOrJudgeEdit && (
              <button
                type="button"
                onClick={onAdvanceRound}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#26890C] text-white font-display font-bold text-sm cursor-pointer"
              >
                {state.currentRound < 6 ? `Round ${state.currentRound + 1} Rules` : 'Final Leaderboard'}
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {standings.map((row, idx) => {
              const brand = TEAM_BRAND[row.team.id];
              return (
                <div
                  key={row.team.id}
                  className="rounded-2xl p-4 space-y-2"
                  style={{ backgroundColor: brand.bgCard, color: brand.textDark }}
                >
                  <div className="flex items-center justify-between font-display font-bold text-xl">
                    <span>#{idx + 1}</span>
                    <span>{brand.shape}</span>
                  </div>
                  <div className="font-display font-bold text-lg">{row.team.name}</div>
                  <div className="font-mono-tabular text-sm font-bold">
                    +{row.roundPts} pts · Total {row.totalPts}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </main>
    );
  }

  // ============================================================================
  // 3. CLEAN ACTIVE QUESTION & REVEAL SCREEN
  // ============================================================================
  const isReveal = state.roundPhase === 'REVEAL_ANSWER';
  const isStudentTurn = Boolean(isStudent && activeStudent && activeStudent.seatIndex + 1 === wave);

  // Students only see their own group's active question card to keep the UI clean and focused!
  const visibleTeams: TeamId[] = isStudent ? [myTeamId] : TEAM_ORDER;

  return (
    <main className={`max-w-[1320px] mx-auto px-4 sm:px-6 py-5 space-y-5 ${projectorMode ? 'aspect-video' : ''}`}>
      {/* Clean Kahoot Header Strip */}
      <section className="rounded-2xl bg-[#25094D] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FEF5D4]">
            <span>ROUND {currentRoundMeta.number}: {currentRoundMeta.title.toUpperCase()}</span>
            <span>·</span>
            <span>QUESTION {wave}/6</span>
          </div>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((step) =>
              canTeacherOrJudgeEdit ? (
                <button
                  key={step}
                  type="button"
                  onClick={() =>
                    onUpdateState((p) => ({
                      ...p,
                      tournamentStarted: true,
                      rulesAcknowledged: true,
                      roundPhase: 'ACTIVE_QUESTION',
                      activeSubStep: step,
                    }))
                  }
                  className={`px-2.5 py-0.5 rounded text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    step === wave
                      ? 'bg-[#FEF5D4] text-[#5C4000]'
                      : step < wave
                      ? 'bg-[#26890C] text-white'
                      : 'bg-white/20 text-white hover:bg-white/30'
                  }`}
                >
                  Q{step}
                </button>
              ) : (
                <span
                  key={step}
                  className={`px-2.5 py-0.5 rounded text-xs font-bold inline-flex items-center gap-1 ${
                    step === wave
                      ? 'bg-[#FEF5D4] text-[#5C4000]'
                      : step < wave
                      ? 'bg-[#26890C] text-white'
                      : 'bg-white/15 text-white/75'
                  }`}
                >
                  Q{step}
                </span>
              )
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`px-3.5 py-1.5 rounded-xl bg-white/10 font-mono-tabular text-2xl font-bold ${
              state.timerSecondsRemaining <= 60 ? 'text-[#FF8A9B]' : 'text-white'
            }`}
          >
            {formatTimer(state.timerSecondsRemaining)}
          </div>

          {canTeacherOrJudgeEdit && (
            <>
              <button
                type="button"
                onClick={() => onUpdateState((p) => ({ ...p, timerRunning: !p.timerRunning }))}
                aria-label={state.timerRunning ? 'Pause timer' : 'Resume timer'}
                className="p-2.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                {state.timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>

              {!isReveal ? (
                <button
                  type="button"
                  onClick={revealAnswerForCurrentWave}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#D89E00] text-white text-xs font-bold hover:bg-[#E5A900] cursor-pointer"
                >
                  <Eye className="w-4 h-4" /> Reveal Answer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={advanceToNextWaveOrPodium}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#26890C] text-white text-xs font-bold hover:bg-[#2FA877] cursor-pointer"
                >
                  {wave < 6 ? `Next Question (${wave + 1}/6)` : 'Round Podium'}
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}

              {!projectorMode && onRefreshQuestions && (
                <button
                  type="button"
                  onClick={onRefreshQuestions}
                  title="Randomize & refresh new tasks"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" /> New Tasks
                </button>
              )}

              {!projectorMode && (
                <button
                  type="button"
                  onClick={() => void exportTournamentXLSX(state)}
                  title="Download Excel .xlsx results"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#26890C] hover:bg-[#2FA877] text-white text-xs font-bold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Save .xlsx
                </button>
              )}

              {!projectorMode && onResetTournament && (
                <button
                  type="button"
                  onClick={() => setConfirmNewClass(true)}
                  title="Reset scores and generate new tasks for second class"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#E21B3C] hover:bg-[#C81634] text-white text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh Class
                </button>
              )}

              {!projectorMode && (
                <button
                  type="button"
                  onClick={() => setShowHostDrawer((v) => !v)}
                  aria-label="More host controls"
                  className="p-2.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
                  title="Round Jump & Team Huddle"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {confirmNewClass && onResetTournament && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white text-[#121E36] rounded-2xl border border-[#E4E1D6] max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="font-display text-xl font-bold">Start Fresh for Second Class?</h3>
            <p className="text-sm text-[#4A5873]">
              This resets all scores and student names and creates brand-new randomized tasks. Save <strong>.xlsx</strong> first if you need this class&apos;s report.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void exportTournamentXLSX(state)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#DFF6EB] text-[#104D33] text-xs font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Save .xlsx First
              </button>
              <button
                type="button"
                onClick={() => setConfirmNewClass(false)}
                className="px-4 py-2 rounded-lg border border-[#E4E1D6] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetTournament();
                  setConfirmNewClass(false);
                }}
                className="px-4 py-2 rounded-lg bg-[#E21B3C] text-white text-xs font-bold cursor-pointer"
              >
                Yes, Refresh Class
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optional Host Quick Drawer (Hidden by default to keep UI minimal) */}
      {canTeacherOrJudgeEdit && showHostDrawer && !projectorMode && (
        <div className="rounded-2xl border border-[#E4E1D6] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {ROUNDS_META.map((r) => (
              <button
                key={r.number}
                type="button"
                onClick={() => {
                  onUpdateState((prev) => ({
                    ...prev,
                    currentRound: r.number,
                    roundPhase: 'RULES_BRIEFING',
                    activeSubStep: 1,
                    rulesAcknowledged: false,
                    timerSecondsRemaining: prev.roundDurations[r.number] || r.durationMinutes * 60,
                    timerRunning: false,
                  }));
                  setShowHostDrawer(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  r.number === state.currentRound ? 'bg-[#46178F] text-white' : 'bg-[#F3F1EA] text-[#4A5873]'
                }`}
              >
                R{r.number}: {r.title}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateState((p) => ({ ...p, roundPhase: 'RULES_BRIEFING', timerRunning: false }))
            }
            className="px-3 py-1.5 rounded-lg border border-[#E4E1D6] text-xs font-semibold cursor-pointer"
          >
            Show Rules
          </button>
        </div>
      )}

      {/* Compact 4-Team Live Score Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {TEAM_ORDER.map((tid) => {
          const team = state.teams[tid];
          const brand = TEAM_BRAND[tid];
          const done = getTeamCompletedCount(tid);
          const roundScore = team.roundScores[state.currentRound] || 0;
          const isMyTeam = isStudent && myTeamId === tid;

          return (
            <button
              key={tid}
              type="button"
              onClick={() => !isStudent && setSelectedTeamTab(tid)}
              className={`rounded-2xl border-2 px-4 py-3 text-left transition-all ${
                !isStudent && selectedTeamTab === tid ? 'ring-2 ring-[#121E36]' : ''
              } ${isStudent ? 'cursor-default' : 'cursor-pointer'}`}
              style={{ backgroundColor: brand.bgCard, borderColor: brand.border, color: brand.textDark }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-sm sm:text-base truncate">
                  {brand.shape} {team.name} {isMyTeam ? '(You)' : ''}
                </span>
                <span
                  className="px-2 py-0.5 rounded-md text-white font-mono-tabular text-xs font-bold shrink-0"
                  style={{ backgroundColor: brand.bgBold }}
                >
                  {roundScore}/{currentRoundMeta.maxPoints}
                </span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-white/75 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${Math.max(8, (done / 6) * 100)}%`, backgroundColor: brand.bgBold }}
                />
              </div>
            </button>
          );
        })}
      </section>

      {/* Student Turn Pill */}
      {isStudent && activeStudent && (
        <div
          className={`rounded-xl px-4 py-2.5 text-sm font-bold text-center ${
            isStudentTurn && !isReveal
              ? 'bg-[#DFF6EB] text-[#104D33] border border-[#26890C]'
              : 'bg-[#EAE4FA] text-[#2E1163]'
          }`}
        >
          {isReveal
            ? `Answer Reveal for Question ${wave} — waiting for Teacher to switch question.`
            : isStudentTurn
            ? `Your Turn (Question #${wave})! Enter your answer below and wait for Teacher.`
            : `Question #${wave} is active — waiting for Teacher (your turn is Question #${
                activeStudent.seatIndex + 1
              }).`}
        </div>
      )}

      {/* ========================================================================
          ACTIVE WAVE QUESTION CONTENT
      ======================================================================== */}
      {state.currentRound === 1 && (
        <section className={`grid gap-5 ${isStudent ? 'grid-cols-1 max-w-xl mx-auto w-full' : 'grid-cols-1 md:grid-cols-2'}`}>
          {visibleTeams.map((tid) => {
            const item = state.round1.filter((a) => a.teamId === tid)[wave - 1];
            if (!item) return null;
            const stu = state.students.find((s) => s.id === item.studentId)!;
            return (
              <Round1WaveCard
                key={`${stu.id}_${wave}`}
                brand={TEAM_BRAND[tid]}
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

      {state.currentRound === 2 && (
        <section className="space-y-4 max-w-3xl mx-auto w-full">
          {!isStudent && (
            <div className="flex flex-wrap gap-2">
              {TEAM_ORDER.map((tid) => (
                <button
                  key={tid}
                  type="button"
                  onClick={() => setSelectedTeamTab(tid)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    selectedTeamTab === tid ? 'text-white' : 'bg-white text-[#121E36] border-[#E4E1D6]'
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
          )}

          <Round2WaveView
            relay={state.round2[isStudent ? myTeamId : selectedTeamTab]}
            wave={wave}
            isReveal={isReveal}
            projectorMode={projectorMode}
            students={state.students}
            isStudent={isStudent}
            isOptimisticLocked={Boolean(optimisticLocked[`r2_${isStudent ? myTeamId : selectedTeamTab}_${wave}`])}
            canEditStudentTask={canEditStudentTask}
            canTeacherOrJudgeEdit={canTeacherOrJudgeEdit}
            onSubmitStage={(stage, ans, corr, override) =>
              submitRound2Stage(isStudent ? myTeamId : selectedTeamTab, stage, ans, corr, override)
            }
          />
        </section>
      )}

      {state.currentRound === 3 && (
        <section className={`grid gap-5 ${isStudent ? 'grid-cols-1 max-w-xl mx-auto w-full' : 'grid-cols-1 md:grid-cols-2'}`}>
          {visibleTeams.map((tid) => {
            const c = state.round3.filter((item) => item.teamId === tid)[wave - 1];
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

      {state.currentRound === 4 && (
        <section className="space-y-4">
          <div className="rounded-2xl border-2 border-[#46178F] bg-white p-5 text-center space-y-2 max-w-3xl mx-auto">
            <div className="text-xs font-bold text-[#46178F]">METHOD DUEL · STAGE {wave} OF 6</div>
            <div className="text-2xl sm:text-3xl font-bold text-[#121E36]">
              <MathTex tex={state.round4.problem.latexEquation} block />
            </div>
            {isReveal && (
              <div className="p-3 rounded-xl bg-[#DFF6EB] text-xs text-[#104D33] font-semibold">
                Roots: {state.round4.problem.roots.join(', ')} (Δ = {state.round4.problem.discriminant})
              </div>
            )}
          </div>

          <div className={`grid gap-5 ${isStudent ? 'grid-cols-1 max-w-xl mx-auto w-full' : 'grid-cols-1 md:grid-cols-2'}`}>
            {visibleTeams.map((tid) => {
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

      {state.currentRound === 5 && (
        <Round5WaveView
          investigation={state.round5}
          teams={state.teams}
          visibleTeams={visibleTeams}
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

      {state.currentRound === 6 && (
        <Round6WaveView
          boss={state.round6}
          teams={state.teams}
          visibleTeams={visibleTeams}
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

      {/* Compact Real-Time Team Huddle (Shown for Students, or when Teacher opens Host Drawer) */}
      {!projectorMode && onSendTeamMessage && (isStudent || showHostDrawer) && (
        <div className={isStudent ? 'max-w-xl mx-auto w-full' : ''}>
          <CompactTeamHuddle
            team={state.teams[isStudent ? myTeamId : selectedTeamTab]}
            brand={TEAM_BRAND[isStudent ? myTeamId : selectedTeamTab]}
            messages={teamMessages[isStudent ? myTeamId : selectedTeamTab] || []}
            wave={wave}
            isStudent={isStudent}
            isActiveSeatTurn={isStudentTurn}
            onlineCount={
              state.students.filter(
                (s) => s.teamId === (isStudent ? myTeamId : selectedTeamTab) && claimedSeatIds.includes(s.id)
              ).length
            }
            onSend={(kind, text, suggestedMethod) =>
              onSendTeamMessage(isStudent ? myTeamId : selectedTeamTab, kind, text, suggestedMethod)
            }
          />
        </div>
      )}
    </main>
  );
};

// ============================================================================
// Compact Math Keypad & Compact Team Huddle
// ============================================================================

const MATH_CHIPS = ['-', '/', ', ', '√(', '±'];

const MathKeypad: React.FC<{
  disabled: boolean;
  onInsert: (token: string) => void;
}> = ({ disabled, onInsert }) => {
  if (disabled) return null;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {MATH_CHIPS.map((tok) => (
        <button
          key={tok}
          type="button"
          onClick={() => onInsert(tok)}
          className="px-2 py-0.5 rounded border border-[#E4E1D6] bg-[#FDFBF7] hover:bg-[#EAE4FA] font-mono-tabular text-xs font-bold text-[#121E36] cursor-pointer"
        >
          {tok.trim()}
        </button>
      ))}
    </div>
  );
};

const CompactTeamHuddle: React.FC<{
  team: TournamentState['teams'][TeamId];
  brand: (typeof TEAM_BRAND)[TeamId];
  messages: TeamMessage[];
  wave: number;
  isStudent: boolean;
  isActiveSeatTurn: boolean;
  onlineCount: number;
  onSend: (kind: TeamMessageKind, text: string, suggestedMethod?: QuadraticTopic) => void;
}> = ({ team, brand, messages, wave, isStudent, isActiveSeatTurn, onlineCount, onSend }) => {
  const [note, setNote] = useState('');
  const voteCounts: Record<QuadraticTopic, number> = {
    Factoring: 0,
    'Discriminant & Formula': 0,
    'Completing the Square': 0,
    'Vieta Theorem': 0,
  };
  messages.forEach((m) => {
    if (m.kind === 'method_vote' && m.suggestedMethod) {
      voteCounts[m.suggestedMethod] += 1;
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = note.trim();
    if (!trimmed) return;
    onSend('chat', trimmed);
    setNote('');
  };

  return (
    <section
      className="rounded-2xl border-2 bg-white p-4 space-y-3"
      style={{ borderColor: brand.border }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-display font-bold text-[#121E36]">
          <MessageSquare className="w-4 h-4" style={{ color: brand.bgBold }} />
          <span>{team.name} Team Huddle</span>
        </div>
        <span className="text-xs font-semibold text-[#4A5873]">{onlineCount}/6 live</span>
      </div>

      {isStudent && isActiveSeatTurn ? (
        <button
          type="button"
          onClick={() => onSend('hint_request', `Need a hint for Q${wave}!`)}
          className="w-full py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          style={{ backgroundColor: brand.bgCard, color: brand.textDark }}
        >
          <HelpCircle className="w-4 h-4" /> Ask Teammates for a Hint
        </button>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {ALL_TOPICS.map((topic) => {
            const cfg = METHOD_TILE_STYLE[topic];
            return (
              <button
                key={topic}
                type="button"
                onClick={() => onSend('method_vote', `Votes ${cfg.short}`, topic)}
                className="px-2 py-1.5 rounded-lg text-white text-[11px] font-bold flex items-center justify-between cursor-pointer"
                style={{ backgroundColor: cfg.color }}
              >
                <span className="truncate">{cfg.shape} {cfg.short}</span>
                <span className="bg-black/20 px-1.5 rounded font-mono-tabular">{voteCounts[topic]}</span>
              </button>
            );
          })}
        </div>
      )}

      {messages.length > 0 && (
        <div className="max-h-28 overflow-y-auto space-y-1 bg-[#FDFBF7] rounded-xl p-2 border border-[#E4E1D6]">
          {[...messages].reverse().slice(0, 8).map((m) => (
            <div key={m.id} className="text-xs text-[#121E36]">
              <strong className="text-[#46178F]">{m.senderName}:</strong> {m.text}
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          maxLength={140}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Send a quick team clue..."
          className="flex-1 px-3 py-1.5 rounded-xl border border-[#E4E1D6] text-xs"
        />
        <button
          type="submit"
          className="p-2 rounded-xl text-white cursor-pointer"
          style={{ backgroundColor: brand.bgBold }}
          aria-label="Send message"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </section>
  );
};

// ============================================================================
// Focused Wave Cards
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
    <div className="rounded-2xl border-2 bg-white p-5 space-y-3.5 shadow-xs" style={{ borderColor: brand.border }}>
      <div className="flex items-center justify-between text-xs">
        <span className="font-display font-bold text-base" style={{ color: brand.textDark }}>
          {brand.shape} {teamName} · {getStudentDisplayName(student)}
        </span>
        <span className="font-semibold text-[#4A5873]">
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
        <div className="p-3 rounded-xl bg-[#DFF6EB] text-xs text-[#104D33] space-y-1">
          <div className="font-bold">
            Roots: {item.problem.roots.join(', ')} · {item.pointsAwarded}/2 pts
          </div>
          {item.problem.solutions.find((s) => s.method === item.topic)?.steps.map((st, i) => (
            <div key={i}><MathTex tex={st} /></div>
          ))}
        </div>
      )}

      {!projectorMode && (
        <div className="space-y-2.5">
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
                  className={`px-3 py-2 rounded-xl border text-xs font-bold text-left cursor-pointer disabled:cursor-default ${
                    selected ? 'text-white' : 'bg-[#FDFBF7] border-[#E4E1D6] text-[#121E36]'
                  }`}
                  style={selected ? { backgroundColor: cfg.color, borderColor: cfg.color } : undefined}
                >
                  {cfg.shape} {cfg.short}
                </button>
              );
            })}
          </div>

          <input
            type="text"
            disabled={!editable}
            value={rootsInput}
            onChange={(e) => setRootsInput(e.target.value)}
            placeholder="Roots (e.g. 2, 3)"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4E1D6] text-sm font-mono-tabular disabled:bg-[#F3F1EA]"
          />
          <MathKeypad disabled={!editable} onInsert={(t) => setRootsInput((p) => p + t)} />

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#4A5873]">
              {isLockedIn
                ? isStudent && !isReveal
                  ? 'Submitted! Waiting for Teacher...'
                  : `Submitted (${item.pointsAwarded}/2 pts)`
                : 'Awaiting answer'}
            </span>
            {editable && (
              <button
                type="button"
                onClick={() => onSubmit(rootsInput, methodInput)}
                className="px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer"
                style={{ backgroundColor: brand.bgBold }}
              >
                {isLockedIn ? 'Update Answer' : 'Submit Answer'}
              </button>
            )}
          </div>

          {canTeacherOrJudgeEdit && !isReveal && (
            <div className="flex items-center gap-1.5 pt-2 border-t border-[#E4E1D6] text-[11px]">
              <button
                type="button"
                onClick={() => onSubmit(item.problem.roots.join(', '), item.topic, { methodOk: true, rootsOk: true })}
                className="px-2 py-0.5 rounded bg-[#DFF6EB] text-[#104D33] font-bold cursor-pointer"
              >
                2/2
              </button>
              <button
                type="button"
                onClick={() => onSubmit(rootsInput || 'Method ok', item.topic, { methodOk: true, rootsOk: false })}
                className="px-2 py-0.5 rounded bg-[#FEF5D4] text-[#5C4000] font-bold cursor-pointer"
              >
                1/2
              </button>
              <button
                type="button"
                onClick={() => onSubmit(rootsInput || 'Attempted', item.topic, { methodOk: false, rootsOk: false })}
                className="px-2 py-0.5 rounded bg-[#FDE4E1] text-[#751423] font-bold cursor-pointer"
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
  onSubmitStage: (stage: 1 | 2 | 3 | 4 | 5 | 6, answer: string, correction: string, override?: boolean) => void;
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
    <div className="rounded-2xl border-2 border-[#46178F] bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-[#46178F]">Stage {wave}/6 · {activeStage.title}</div>
          <div className="text-2xl font-bold text-[#121E36] mt-1"><MathTex tex={relay.scrambledLatex} /></div>
        </div>
        <span className="text-xs font-semibold text-[#4A5873]">{getStudentDisplayName(stu)}</span>
      </div>

      {prevStage && (
        <div className="p-3 rounded-xl bg-[#EAE4FA]/60 text-xs">
          <strong>Previous Stage:</strong> {prevStage.correctedByTeacherOrNext || prevStage.answerInput || 'Pending'}
        </div>
      )}

      {isReveal && (
        <div className="p-3 rounded-xl bg-[#DFF6EB] text-xs text-[#104D33]">
          <MathTex tex={relay.problem.latexEquation} /> · Roots: {relay.problem.roots.join(', ')}
        </div>
      )}

      {!projectorMode && (
        <div className="space-y-2.5">
          <textarea
            rows={2}
            disabled={!editable}
            value={ans}
            onChange={(e) => setAns(e.target.value)}
            placeholder={`Enter Stage ${wave}: ${activeStage.title}...`}
            className="w-full px-3 py-2 rounded-xl border border-[#E4E1D6] font-mono-tabular text-sm disabled:bg-[#F3F1EA]"
          />
          <MathKeypad disabled={!editable} onInsert={(t) => setAns((p) => p + t)} />
          <input
            type="text"
            disabled={!editable}
            value={corr}
            onChange={(e) => setCorr(e.target.value)}
            placeholder="Optional fix for previous stage..."
            className="w-full px-3 py-1.5 rounded-xl border border-[#E4E1D6] text-xs disabled:bg-[#F3F1EA]"
          />
          <div className="flex items-center justify-between gap-2">
            {editable ? (
              <button
                type="button"
                onClick={() => onSubmitStage(activeStage.stage, ans, corr)}
                className="px-4 py-2 rounded-xl bg-[#46178F] text-white text-xs font-bold cursor-pointer"
              >
                {isLockedIn ? 'Update Answer' : 'Submit Answer'}
              </button>
            ) : (
              <span className="text-xs font-semibold text-[#4A5873]">
                {isLockedIn ? 'Submitted! Waiting for Teacher...' : `Assigned to ${getStudentDisplayName(stu)}`}
              </span>
            )}
            {canTeacherOrJudgeEdit && !isReveal && (
              <div className="flex gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => onSubmitStage(activeStage.stage, ans || 'Verified', corr, true)}
                  className="px-2.5 py-1 rounded bg-[#DFF6EB] text-[#104D33] font-bold cursor-pointer"
                >
                  2/2
                </button>
                <button
                  type="button"
                  onClick={() => onSubmitStage(activeStage.stage, ans || 'Partial', corr, false)}
                  className="px-2.5 py-1 rounded bg-[#FEF5D4] text-[#5C4000] font-bold cursor-pointer"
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
    <div className="rounded-2xl border-2 bg-white p-5 space-y-3" style={{ borderColor: brand.border }}>
      <div className="flex items-center justify-between text-xs">
        <span className="font-display font-bold text-base" style={{ color: brand.textDark }}>
          {brand.shape} {teamName} · Case #{caseNumber} ({getStudentDisplayName(student)})
        </span>
        {(!isStudent || isReveal) && <span className="font-mono-tabular font-bold">{caseItem.pointsAwarded}/2 pts</span>}
      </div>

      <div className="p-3.5 rounded-xl bg-[#FDE4E1]/50 space-y-1.5">
        <div className="inline-flex items-center gap-1 text-xs font-bold text-[#751423]">
          <AlertTriangle className="w-3.5 h-3.5" /> Find &amp; Fix the Error
        </div>
        {caseItem.flawedStepsLatex.map((line, i) => (
          <div key={i} className="text-sm text-[#121E36]"><MathTex tex={line} /></div>
        ))}
      </div>

      {isReveal && (
        <div className="p-3 rounded-xl bg-[#DFF6EB] text-xs text-[#104D33]">
          <strong>{caseItem.errorType}:</strong> {caseItem.actualErrorDescription}
        </div>
      )}

      {!projectorMode && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            {ERROR_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={!editable}
                onClick={() => setErrType(opt)}
                className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold text-left cursor-pointer disabled:cursor-default ${
                  errType === opt ? 'text-white' : 'bg-[#FDFBF7] border-[#E4E1D6] text-[#121E36]'
                }`}
                style={errType === opt ? { backgroundColor: brand.bgBold, borderColor: brand.bgBold } : undefined}
              >
                {opt}
              </button>
            ))}
          </div>

          <input
            type="text"
            disabled={!editable}
            value={correction}
            onChange={(e) => setCorrection(e.target.value)}
            placeholder="Correct roots & fix..."
            className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs font-mono-tabular disabled:bg-[#F3F1EA]"
          />
          <MathKeypad disabled={!editable} onInsert={(t) => setCorrection((p) => p + t)} />

          <div className="flex items-center justify-between gap-2">
            {editable ? (
              <button
                type="button"
                onClick={() => onSubmit(errType, correction)}
                className="px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer"
                style={{ backgroundColor: brand.bgBold }}
              >
                {isLockedIn ? 'Update Answer' : 'Submit Answer'}
              </button>
            ) : (
              <span className="text-xs font-semibold text-[#4A5873]">
                {isLockedIn ? 'Submitted! Waiting for Teacher...' : 'Awaiting diagnosis'}
              </span>
            )}
            {canTeacherOrJudgeEdit && !isReveal && (
              <div className="flex gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => onSubmit(caseItem.errorType, caseItem.problem.roots.join(', '), { idOk: true, fixOk: true })}
                  className="px-2 py-0.5 rounded bg-[#DFF6EB] text-[#104D33] font-bold cursor-pointer"
                >
                  2/2
                </button>
                <button
                  type="button"
                  onClick={() => onSubmit(caseItem.errorType, correction || 'Identified', { idOk: true, fixOk: false })}
                  className="px-2 py-0.5 rounded bg-[#FEF5D4] text-[#5C4000] font-bold cursor-pointer"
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
    <div className="rounded-2xl border-2 bg-white p-5 space-y-2.5" style={{ borderColor: brand.border }}>
      <div className="flex items-center justify-between text-xs">
        <span className="font-display font-bold text-base" style={{ color: brand.textDark }}>
          {brand.shape} {teamName} · {getStudentDisplayName(student)}
        </span>
        {(!isStudent || isReveal) && <span className="font-mono-tabular font-bold">{entry.pointsAwarded}/{entry.maxPoints} pts</span>}
      </div>
      <div className="text-xs font-bold text-[#46178F]">{entry.roleLabel}</div>

      {!projectorMode && (
        <div className="space-y-2">
          <input
            type="text"
            disabled={!editable}
            value={ans}
            onChange={(e) => setAns(e.target.value)}
            placeholder={entry.maxPoints === 3 ? 'Roots (e.g. 2, 4)' : 'Conclusion...'}
            className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs font-mono-tabular disabled:bg-[#F3F1EA]"
          />
          <MathKeypad disabled={!editable} onInsert={(t) => setAns((p) => p + t)} />
          <textarea
            rows={2}
            disabled={!editable}
            value={work}
            onChange={(e) => setWork(e.target.value)}
            placeholder="Steps / reasoning..."
            className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs disabled:bg-[#F3F1EA]"
          />
          <div className="flex items-center justify-between gap-2">
            {editable ? (
              <button
                type="button"
                onClick={() => onSubmit(ans, work)}
                className="px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer"
                style={{ backgroundColor: brand.bgBold }}
              >
                {isLockedIn ? 'Update Answer' : 'Submit Answer'}
              </button>
            ) : (
              <span className="text-xs font-semibold text-[#4A5873]">
                {isLockedIn ? 'Submitted! Waiting for Teacher...' : 'Awaiting entry'}
              </span>
            )}
            {canTeacherOrJudgeEdit && (
              <div className="flex gap-1 text-[11px]">
                {Array.from({ length: entry.maxPoints + 1 }, (_, p) => p).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onSubmit(ans || 'Reviewed', work || 'Reviewed', p)}
                    className="px-2 py-0.5 rounded bg-[#F3F1EA] font-bold cursor-pointer"
                  >
                    {p}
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
  visibleTeams: TeamId[];
  wave: number;
  isReveal: boolean;
  projectorMode: boolean;
  students: Student[];
  isStudent: boolean;
  optimisticLocked: Record<string, boolean>;
  canEditStudentTask: (id: string) => boolean;
  canTeacherOrJudgeEdit: boolean;
  onSubmitStage: (teamId: TeamId, stage: 1 | 2 | 3 | 4 | 5 | 6, fields: Record<string, string>, manualPts?: number) => void;
}> = ({
  investigation,
  teams,
  visibleTeams,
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
    wave === 1 ? 'tableData' : wave === 2 ? 'relationshipNotes' : wave === 3 ? 'predictionInput' : wave === 4 ? 'generalRuleInput' : wave === 5 ? 'verificationInput' : 'justificationInput';

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border-2 border-[#46178F] bg-white p-5 space-y-3">
        <div className="text-xs font-bold text-[#46178F]">{prompt.title} · Stage {wave}/6</div>
        <div className="flex flex-wrap gap-2">
          {prompt.examplesLatex.map((ex, i) => (
            <div key={i} className="px-4 py-2 rounded-xl bg-[#EAE4FA] text-base font-bold"><MathTex tex={ex} /></div>
          ))}
        </div>
        <p className="text-sm font-semibold text-[#121E36]">
          {wave === 3 ? prompt.predictionPrompt : wave === 4 ? prompt.generalRuleHint : wave === 5 ? prompt.verificationPrompt : investigation.teamStages.alpha[wave - 1].title}
        </p>
        {isReveal && (
          <div className="p-3 rounded-xl bg-[#DFF6EB] text-xs text-[#104D33]">
            <strong>Rule:</strong> {prompt.expectedGeneralRuleSummary}
          </div>
        )}
      </div>

      <div className={`grid gap-5 ${isStudent ? 'grid-cols-1 max-w-xl mx-auto w-full' : 'grid-cols-1 md:grid-cols-2'}`}>
        {visibleTeams.map((tid) => {
          const stageObj = investigation.teamStages[tid][wave - 1];
          const stu = students.find((s) => s.id === stageObj.studentId)!;
          return (
            <WaveTextStageCard
              key={`${tid}_${wave}`}
              brand={TEAM_BRAND[tid]}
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
  visibleTeams: TeamId[];
  wave: number;
  isReveal: boolean;
  projectorMode: boolean;
  students: Student[];
  isStudent: boolean;
  optimisticLocked: Record<string, boolean>;
  canEditStudentTask: (id: string) => boolean;
  canTeacherOrJudgeEdit: boolean;
  onSubmitStage: (teamId: TeamId, stage: 1 | 2 | 3 | 4 | 5 | 6, resp: string, manualPts?: number) => void;
}> = ({
  boss,
  teams,
  visibleTeams,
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
    <section className="space-y-4">
      <div className="rounded-2xl border-2 border-[#D89E00] bg-[#FEF5D4]/60 p-5 text-center space-y-2">
        <div className="text-xs font-bold text-[#5C4000]">FINAL BOSS · {prompt.title} · Stage {wave}/6</div>
        <div className="text-2xl font-bold text-[#121E36]"><MathTex tex={prompt.familyLatex} block /></div>
        {isReveal && (
          <div className="p-3 rounded-xl bg-[#DFF6EB] text-xs text-[#104D33] text-left">
            <strong>Proof:</strong> {prompt.justificationKey}
          </div>
        )}
      </div>

      <div className={`grid gap-5 ${isStudent ? 'grid-cols-1 max-w-xl mx-auto w-full' : 'grid-cols-1 md:grid-cols-2'}`}>
        {visibleTeams.map((tid) => {
          const stageObj = boss.teamStages[tid][wave - 1];
          const stu = students.find((s) => s.id === stageObj.studentId)!;
          return (
            <WaveTextStageCard
              key={`${tid}_${wave}`}
              brand={TEAM_BRAND[tid]}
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
    <div className="rounded-2xl border-2 bg-white p-5 space-y-2.5" style={{ borderColor: brand.border }}>
      <div className="flex items-center justify-between text-xs">
        <span className="font-display font-bold text-base" style={{ color: brand.textDark }}>
          {brand.shape} {teamName} · {getStudentDisplayName(student)}
        </span>
        {(!isStudent || isReveal) && <span className="font-mono-tabular font-bold">{points}/4 pts</span>}
      </div>
      <div className="text-xs font-semibold text-[#46178F]">{title}</div>

      {!projectorMode && (
        <>
          <textarea
            rows={3}
            disabled={!editable}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            placeholder="Write reasoning, prediction, or proof..."
            className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs font-mono-tabular disabled:bg-[#F3F1EA]"
          />
          <MathKeypad disabled={!editable} onInsert={(t) => setVal((p) => p + t)} />
          <div className="flex items-center justify-between gap-2">
            {editable ? (
              <button
                type="button"
                onClick={() => onSave(val)}
                className="px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer"
                style={{ backgroundColor: brand.bgBold }}
              >
                {isLockedIn ? 'Update Answer' : 'Submit Answer'}
              </button>
            ) : (
              <span className="text-xs font-semibold text-[#4A5873]">
                {isLockedIn ? 'Submitted! Waiting for Teacher...' : 'Awaiting stage'}
              </span>
            )}
            {canTeacherOrJudgeEdit && (
              <div className="flex gap-1 text-[11px]">
                {[1, 2, 3, 4].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onSave(val || 'Verified', p)}
                    className="px-2 py-0.5 rounded bg-[#F3F1EA] font-bold cursor-pointer"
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
