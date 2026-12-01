import React, { useEffect, useMemo } from 'react';
import confetti from 'canvas-confetti';
import { Award, Medal, Trophy } from 'lucide-react';
import { getStudentDisplayName } from '../data/defaultState';
import { ROUNDS_META, TeamId, TournamentState } from '../types/tournament';

interface LeaderboardViewProps {
  state: TournamentState;
}

const TEAM_IDS: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({ state }) => {
  useEffect(() => {
    if (state.tournamentCompleted) {
      confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
    }
  }, [state.tournamentCompleted]);

  // Tie-breaking hierarchy:
  // 1. Total Score (/100)
  // 2. Mathematical Accuracy %
  // 3. Participation Completeness (students who participated)
  // 4. Quality of Reasoning (Criterion B & explanations)
  // 5. Completion Time (earlier total timestamp wins)
  const rankedTeams = useMemo(() => {
    return TEAM_IDS.map((tid) => {
      const team = state.teams[tid];
      const members = state.students.filter((s) => s.teamId === tid);
      const totalScore = ROUNDS_META.reduce((sum, r) => sum + (team.roundScores[r.number] || 0), 0);
      const accuracyPct =
        team.totalTasksAttempted > 0
          ? Math.round((team.totalTasksCorrect / team.totalTasksAttempted) * 100)
          : 0;
      const participatingStudents = members.filter((m) => m.questionsAttempted > 0).length;
      const reasoningSum = members.reduce((sum, m) => sum + m.reasoningScore, 0);
      const timeSum = Object.values(team.completionTimestamps).reduce((a, b) => a + b, 0) || Number.MAX_SAFE_INTEGER;

      return {
        team,
        totalScore,
        accuracyPct,
        participatingStudents,
        reasoningSum,
        timeSum,
      };
    }).sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.accuracyPct !== a.accuracyPct) return b.accuracyPct - a.accuracyPct;
      if (b.participatingStudents !== a.participatingStudents)
        return b.participatingStudents - a.participatingStudents;
      if (b.reasoningSum !== a.reasoningSum) return b.reasoningSum - a.reasoningSum;
      return a.timeSum - b.timeSum;
    });
  }, [state]);

  // Compute 6 Tournament Awards from actual evidence
  const awards = useMemo(() => {
    const teamStudents = state.students.filter((s) => s.teamId !== 'judge');
    const byCritB = [...teamStudents].sort((a, b) => b.reasoningScore - a.reasoningScore)[0];
    const byExpl = [...teamStudents].sort(
      (a, b) => b.explanationCount + b.reasoningScore - (a.explanationCount + a.reasoningScore)
    )[0];

    // Best Error Detective from Round 3 scores
    const r3Best = [...state.round3].sort((a, b) => b.pointsAwarded - a.pointsAwarded)[0];
    const bestDetective = state.students.find((s) => s.id === r3Best?.studentId) || teamStudents[0];

    // Best Teamwork: team with highest participation + accuracy
    const bestTeamwork = [...rankedTeams].sort(
      (a, b) =>
        b.participatingStudents * 100 +
        b.accuracyPct -
        (a.participatingStudents * 100 + a.accuracyPct)
    )[0];

    // Most Improved Student: student with strong Criterion B / late round growth
    const mostImproved =
      [...teamStudents].sort(
        (a, b) => b.criterionBEvidence.length - a.criterionBEvidence.length || b.individualPoints - a.individualPoints
      )[0];

    const resolveName = (key: string, defaultLabel: string): string => {
      const overrideId = state.awardOverrides[key];
      if (!overrideId) return defaultLabel;
      const stu = state.students.find((s) => s.id === overrideId);
      if (stu) return getStudentDisplayName(stu);
      const tm = state.teams[overrideId as TeamId];
      return tm ? tm.name : defaultLabel;
    };

    return [
      {
        key: 'champion',
        title: 'Quadratic League Champion',
        recipient: resolveName('champion', rankedTeams[0].team.name),
        metric: `${rankedTeams[0].totalScore} / 100 game points · ${rankedTeams[0].accuracyPct}% accuracy`,
      },
      {
        key: 'investigator',
        title: 'Best Mathematical Investigator',
        recipient: resolveName('investigator', byCritB ? getStudentDisplayName(byCritB) : 'TBD'),
        metric: `Reasoning & Pattern Score: ${byCritB?.reasoningScore ?? 0}`,
      },
      {
        key: 'teamwork',
        title: 'Best Teamwork',
        recipient: resolveName('teamwork', bestTeamwork.team.name),
        metric: `${bestTeamwork.participatingStudents}/6 active members · ${bestTeamwork.accuracyPct}% accuracy`,
      },
      {
        key: 'detective',
        title: 'Best Error Detective',
        recipient: resolveName('detective', bestDetective ? getStudentDisplayName(bestDetective) : 'TBD'),
        metric: `Round 3 Audit: ${r3Best?.pointsAwarded ?? 0}/2 pts`,
      },
      {
        key: 'improved',
        title: 'Most Improved Student',
        recipient: resolveName('improved', mostImproved ? getStudentDisplayName(mostImproved) : 'TBD'),
        metric: `${mostImproved?.criterionBEvidence.length ?? 0} investigation milestones logged`,
      },
      {
        key: 'explanation',
        title: 'Best Mathematical Explanation',
        recipient: resolveName('explanation', byExpl ? getStudentDisplayName(byExpl) : 'TBD'),
        metric: `${byExpl?.explanationCount ?? 0} oral explanations delivered`,
      },
    ];
  }, [state, rankedTeams]);

  const formatRemaining = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-[#4A5873]">
            Live Standings · Round {state.currentRound} of 6 · Remaining Clock:{' '}
            <span className="font-mono-tabular font-semibold text-[#121E36]">
              {formatRemaining(state.timerSecondsRemaining)}
            </span>
          </div>
          <h1 className="font-display text-3xl font-bold text-[#121E36] mt-1">
            Tournament Leaderboard
          </h1>
          <p className="text-xs text-[#4A5873] mt-1">
            Tie-breakers resolve by accuracy %, participation completeness, reasoning quality, then completion time.
          </p>
        </div>

        {state.tournamentCompleted && (
          <button
            type="button"
            onClick={() => confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } })}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
          >
            <Trophy className="w-4 h-4" /> Celebrate Champions
          </button>
        )}
      </div>

      {/* Team Standings Table */}
      <div className="rounded-2xl border border-[#E4E1D6] bg-white overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-[#E4E1D6] bg-[#F3F1EA] text-left text-xs text-[#4A5873]">
              <th className="py-3.5 px-4">Pos</th>
              <th className="py-3.5 px-4">Team</th>
              {ROUNDS_META.map((r) => (
                <th key={r.number} className="py-3.5 px-3 text-right">
                  R{r.number} ({r.maxPoints})
                </th>
              ))}
              <th className="py-3.5 px-4 text-right">Total / 100</th>
              <th className="py-3.5 px-4 text-right">Active Students</th>
              <th className="py-3.5 px-4 text-right">Tasks Done</th>
              <th className="py-3.5 px-4 text-right">Accuracy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E1D6]">
            {rankedTeams.map((row, idx) => (
              <tr key={row.team.id} className="hover:bg-[#FDFBF7]">
                <td className="py-4 px-4 font-mono-tabular font-bold text-base">#{idx + 1}</td>
                <td className="py-4 px-4">
                  <div className="flex items-center gap-3">
                    <span
                      className="w-3.5 h-3.5 rounded-sm border"
                      style={{
                        backgroundColor: row.team.accentHex,
                        borderColor: row.team.borderHex,
                      }}
                    />
                    <div>
                      <div className="font-display font-bold text-[#121E36]">{row.team.name}</div>
                      <div className="text-xs text-[#4A5873]">{row.team.colorName}</div>
                    </div>
                  </div>
                </td>
                {ROUNDS_META.map((r) => (
                  <td key={r.number} className="py-4 px-3 text-right font-mono-tabular">
                    {row.team.roundScores[r.number] || 0}
                  </td>
                ))}
                <td className="py-4 px-4 text-right font-mono-tabular font-bold text-base text-[#121E36]">
                  {row.totalScore}
                </td>
                <td className="py-4 px-4 text-right font-mono-tabular">
                  {row.participatingStudents}/6
                </td>
                <td className="py-4 px-4 text-right font-mono-tabular">
                  {row.team.completedTasksCount}
                </td>
                <td className="py-4 px-4 text-right font-mono-tabular font-semibold">
                  {row.accuracyPct}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 6 Awards Grid */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#121E36]">Championship Awards</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {awards.map((aw) => (
            <div key={aw.key} className="rounded-2xl border border-[#E4E1D6] bg-white p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#4A5873]">
                {aw.key === 'champion' ? (
                  <Trophy className="w-4 h-4 text-[#D4A017]" />
                ) : aw.key === 'investigator' ? (
                  <Award className="w-4 h-4 text-[#7C5CBF]" />
                ) : (
                  <Medal className="w-4 h-4 text-[#2FA877]" />
                )}
                {aw.title}
              </div>
              <div className="font-display text-xl font-bold text-[#121E36]">{aw.recipient}</div>
              <div className="text-xs text-[#4A5873]">{aw.metric}</div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
};
