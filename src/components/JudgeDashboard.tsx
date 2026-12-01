import React, { useState } from 'react';
import { AlertCircle, Pause, Play, ShieldCheck } from 'lucide-react';
import { ROUNDS_META, TeamId, TournamentState } from '../types/tournament';
import { getStudentDisplayName } from '../data/defaultState';
import { MathTex } from './MathTex';

interface JudgeDashboardProps {
  state: TournamentState;
  onUpdateState: (updater: (prev: TournamentState) => TournamentState) => void;
  onGoToTournament?: () => void;
}

const TEAM_IDS: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];

export const JudgeDashboard: React.FC<JudgeDashboardProps> = ({
  state,
  onUpdateState,
  onGoToTournament,
}) => {
  const [disputeTeam, setDisputeTeam] = useState<TeamId>('alpha');
  const [disputeType, setDisputeType] = useState<'Challenge Request' | 'Answer Dispute' | 'Scoring Review'>('Answer Dispute');
  const [disputeDesc, setDisputeDesc] = useState('');

  const currentRoundMeta = ROUNDS_META.find((r) => r.number === state.currentRound)!;
  const judgeStudent = state.students.find((s) => s.id === state.chiefJudgeId);

  const adjustRoundScore = (teamId: TeamId, delta: number) => {
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const current = next.teams[teamId].roundScores[next.currentRound] || 0;
      const updated = Math.max(0, Math.min(currentRoundMeta.maxPoints, current + delta));
      const actualDelta = updated - current;
      if (actualDelta === 0) return prev;
      next.teams[teamId].roundScores[next.currentRound] = updated;
      next.auditLog.unshift({
        id: `aud_${Date.now()}`,
        timestamp: new Date().toLocaleTimeString(),
        actor: 'Chief Judge',
        teamId,
        round: next.currentRound,
        delta: actualDelta,
        reason: `Chief Judge score review in Round ${next.currentRound}`,
      });
      return next;
    });
  };

  const fileDispute = () => {
    if (!disputeDesc.trim()) return;
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      next.disputes.unshift({
        id: `disp_${Date.now()}`,
        timestamp: new Date().toLocaleTimeString(),
        round: next.currentRound,
        teamId: disputeTeam,
        type: disputeType,
        description: disputeDesc.trim(),
        status: 'Open',
      });
      return next;
    });
    setDisputeDesc('');
  };

  return (
    <section className="rounded-2xl border border-[#C7B8EE] bg-white p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E1D6] pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#432A82]">
            <ShieldCheck className="w-4 h-4" /> Chief Judge Interface ·{' '}
            {judgeStudent ? getStudentDisplayName(judgeStudent) : 'Chief Judge'}
          </div>
          <h2 className="font-display text-2xl font-bold text-[#121E36] mt-1">
            Round {state.currentRound}: {currentRoundMeta.title}
          </h2>
          <p className="text-xs text-[#4A5873]">
            Chief Judge can verify answer keys, control timer pause/resume, adjust round scores within limits, and escalate disputes to the Teacher. Teacher settings and MYP grading remain restricted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {state.roundPhase === 'RULES_BRIEFING' && (
            <button
              type="button"
              onClick={() => {
                onUpdateState((p) => ({
                  ...p,
                  tournamentStarted: true,
                  rulesAcknowledged: true,
                  roundPhase: 'ACTIVE_QUESTION',
                  activeSubStep: 1,
                  timerRunning: true,
                }));
                onGoToTournament?.();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#26890C] text-white text-xs font-semibold cursor-pointer"
            >
              <Play className="w-4 h-4" /> Start Round &amp; Reveal Q1
            </button>
          )}
          {onGoToTournament && state.roundPhase !== 'RULES_BRIEFING' && (
            <button
              type="button"
              onClick={onGoToTournament}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#46178F] text-white text-xs font-semibold cursor-pointer"
            >
              Open Live Stage
            </button>
          )}
          <button
            type="button"
            onClick={() => onUpdateState((p) => ({ ...p, timerRunning: !p.timerRunning }))}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
          >
            {state.timerRunning ? (
              <>
                <Pause className="w-4 h-4" /> Pause Timer
              </>
            ) : (
              <>
                <Play className="w-4 h-4" /> Resume Timer
              </>
            )}
          </button>
        </div>
      </div>

      {/* Team Scoring Controls & Participation Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {TEAM_IDS.map((tid) => {
          const team = state.teams[tid];
          const score = team.roundScores[state.currentRound] || 0;
          return (
            <div
              key={tid}
              className="p-4 rounded-xl border space-y-3"
              style={{ backgroundColor: team.surfaceHex, borderColor: team.borderHex }}
            >
              <div className="flex items-center justify-between">
                <span className="font-display font-bold" style={{ color: team.textHex }}>
                  {team.name}
                </span>
                <span className="font-mono-tabular font-bold text-lg">
                  {score}/{currentRoundMeta.maxPoints}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => adjustRoundScore(tid, -1)}
                  className="px-3 py-1 rounded-lg bg-white border border-black/10 text-xs font-bold cursor-pointer"
                >
                  -1
                </button>
                <button
                  type="button"
                  onClick={() => adjustRoundScore(tid, 1)}
                  className="px-3 py-1 rounded-lg bg-white border border-black/10 text-xs font-bold cursor-pointer"
                >
                  +1
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Verified Answer Keys for Current Round */}
      <div className="p-5 rounded-xl bg-[#F3F1EA] border border-[#E4E1D6] space-y-3">
        <div className="font-display font-bold text-base text-[#121E36]">
          Verified Answer Keys — Round {state.currentRound}
        </div>
        {state.currentRound === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {state.round1.slice(0, 12).map((a) => {
              const s = state.students.find((x) => x.id === a.studentId);
              return (
                <div key={a.studentId} className="p-3 rounded-lg bg-white border border-[#E4E1D6]">
                  <div className="font-semibold">
                    {s ? getStudentDisplayName(s) : 'Student'} ({state.teams[a.teamId].name})
                  </div>
                  <div className="my-1">
                    <MathTex tex={a.problem.latexEquation} />
                  </div>
                  <div className="font-mono-tabular text-[#125439]">
                    Roots: {a.problem.roots.join(', ')} · Method: {a.topic}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {state.currentRound === 2 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {TEAM_IDS.map((tid) => {
              const r = state.round2[tid];
              return (
                <div key={tid} className="p-3 rounded-lg bg-white border border-[#E4E1D6]">
                  <div className="font-semibold">{state.teams[tid].name}</div>
                  <div>
                    Standard: <MathTex tex={r.problem.latexEquation} /> · a={r.problem.a}, b=
                    {r.problem.b}, c={r.problem.c} · Roots: {r.problem.roots.join(', ')}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {state.currentRound === 3 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {state.round3.slice(0, 6).map((c) => (
              <div key={c.id} className="p-3 rounded-lg bg-white border border-[#E4E1D6]">
                <div className="font-semibold">{c.errorType}</div>
                <div>{c.actualErrorDescription}</div>
              </div>
            ))}
          </div>
        )}
        {state.currentRound === 4 && (
          <div className="text-xs bg-white p-4 rounded-lg border border-[#E4E1D6] space-y-1">
            <div>
              <strong>Equation:</strong> <MathTex tex={state.round4.problem.latexEquation} />
            </div>
            <div>
              <strong>Roots:</strong> {state.round4.problem.roots.join(', ')} · Δ ={' '}
              {state.round4.problem.discriminant}
            </div>
          </div>
        )}
        {state.currentRound === 5 && (
          <div className="text-xs bg-white p-4 rounded-lg border border-[#E4E1D6] space-y-1">
            <div>
              <strong>Expected Prediction:</strong> {state.round5.prompt.expectedPredictionAnswer}
            </div>
            <div>
              <strong>General Rule:</strong> {state.round5.prompt.expectedGeneralRuleSummary}
            </div>
            <div>
              <strong>Proof:</strong> {state.round5.prompt.algebraicJustificationSummary}
            </div>
          </div>
        )}
        {state.currentRound === 6 && (
          <div className="text-xs bg-white p-4 rounded-lg border border-[#E4E1D6] space-y-1">
            <div>
              <strong>Unfamiliar k = {state.round6.prompt.unfamiliarK}:</strong>{' '}
              {state.round6.prompt.unfamiliarExpectedRoots.join(', ')}
            </div>
            <div>
              <strong>General Proof:</strong> {state.round6.prompt.justificationKey}
            </div>
          </div>
        )}
      </div>

      {/* Challenge Request / Dispute Reporting + Score Correction History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl border border-[#E4E1D6] space-y-3">
          <div className="inline-flex items-center gap-1.5 font-display font-bold text-base">
            <AlertCircle className="w-4 h-4 text-[#E05A47]" /> Escalate Mathematical Challenge or Dispute
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={disputeTeam}
              onChange={(e) => setDisputeTeam(e.target.value as TeamId)}
              className="px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs bg-white"
            >
              {TEAM_IDS.map((tid) => (
                <option key={tid} value={tid}>
                  {state.teams[tid].name}
                </option>
              ))}
            </select>
            <select
              value={disputeType}
              onChange={(e) =>
                setDisputeType(
                  e.target.value as 'Challenge Request' | 'Answer Dispute' | 'Scoring Review'
                )
              }
              className="px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs bg-white"
            >
              <option value="Answer Dispute">Answer Dispute</option>
              <option value="Challenge Request">Mathematical Challenge Request</option>
              <option value="Scoring Review">Scoring Review</option>
            </select>
          </div>
          <textarea
            rows={2}
            value={disputeDesc}
            onChange={(e) => setDisputeDesc(e.target.value)}
            placeholder="Describe equivalent form or scoring question for Teacher final ruling..."
            className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs"
          />
          <button
            type="button"
            onClick={fileDispute}
            className="px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
          >
            Submit to Teacher Queue
          </button>
        </div>

        <div className="p-5 rounded-xl border border-[#E4E1D6] space-y-2 max-h-64 overflow-y-auto">
          <div className="font-display font-bold text-base">Score Correction History</div>
          {state.auditLog.length === 0 ? (
            <p className="text-xs text-[#4A5873]">No manual score corrections logged yet.</p>
          ) : (
            state.auditLog.map((entry) => (
              <div key={entry.id} className="text-xs py-1.5 border-b border-[#E4E1D6] flex justify-between gap-2">
                <span>
                  <strong>{entry.actor}</strong> ({state.teams[entry.teamId].name} R{entry.round}):{' '}
                  {entry.reason}
                </span>
                <span className="font-mono-tabular font-bold">
                  {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
};
