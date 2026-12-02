import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  Link2,
  Play,
  Pause,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  Sliders,
  Trash2,
  Users,
} from 'lucide-react';
import {
  ALL_ACCOMMODATIONS,
  ALL_TOPICS,
  AccommodationType,
  DifficultyLevel,
  QuadraticTopic,
  ROUNDS_META,
  TEAM_ROLES,
  TeamId,
  TournamentState,
} from '../types/tournament';
import { generateQuadraticProblem } from '../math/quadraticEngine';
import { getStudentDisplayName } from '../data/defaultState';
import {
  exportStandaloneReportHTML,
  exportTournamentCSV,
  exportTournamentXLSX,
} from '../utils/export';
import { MathTex } from './MathTex';

interface TeacherDashboardProps {
  state: TournamentState;
  staffToken: string | null;
  onUpdateState: (updater: (prev: TournamentState) => TournamentState) => void;
  onRegenerateQuestions: (difficulty: DifficultyLevel, topics: QuadraticTopic[]) => void;
  onRotateRoles: () => void;
  onResetTournament: () => void;
  onSound: (type: 'roundStart' | 'correct') => void;
}

const TEAM_IDS: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  state,
  staffToken,
  onUpdateState,
  onRegenerateQuestions,
  onRotateRoles,
  onResetTournament,
  onSound,
}) => {
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [scoreTeam, setScoreTeam] = useState<TeamId>('alpha');
  const [scoreRound, setScoreRound] = useState<number>(state.currentRound);
  const [scoreDelta, setScoreDelta] = useState<number>(1);
  const [scoreReason, setScoreReason] = useState('');
  const [newJudgeCode, setNewJudgeCode] = useState('');
  const [judgeCodeMsg, setJudgeCodeMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<'student' | 'host' | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const studentUrl = `${origin}/student`;
  const hostUrl = `${origin}/host`;

  const handleCopyLink = async (kind: 'student' | 'host', url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(kind);
      window.setTimeout(() => setCopiedLink((cur) => (cur === kind ? null : cur)), 2000);
    } catch {
      // clipboard blocked in restricted iframe
    }
  };

  const handleToggleTopic = (topic: QuadraticTopic) => {
    const exists = state.enabledTopics.includes(topic);
    if (exists && state.enabledTopics.length === 1) return; // keep at least 1 topic
    const nextTopics = exists
      ? state.enabledTopics.filter((t) => t !== topic)
      : [...state.enabledTopics, topic];
    onUpdateState((p) => ({ ...p, enabledTopics: nextTopics }));
  };

  const handleChangeChiefJudge = (newJudgeId: string) => {
    if (newJudgeId === state.chiefJudgeId) return;
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const oldJudge = next.students.find((s) => s.id === next.chiefJudgeId);
      const incoming = next.students.find((s) => s.id === newJudgeId);
      if (!oldJudge || !incoming) return prev;

      // Swap seats & roles cleanly so teams remain 6 students each
      const incomingTeam = incoming.teamId;
      const incomingSeat = incoming.seatIndex;
      const incomingRole = incoming.role;

      incoming.teamId = 'judge';
      incoming.seatIndex = 0;
      incoming.role = 'Chief Judge';

      oldJudge.teamId = incomingTeam;
      oldJudge.seatIndex = incomingSeat;
      oldJudge.role = incomingRole === 'Chief Judge' ? TEAM_ROLES[incomingSeat] || 'Captain' : incomingRole;

      next.chiefJudgeId = incoming.id;
      next.judgeHistory.push({
        lesson: next.currentLesson,
        studentId: incoming.id,
        studentName: getStudentDisplayName(incoming),
      });

      // Add equivalent assessment task for the new Chief Judge if not already created for this lesson
      if (!next.judgeTasks.some((t) => t.judgeStudentId === incoming.id && t.lessonNumber === next.currentLesson)) {
        next.judgeTasks.push({
          id: `jt_${Date.now()}`,
          judgeStudentId: incoming.id,
          lessonNumber: next.currentLesson,
          criterionATask: generateQuadraticProblem(next.difficulty, 'Discriminant & Formula'),
          criterionAAnswer: '',
          criterionACorrect: false,
          criterionBPrompt:
            'Verify the general roots and discriminant behavior for Round 5/6 investigations and test an unfamiliar parameter value.',
          criterionBResponse: '',
          criterionBVerified: false,
        });
      }

      // Also update any round assignments referencing incoming.id -> oldJudge.id
      next.round1.forEach((a) => {
        if (a.studentId === incoming.id) a.studentId = oldJudge.id;
      });
      TEAM_IDS.forEach((tid) => {
        next.round2[tid].stages.forEach((s) => {
          if (s.studentId === incoming.id) s.studentId = oldJudge.id;
        });
        next.round4.teamEntries[tid].forEach((e) => {
          if (e.studentId === incoming.id) e.studentId = oldJudge.id;
        });
        next.round5.teamStages[tid].forEach((s) => {
          if (s.studentId === incoming.id) s.studentId = oldJudge.id;
        });
        next.round6.teamStages[tid].forEach((s) => {
          if (s.studentId === incoming.id) s.studentId = oldJudge.id;
        });
      });
      next.round3.forEach((c) => {
        if (c.studentId === incoming.id) c.studentId = oldJudge.id;
      });

      return next;
    });
  };

  const handleManualScoreAdjust = () => {
    const maxPts = ROUNDS_META.find((r) => r.number === scoreRound)?.maxPoints ?? 12;
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const cur = next.teams[scoreTeam].roundScores[scoreRound] || 0;
      const clamped = Math.max(0, Math.min(maxPts, cur + scoreDelta));
      const actualDelta = clamped - cur;
      next.teams[scoreTeam].roundScores[scoreRound] = clamped;
      next.auditLog.unshift({
        id: `aud_${Date.now()}`,
        timestamp: new Date().toLocaleTimeString(),
        actor: 'Teacher',
        teamId: scoreTeam,
        round: scoreRound,
        delta: actualDelta,
        reason: scoreReason.trim() || 'Teacher adjustment',
      });
      return next;
    });
    setScoreReason('');
  };

  return (
    <div className="space-y-8">
      {/* Two Access Links Strip */}
      <section className="rounded-2xl border border-[#E4E1D6] bg-white p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-[#121E36]">
          <Link2 className="w-4 h-4 text-[#46178F]" />
          <span>Separate Links (Students vs. Teacher &amp; Judge)</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#A7E3C6] bg-[#DFF6EB]/50 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#104D33]">Student Link</div>
              <div className="text-xs font-mono-tabular text-[#121E36] truncate">{studentUrl}</div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyLink('student', studentUrl)}
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#26890C] text-white text-xs font-semibold cursor-pointer"
            >
              {copiedLink === 'student' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink === 'student' ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#C7B8EE] bg-[#EAE4FA]/50 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#3B2373]">Teacher &amp; Chief Judge Link</div>
              <div className="text-xs font-mono-tabular text-[#121E36] truncate">{hostUrl}</div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyLink('host', hostUrl)}
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#46178F] text-white text-xs font-semibold cursor-pointer"
            >
              {copiedLink === 'host' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink === 'host' ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      </section>

      {/* Top Action Strip: Start, Timer, Exports, Reset */}
      <section className="rounded-2xl border border-[#E4E1D6] bg-white p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
        <div>
          <div className="text-xs font-medium text-[#4A5873]">
            Teacher Control Center · Authority Over Tournament, Questions & MYP Grading
          </div>
          <h2 className="font-display text-2xl font-bold text-[#121E36] mt-1">
            Tournament Operations & Configuration
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (!state.tournamentStarted || state.roundPhase === 'RULES_BRIEFING') {
                onSound('roundStart');
              }
              onUpdateState((p) => ({
                ...p,
                tournamentStarted: true,
                rulesAcknowledged: true,
                roundPhase: p.roundPhase === 'RULES_BRIEFING' ? 'ACTIVE_QUESTION' : p.roundPhase,
                activeSubStep: p.roundPhase === 'RULES_BRIEFING' ? 1 : p.activeSubStep,
                timerRunning: p.roundPhase === 'RULES_BRIEFING' ? true : !p.timerRunning,
              }));
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
          >
            {state.timerRunning ? (
              <>
                <Pause className="w-3.5 h-3.5" /> Pause Tournament
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />{' '}
                {state.roundPhase === 'RULES_BRIEFING' || !state.tournamentStarted
                  ? 'Start Round & Reveal Q1'
                  : 'Resume Timer'}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onRotateRoles}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E4E1D6] bg-white text-xs font-semibold hover:bg-[#F3F1EA] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Rotate Roles
          </button>

          <button
            type="button"
            onClick={() => void exportTournamentXLSX(state)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#26890C] text-white text-xs font-semibold hover:bg-[#2FA877] cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Save .xlsx
          </button>

          <button
            type="button"
            onClick={() => exportTournamentCSV(state)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#DFF6EB] border border-[#A7E3C6] text-[#125439] text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>

          <button
            type="button"
            onClick={() => exportStandaloneReportHTML(state)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EAE4FA] border border-[#C7B8EE] text-[#3B2373] text-xs font-semibold cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5" /> Offline HTML Report
          </button>

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FDE4E1] border border-[#F6B8B0] text-[#751D12] text-xs font-semibold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Refresh for 2nd Class
          </button>
        </div>
      </section>

      {/* Reset Confirmation Modal */}
      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E4E1D6] max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-xl font-bold text-[#121E36]">
              Start Fresh for Second Class?
            </h3>
            <p className="text-sm text-[#4A5873]">
              This clears all round scores and student names and generates a brand-new set of randomized tasks. Click <strong>Save .xlsx</strong> first if you want to keep this class&apos;s results.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#E4E1D6] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetTournament();
                  setConfirmResetOpen(false);
                }}
                className="px-4 py-2 rounded-lg bg-[#E05A47] text-white text-xs font-semibold cursor-pointer"
              >
                Yes, Reset Everything
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mathematical Engine, Topics, Difficulty & Lesson Schedule */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-[#E4E1D6] bg-white p-6 space-y-4">
          <div className="inline-flex items-center gap-2 font-display font-bold text-lg">
            <Sliders className="w-4 h-4" /> Question Generator & Difficulty
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#4A5873]">Difficulty Tier</div>
            <div className="flex gap-2">
              {(['Foundation', 'Standard', 'Advanced'] as DifficultyLevel[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onUpdateState((p) => ({ ...p, difficulty: d }))}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                    state.difficulty === d
                      ? 'bg-[#121E36] text-white border-[#121E36]'
                      : 'bg-[#FDFBF7] text-[#4A5873] border-[#E4E1D6]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#4A5873]">Active Mathematical Topics</div>
            <div className="grid grid-cols-2 gap-2">
              {ALL_TOPICS.map((t) => {
                const active = state.enabledTopics.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleToggleTopic(t)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border text-left cursor-pointer ${
                      active
                        ? 'bg-[#EAE4FA] border-[#7C5CBF] text-[#3B2373]'
                        : 'bg-white border-[#E4E1D6] text-[#4A5873]'
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onRegenerateQuestions(state.difficulty, state.enabledTopics)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" /> Generate New Verified Question Set
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateState((p) => ({
                  ...p,
                  timerSecondsRemaining: p.timerSecondsRemaining + 60,
                }))
              }
              className="px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs font-semibold cursor-pointer"
            >
              +1 Min Timer
            </button>
          </div>
        </div>

        {/* Lesson Mode & Chief Judge Rotation */}
        <div className="rounded-2xl border border-[#E4E1D6] bg-white p-6 space-y-4">
          <div className="inline-flex items-center gap-2 font-display font-bold text-lg">
            <Users className="w-4 h-4" /> Lesson Schedule & Chief Judge Rotation
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="font-medium text-[#4A5873] mb-1">Active Lesson</div>
              <div className="flex gap-1.5">
                {([1, 2, 3] as const).map((les) => {
                  const disabled = state.mode === '80min' && les === 3;
                  return (
                    <button
                      key={les}
                      type="button"
                      disabled={disabled}
                      onClick={() => onUpdateState((p) => ({ ...p, currentLesson: les }))}
                      className={`px-3 py-1.5 rounded-lg border font-semibold ${
                        state.currentLesson === les
                          ? 'bg-[#121E36] text-white border-[#121E36]'
                          : 'bg-white text-[#4A5873] border-[#E4E1D6]'
                      } ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      Lesson {les}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="font-medium text-[#4A5873] mb-1">Assign / Rotate Chief Judge</div>
              <select
                value={state.chiefJudgeId}
                onChange={(e) => handleChangeChiefJudge(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] bg-white text-xs font-semibold"
              >
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {getStudentDisplayName(s)} ({s.teamId === 'judge' ? 'Current Judge' : state.teams[s.teamId].name})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F3F1EA] text-xs space-y-1">
            <div className="font-semibold text-[#121E36]">Chief Judge Rotation History</div>
            {state.judgeHistory.map((h, i) => (
              <div key={i} className="text-[#4A5873]">
                Lesson {h.lesson}: <strong>{h.studentName}</strong>
              </div>
            ))}
          </div>

          {/* Manual Game Point Adjustment */}
          <div className="pt-2 border-t border-[#E4E1D6] space-y-2">
            <div className="text-xs font-semibold text-[#121E36]">Manual Game Point Adjustment</div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={scoreTeam}
                onChange={(e) => setScoreTeam(e.target.value as TeamId)}
                className="px-2.5 py-1.5 rounded-lg border border-[#E4E1D6] text-xs bg-white"
              >
                {TEAM_IDS.map((tid) => (
                  <option key={tid} value={tid}>
                    {state.teams[tid].name}
                  </option>
                ))}
              </select>
              <select
                value={scoreRound}
                onChange={(e) => setScoreRound(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg border border-[#E4E1D6] text-xs bg-white"
              >
                {ROUNDS_META.map((r) => (
                  <option key={r.number} value={r.number}>
                    R{r.number} (max {r.maxPoints})
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={scoreDelta}
                onChange={(e) => setScoreDelta(Number(e.target.value))}
                className="w-16 px-2 py-1.5 rounded-lg border border-[#E4E1D6] text-xs font-mono-tabular"
              />
              <input
                type="text"
                value={scoreReason}
                onChange={(e) => setScoreReason(e.target.value)}
                placeholder="Reason..."
                className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded-lg border border-[#E4E1D6] text-xs"
              />
              <button
                type="button"
                onClick={handleManualScoreAdjust}
                className="px-3 py-1.5 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>
          {/* Set / Update Chief Judge Access Code */}
          {staffToken && (
            <div className="pt-2 border-t border-[#E4E1D6] space-y-2">
              <div className="text-xs font-semibold text-[#121E36]">Chief Judge Access Code</div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newJudgeCode}
                  onChange={(e) => setNewJudgeCode(e.target.value)}
                  placeholder="Enter new Judge code (min 4 chars)..."
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-[#E4E1D6] text-xs font-mono-tabular"
                />
                <button
                  type="button"
                  onClick={async () => {
                    setJudgeCodeMsg(null);
                    try {
                      const res = await fetch('/api/auth/judge-code', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${staffToken}`,
                        },
                        body: JSON.stringify({ judgeCode: newJudgeCode }),
                      });
                      const data = await res.json();
                      if (!res.ok) {
                        setJudgeCodeMsg(data.error || 'Could not update Judge code.');
                      } else {
                        setNewJudgeCode('');
                        setJudgeCodeMsg('Chief Judge access code saved.');
                      }
                    } catch {
                      setJudgeCodeMsg('Server unavailable.');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#46178F] text-white text-xs font-semibold cursor-pointer"
                >
                  Save Judge Code
                </button>
              </div>
              {judgeCodeMsg && <div className="text-[11px] font-semibold text-[#46178F]">{judgeCodeMsg}</div>}
            </div>
          )}
        </div>
      </section>

      {/* Disputes Queue (Teacher Final Authority) */}
      <section className="rounded-2xl border border-[#E4E1D6] bg-white p-6 space-y-4">
        <div className="inline-flex items-center gap-2 font-display font-bold text-lg">
          <ShieldAlert className="w-4 h-4 text-[#E05A47]" /> Chief Judge Dispute Queue
        </div>
        {state.disputes.length === 0 ? (
          <p className="text-xs text-[#4A5873]">No active disputes or challenge requests.</p>
        ) : (
          <div className="space-y-3">
            {state.disputes.map((d) => (
              <div key={d.id} className="p-4 rounded-xl bg-[#FDFBF7] border border-[#E4E1D6] space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#121E36]">
                    {d.type} · {state.teams[d.teamId].name} · Round {d.round} ({d.timestamp})
                  </span>
                  <span className="font-semibold text-[#432A82]">{d.status}</span>
                </div>
                <p className="text-[#121E36]">{d.description}</p>
                {d.status === 'Open' ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={resolutionNotes[d.id] || ''}
                      onChange={(e) =>
                        setResolutionNotes({ ...resolutionNotes, [d.id]: e.target.value })
                      }
                      placeholder="Teacher final ruling..."
                      className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-[#E4E1D6] bg-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateState((prev) => {
                          const next = structuredClone(prev);
                          const target = next.disputes.find((x) => x.id === d.id);
                          if (target) {
                            target.status = 'Resolved by Teacher';
                            target.teacherResolution = resolutionNotes[d.id] || 'Upheld by Teacher';
                          }
                          return next;
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#DFF6EB] text-[#125439] font-semibold cursor-pointer"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateState((prev) => {
                          const next = structuredClone(prev);
                          const target = next.disputes.find((x) => x.id === d.id);
                          if (target) target.status = 'Dismissed';
                          return next;
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#F3F1EA] text-[#4A5873] font-semibold cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                ) : (
                  d.teacherResolution && (
                    <div className="text-[#125439]">Ruling: {d.teacherResolution}</div>
                  )
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Complete 4-Team + 25-Student Editable Roster & Accommodations */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-[#121E36]">
            Editable Groups, Students (24 + Chief Judge) &amp; Accommodations
          </h2>
        </div>

        {/* Editable Chief Judge Slot */}
        {(() => {
          const judge = state.students.find((s) => s.id === state.chiefJudgeId);
          if (!judge) return null;
          return (
            <div className="rounded-2xl border border-[#C7B8EE] bg-[#EAE4FA]/60 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-bold text-[#3B2373]">Chief Judge Slot:</span>
                <input
                  type="text"
                  value={judge.name}
                  placeholder="Enter Chief Judge student name..."
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateState((prev) => {
                      const next = structuredClone(prev);
                      const target = next.students.find((x) => x.id === judge.id);
                      if (target) target.name = val;
                      return next;
                    });
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#C7B8EE] bg-white text-xs font-semibold text-[#121E36] w-56 placeholder:font-normal"
                />
              </div>
              <span className="text-xs text-[#4A5873]">
                All 25 names start blank so you can enter your class roster.
              </span>
            </div>
          );
        })()}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {TEAM_IDS.map((tid) => {
            const team = state.teams[tid];
            const members = state.students
              .filter((s) => s.teamId === tid)
              .sort((a, b) => a.seatIndex - b.seatIndex);
            return (
              <div
                key={tid}
                className="rounded-2xl border p-5 space-y-4"
                style={{ backgroundColor: team.surfaceHex, borderColor: team.borderHex }}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={team.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdateState((prev) => {
                        const next = structuredClone(prev);
                        next.teams[tid].name = val;
                        return next;
                      });
                    }}
                    className="font-display text-lg font-bold bg-white/90 px-3 py-1.5 rounded-lg border border-black/10 text-[#121E36] w-48"
                  />
                  <span className="text-xs font-medium" style={{ color: team.textHex }}>
                    {team.colorName} · 6 Members
                  </span>
                </div>

                <div className="space-y-2.5">
                  {members.map((stu) => (
                    <div key={stu.id} className="bg-white rounded-xl p-3 border border-black/5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          value={stu.name}
                          placeholder={`Enter ${getStudentDisplayName(stu)} name...`}
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateState((prev) => {
                              const next = structuredClone(prev);
                              const target = next.students.find((x) => x.id === stu.id);
                              if (target) target.name = val;
                              return next;
                            });
                          }}
                          className="px-2.5 py-1 rounded border border-[#E4E1D6] text-xs font-semibold text-[#121E36] w-44 placeholder:font-normal"
                        />
                        <select
                          value={stu.role}
                          onChange={(e) => {
                            const newRole = e.target.value as typeof stu.role;
                            onUpdateState((prev) => {
                              const next = structuredClone(prev);
                              const target = next.students.find((x) => x.id === stu.id);
                              if (target) target.role = newRole;
                              return next;
                            });
                          }}
                          className="px-2 py-1 rounded border border-[#E4E1D6] text-[11px] bg-[#FDFBF7]"
                        >
                          {TEAM_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {ALL_ACCOMMODATIONS.map((acc: AccommodationType) => {
                          const enabled = stu.accommodations.includes(acc);
                          return (
                            <button
                              key={acc}
                              type="button"
                              onClick={() =>
                                onUpdateState((prev) => {
                                  const next = structuredClone(prev);
                                  const target = next.students.find((x) => x.id === stu.id);
                                  if (!target) return prev;
                                  target.accommodations = enabled
                                    ? target.accommodations.filter((a) => a !== acc)
                                    : [...target.accommodations, acc];
                                  return next;
                                })
                              }
                              className={`px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                                enabled
                                  ? 'bg-[#121E36] text-white border-[#121E36]'
                                  : 'bg-[#F3F1EA] text-[#4A5873] border-[#E4E1D6]'
                              }`}
                            >
                              {acc}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Complete Step-by-Step Solution Reference for Teacher */}
      <section className="rounded-2xl border border-[#E4E1D6] bg-white p-6 space-y-4">
        <div className="inline-flex items-center gap-2 font-display font-bold text-lg">
          <RotateCcw className="w-4 h-4" /> Step-by-Step Verified Solutions (Round 4 Method Duel Sample)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {state.round4.problem.solutions.map((sol) => (
            <div key={sol.method} className="p-4 rounded-xl bg-[#FDFBF7] border border-[#E4E1D6] space-y-1.5">
              <div className="text-xs font-bold text-[#432A82]">{sol.method}</div>
              {sol.steps.map((st, idx) => (
                <div key={idx} className="text-sm">
                  <MathTex tex={st} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
