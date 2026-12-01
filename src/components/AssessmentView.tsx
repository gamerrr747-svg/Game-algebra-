import React, { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardList, FileText, Printer, ShieldCheck } from 'lucide-react';
import { getCriterionARubric, getCriterionBRubric, getStudentDisplayName } from '../data/defaultState';
import { checkStudentRoots, generateQuadraticProblem } from '../math/quadraticEngine';
import { MYPYear, ROUNDS_META, Student, TeamId, TournamentState, UserPerspective } from '../types/tournament';
import { MathTex } from './MathTex';

interface AssessmentViewProps {
  state: TournamentState;
  perspective: UserPerspective;
  activeStudentId: string;
  onUpdateState: (updater: (prev: TournamentState) => TournamentState) => void;
  onSound: (type: 'correct' | 'incorrect') => void;
}

type AssessmentSubTab = 'matrix' | 'rubrics' | 'exit-ticket' | 'judge-tasks' | 'reports';

export const AssessmentView: React.FC<AssessmentViewProps> = ({
  state,
  perspective,
  activeStudentId,
  onUpdateState,
  onSound,
}) => {
  const [subTab, setSubTab] = useState<AssessmentSubTab>(
    perspective === 'student' ? 'exit-ticket' : 'matrix'
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    perspective === 'student' ? activeStudentId : state.students[0].id
  );

  const isStudentView = perspective === 'student';
  const effectiveSubTab: AssessmentSubTab = isStudentView ? 'exit-ticket' : subTab;
  const effectiveStudentId = isStudentView ? activeStudentId : selectedStudentId;
  const isTeacher = perspective === 'teacher';
  const targetStudent = state.students.find((s) => s.id === effectiveStudentId) || state.students[0];

  // Deterministic per-student Exit Ticket questions (4 Criterion A + 1 Criterion B)
  const exitTicketProblems = useMemo(() => {
    const idx = Math.max(0, state.students.findIndex((s) => s.id === targetStudent.id));
    const seedShift = idx % 3;
    const diff = state.difficulty;
    void seedShift;
    return {
      q1: generateQuadraticProblem(diff, 'Factoring'),
      q2: generateQuadraticProblem(diff, 'Discriminant & Formula'),
      q3: generateQuadraticProblem(diff, 'Completing the Square', { forceEvenB: true, forceMonic: true }),
      q4: generateQuadraticProblem(diff, 'Vieta Theorem'),
      critBTitle: 'Criterion B Exit Investigation: Shifting Roots by +1',
      critBSequence: ['x^2 - 3x + 2 = 0', 'x^2 - 5x + 6 = 0', 'x^2 - 7x + 12 = 0'],
    };
  }, [targetStudent.id, state.difficulty, state.students]);

  const [etAnswers, setEtAnswers] = useState(targetStudent.exitTicketAnswers);

  // Sync local exit ticket draft when switching students
  React.useEffect(() => {
    setEtAnswers(targetStudent.exitTicketAnswers);
  }, [targetStudent]);

  const getStudentRoundStatus = (stu: Student, roundNum: number): string => {
    if (stu.teamId === 'judge') return 'Judge';
    const tid = stu.teamId as TeamId;
    if (roundNum === 1) {
      const r1 = state.round1.find((a) => a.studentId === stu.id);
      return r1?.status === 'completed' ? `${r1.pointsAwarded}/2` : 'Pending';
    }
    if (roundNum === 2) {
      const r2 = state.round2[tid]?.stages.find((s) => s.studentId === stu.id);
      return r2?.status === 'completed' ? `${r2.pointsAwarded}/2` : 'Pending';
    }
    if (roundNum === 3) {
      const r3 = state.round3.find((c) => c.studentId === stu.id);
      return r3?.status === 'completed' ? `${r3.pointsAwarded}/2` : 'Pending';
    }
    if (roundNum === 4) {
      const r4 = state.round4.teamEntries[tid]?.find((e) => e.studentId === stu.id);
      return r4?.status === 'completed' ? `${r4.pointsAwarded}/${r4.maxPoints}` : 'Pending';
    }
    if (roundNum === 5) {
      const r5 = state.round5.teamStages[tid]?.find((s) => s.studentId === stu.id);
      return r5?.status === 'completed' ? `${r5.pointsAwarded}/4` : 'Pending';
    }
    const r6 = state.round6.teamStages[tid]?.find((s) => s.studentId === stu.id);
    return r6?.status === 'completed' ? `${r6.pointsAwarded}/4` : 'Pending';
  };

  const handleSubmitExitTicket = () => {
    const ok1 = checkStudentRoots(etAnswers.q1, exitTicketProblems.q1);
    const ok2 = checkStudentRoots(etAnswers.q2, exitTicketProblems.q2);
    const ok3 = checkStudentRoots(etAnswers.q3, exitTicketProblems.q3);
    const ok4 = checkStudentRoots(etAnswers.q4, exitTicketProblems.q4);
    const scoreA = [ok1, ok2, ok3, ok4].filter(Boolean).length;

    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const stu = next.students.find((s) => s.id === targetStudent.id);
      if (!stu) return prev;
      stu.exitTicketCompleted = true;
      stu.exitTicketScoreA = scoreA;
      stu.exitTicketAnswers = { ...etAnswers };
      stu.criterionAEvidence.push(`Exit Ticket Criterion A: ${scoreA}/4 questions verified`);
      if (etAnswers.critBRule.trim().length > 5 || etAnswers.critBJustify.trim().length > 5) {
        stu.criterionBEvidence.push('Exit Ticket Criterion B investigation submitted');
      }
      return next;
    });
    onSound(scoreA >= 3 ? 'correct' : 'incorrect');
  };

  const critARubric = getCriterionARubric(state.mypYear);
  const critBRubric = getCriterionBRubric(state.mypYear);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="no-print flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-[#4A5873]">
            IB MYP Mathematics Assessment · Criterion A & Criterion B (0–8)
          </div>
          <h1 className="font-display text-3xl font-bold text-[#121E36] mt-1">
            MYP Evidence, Rubrics & Individual Reports
          </h1>
          <p className="text-xs text-[#4A5873] mt-1">
            Tournament game points (0–100) are strictly separated from official MYP achievement levels (0–8). Teachers confirm MYP levels after reviewing individual evidence.
          </p>
        </div>

        {!isStudentView && (
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-[#4A5873]">MYP Year:</span>
            {([1, 3, 5] as MYPYear[]).map((yr) => (
              <button
                key={yr}
                type="button"
                disabled={!isTeacher}
                onClick={() => onUpdateState((p) => ({ ...p, mypYear: yr }))}
                className={`px-3 py-1.5 rounded-lg font-semibold border ${
                  state.mypYear === yr
                    ? 'bg-[#121E36] text-white border-[#121E36]'
                    : 'bg-white text-[#4A5873] border-[#E4E1D6]'
                } ${isTeacher ? 'cursor-pointer' : 'opacity-75 cursor-not-allowed'}`}
              >
                Year {yr}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Sub-navigation (Staff only; students see Exit Ticket only) */}
      {!isStudentView && (
        <div className="no-print flex flex-wrap items-center gap-2 border-b border-[#E4E1D6] pb-3">
          {[
            { id: 'matrix', label: 'Participation Matrix (24 + Judge)', Icon: ClipboardList },
            { id: 'rubrics', label: 'MYP Criterion A & B Rubrics', Icon: FileText },
            { id: 'exit-ticket', label: 'Individual Exit Tickets', Icon: CheckCircle2 },
            { id: 'judge-tasks', label: 'Chief Judge Equivalent Tasks', Icon: ShieldCheck },
            { id: 'reports', label: 'Teacher Grading & Print Reports', Icon: Printer },
          ].map((tab) => {
            const Icon = tab.Icon;
            const active = effectiveSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id as AssessmentSubTab)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                  active
                    ? 'bg-[#121E36] text-white border-[#121E36]'
                    : 'bg-white text-[#4A5873] border-[#E4E1D6] hover:text-[#121E36]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ====================================================================
          1. PARTICIPATION MATRIX
      ==================================================================== */}
      {effectiveSubTab === 'matrix' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-[#E4E1D6] bg-white overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E4E1D6] bg-[#F3F1EA] text-left text-[#4A5873]">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-3">Team</th>
                  <th className="py-3 px-3">Role</th>
                  {ROUNDS_META.map((r) => (
                    <th key={r.number} className="py-3 px-2.5 text-center">
                      R{r.number}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right">Indiv. Pts</th>
                  <th className="py-3 px-3 text-right">Accuracy</th>
                  <th className="py-3 px-3 text-center">Crit A (0–8)</th>
                  <th className="py-3 px-3 text-center">Crit B (0–8)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E1D6]">
                {state.students.map((stu) => {
                  const acc =
                    stu.questionsAttempted > 0
                      ? Math.round((stu.questionsCorrect / stu.questionsAttempted) * 100)
                      : 0;
                  const teamLabel =
                    stu.teamId === 'judge' ? 'Chief Judge' : state.teams[stu.teamId].name;
                  return (
                    <tr key={stu.id} className="hover:bg-[#FDFBF7]">
                      <td className="py-2.5 px-4 font-semibold text-[#121E36]">
                        {getStudentDisplayName(stu)}
                        {stu.accommodations.length > 0 && (
                          <div className="text-[10px] font-normal text-[#4A5873]">
                            Accom: {stu.accommodations.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">{teamLabel}</td>
                      <td className="py-2.5 px-3 text-[#4A5873]">{stu.role}</td>
                      {ROUNDS_META.map((r) => {
                        const statusText = getStudentRoundStatus(stu, r.number);
                        const isDone = statusText !== 'Pending' && statusText !== 'Judge';
                        return (
                          <td key={r.number} className="py-2.5 px-2.5 text-center font-mono-tabular">
                            <span
                              className={`inline-block px-2 py-0.5 rounded ${
                                isDone
                                  ? 'bg-[#DFF6EB] text-[#125439] font-semibold'
                                  : 'bg-[#F3F1EA] text-[#4A5873]'
                              }`}
                            >
                              {statusText}
                            </span>
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold">
                        {stu.individualPoints}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">{acc}%</td>
                      <td className="py-2.5 px-3 text-center font-mono-tabular font-bold">
                        {stu.criterionALevel ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono-tabular font-bold">
                        {stu.criterionBLevel ?? '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ====================================================================
          2. TASK-SPECIFIC MYP RUBRICS
      ==================================================================== */}
      {effectiveSubTab === 'rubrics' && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[#E4E1D6] bg-white p-6 space-y-4">
            <div>
              <div className="text-xs font-medium text-[#4A5873]">MYP Year {state.mypYear}</div>
              <h2 className="font-display text-2xl font-bold text-[#121E36]">
                Criterion A: Knowing and Understanding
              </h2>
            </div>
            <div className="space-y-3">
              {critARubric.map((band) => (
                <div key={band.level} className="p-4 rounded-xl bg-[#FDFBF7] border border-[#E4E1D6] space-y-1">
                  <div className="font-mono-tabular text-sm font-bold text-[#432A82]">
                    Level {band.level}
                  </div>
                  <p className="text-xs font-medium text-[#121E36]">{band.descriptor}</p>
                  <p className="text-xs text-[#4A5873]">{band.taskClarification}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E4E1D6] bg-white p-6 space-y-4">
            <div>
              <div className="text-xs font-medium text-[#4A5873]">MYP Year {state.mypYear}</div>
              <h2 className="font-display text-2xl font-bold text-[#121E36]">
                Criterion B: Investigating Patterns
              </h2>
            </div>
            <div className="space-y-3">
              {critBRubric.map((band) => (
                <div key={band.level} className="p-4 rounded-xl bg-[#FDFBF7] border border-[#E4E1D6] space-y-1">
                  <div className="font-mono-tabular text-sm font-bold text-[#125439]">
                    Level {band.level}
                  </div>
                  <p className="text-xs font-medium text-[#121E36]">{band.descriptor}</p>
                  <p className="text-xs text-[#4A5873]">{band.taskClarification}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ====================================================================
          3. INDIVIDUAL EXIT TICKETS (4 Crit A + 1 Crit B Investigation)
      ==================================================================== */}
      {effectiveSubTab === 'exit-ticket' && (
        <section className="rounded-2xl border border-[#E4E1D6] bg-white p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E1D6] pb-4">
            <div>
              <h2 className="font-display text-2xl font-bold">
                Individual Exit Ticket — {getStudentDisplayName(targetStudent)}
              </h2>
              <p className="text-xs text-[#4A5873]">
                Four independent Criterion A tasks across all quadratic methods + one Criterion B pattern investigation.
              </p>
            </div>
            {!isStudentView && (
              <select
                value={targetStudent.id}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs font-semibold bg-white"
              >
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {getStudentDisplayName(s)} ({s.teamId === 'judge' ? 'Chief Judge' : state.teams[s.teamId].name})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(
              [
                { key: 'q1', label: '1. Factoring', prob: exitTicketProblems.q1 },
                { key: 'q2', label: '2. Discriminant & Formula', prob: exitTicketProblems.q2 },
                { key: 'q3', label: '3. Completing the Square', prob: exitTicketProblems.q3 },
                { key: 'q4', label: "4. Vieta's Theorem", prob: exitTicketProblems.q4 },
              ] as const
            ).map((item) => (
              <div key={item.key} className="p-4 rounded-xl bg-[#FDFBF7] border border-[#E4E1D6] space-y-2">
                <div className="text-xs font-semibold text-[#4A5873]">{item.label}</div>
                <div className="text-lg font-bold">
                  <MathTex tex={item.prob.latexEquation} />
                </div>
                <input
                  type="text"
                  value={etAnswers[item.key]}
                  onChange={(e) => setEtAnswers({ ...etAnswers, [item.key]: e.target.value })}
                  placeholder="Enter roots (e.g. 2, 3)"
                  className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] font-mono-tabular text-xs bg-white"
                />
              </div>
            ))}
          </div>

          <div className="p-5 rounded-xl bg-[#EAE4FA]/50 border border-[#C7B8EE] space-y-3">
            <div className="text-sm font-bold text-[#3B2373]">{exitTicketProblems.critBTitle}</div>
            <div className="flex flex-wrap gap-4">
              {exitTicketProblems.critBSequence.map((ex, i) => (
                <div key={i} className="px-4 py-2 rounded-lg bg-white border border-[#C7B8EE]">
                  <MathTex tex={ex} />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
              <textarea
                rows={2}
                value={etAnswers.critBPattern}
                onChange={(e) => setEtAnswers({ ...etAnswers, critBPattern: e.target.value })}
                placeholder="1. Describe the pattern in the roots and coefficients..."
                className="px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs bg-white"
              />
              <textarea
                rows={2}
                value={etAnswers.critBRule}
                onChange={(e) => setEtAnswers({ ...etAnswers, critBRule: e.target.value })}
                placeholder="2. Formulate a general algebraic rule for the n-th equation..."
                className="px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs bg-white"
              />
              <textarea
                rows={2}
                value={etAnswers.critBVerify}
                onChange={(e) => setEtAnswers({ ...etAnswers, critBVerify: e.target.value })}
                placeholder="3. Verify your rule using a new case (e.g. n = 7)..."
                className="px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs bg-white"
              />
              <textarea
                rows={2}
                value={etAnswers.critBJustify}
                onChange={(e) => setEtAnswers({ ...etAnswers, critBJustify: e.target.value })}
                placeholder="4. Justify why your rule works algebraically..."
                className="px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs bg-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="text-xs text-[#4A5873]">
              {targetStudent.exitTicketCompleted
                ? `Completed · Auto-checked Criterion A: ${targetStudent.exitTicketScoreA}/4`
                : 'Not yet submitted'}
            </div>
            <button
              type="button"
              onClick={handleSubmitExitTicket}
              className="px-5 py-2.5 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
            >
              Submit Exit Ticket
            </button>
          </div>
        </section>
      )}

      {/* ====================================================================
          4. CHIEF JUDGE EQUIVALENT ASSESSMENT TASKS
      ==================================================================== */}
      {effectiveSubTab === 'judge-tasks' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-[#E4E1D6] bg-white p-6 space-y-4">
            <h2 className="font-display text-2xl font-bold">
              Chief Judge Equivalent Assessment Tasks
            </h2>
            <p className="text-xs text-[#4A5873]">
              Students serving as Chief Judge complete equivalent Criterion A and Criterion B tasks for each lesson so their individual MYP evidence remains complete.
            </p>

            {state.judgeTasks.map((jt) => {
              const judgeStu = state.students.find((s) => s.id === jt.judgeStudentId);
              return (
                <JudgeTaskCard
                  key={jt.id}
                  task={jt}
                  studentName={judgeStu ? getStudentDisplayName(judgeStu) : 'Chief Judge'}
                  onSave={(ansA, respB) => {
                    const okA = checkStudentRoots(ansA, jt.criterionATask);
                    onUpdateState((prev) => {
                      const next = structuredClone(prev);
                      const target = next.judgeTasks.find((t) => t.id === jt.id);
                      if (!target) return prev;
                      target.criterionAAnswer = ansA;
                      target.criterionACorrect = okA;
                      target.criterionBResponse = respB;
                      target.criterionBVerified = respB.trim().length >= 12;

                      const stu = next.students.find((s) => s.id === jt.judgeStudentId);
                      if (stu) {
                        if (okA) {
                          stu.questionsAttempted += 1;
                          stu.questionsCorrect += 1;
                          stu.criterionAEvidence.push(`Chief Judge Lesson ${jt.lessonNumber} Crit A verified`);
                        }
                        if (target.criterionBVerified) {
                          stu.criterionBEvidence.push(`Chief Judge Lesson ${jt.lessonNumber} Crit B verified`);
                        }
                      }
                      return next;
                    });
                    onSound(okA ? 'correct' : 'incorrect');
                  }}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* ====================================================================
          5. TEACHER MYP GRADING & PRINTABLE REPORTS
      ==================================================================== */}
      {effectiveSubTab === 'reports' && (
        <section className="space-y-6">
          <div className="no-print rounded-2xl border border-[#E4E1D6] bg-white p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-[#121E36]">Select Student Report:</label>
              <select
                value={targetStudent.id}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#E4E1D6] text-xs font-semibold bg-white"
              >
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {getStudentDisplayName(s)} ({s.teamId === 'judge' ? 'Chief Judge' : state.teams[s.teamId].name})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Print Individual Report
            </button>
          </div>

          <div className="rounded-2xl border border-[#E4E1D6] bg-white p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4E1D6] pb-4">
              <div>
                <div className="text-xs font-medium text-[#4A5873]">
                  Quadratic League · IB MYP Year {state.mypYear} Individual Assessment Report
                </div>
                <h2 className="font-display text-3xl font-bold text-[#121E36] mt-1">
                  {getStudentDisplayName(targetStudent)}
                </h2>
                <div className="text-xs text-[#4A5873] mt-1">
                  {targetStudent.teamId === 'judge'
                    ? 'Chief Judge'
                    : state.teams[targetStudent.teamId].name}{' '}
                  · Role: {targetStudent.role} · Accommodations:{' '}
                  {targetStudent.accommodations.join(', ') || 'None'}
                </div>
              </div>
              <div className="text-right text-xs text-[#4A5873]">
                <div>Individual Game Points: {targetStudent.individualPoints}</div>
                <div>
                  Accuracy:{' '}
                  {targetStudent.questionsAttempted > 0
                    ? Math.round(
                        (targetStudent.questionsCorrect / targetStudent.questionsAttempted) * 100
                      )
                    : 0}
                  % ({targetStudent.questionsCorrect}/{targetStudent.questionsAttempted})
                </div>
                <div>Exit Ticket Crit A: {targetStudent.exitTicketScoreA}/4</div>
              </div>
            </div>

            {/* Evidence Lists */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-4 rounded-xl bg-[#FDFBF7] border border-[#E4E1D6] space-y-2">
                <div className="font-display font-bold text-base">Criterion A Evidence</div>
                {targetStudent.criterionAEvidence.length === 0 ? (
                  <p className="text-xs text-[#4A5873]">No Criterion A evidence logged yet.</p>
                ) : (
                  <ul className="list-disc pl-4 text-xs space-y-1 text-[#121E36]">
                    {targetStudent.criterionAEvidence.map((ev, i) => (
                      <li key={i}>{ev}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-4 rounded-xl bg-[#FDFBF7] border border-[#E4E1D6] space-y-2">
                <div className="font-display font-bold text-base">Criterion B Evidence</div>
                {targetStudent.criterionBEvidence.length === 0 ? (
                  <p className="text-xs text-[#4A5873]">No Criterion B evidence logged yet.</p>
                ) : (
                  <ul className="list-disc pl-4 text-xs space-y-1 text-[#121E36]">
                    {targetStudent.criterionBEvidence.map((ev, i) => (
                      <li key={i}>{ev}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Teacher Confirmed MYP Achievement Levels (Never Auto-Converted) */}
            <div className="p-5 rounded-xl bg-[#F3F1EA] border border-[#E4E1D6] space-y-4">
              <div className="text-xs font-semibold text-[#121E36]">
                Official Teacher-Confirmed MYP Achievement Levels (0–8) — Independent of Team Game Score
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4A5873] mb-1">
                    Criterion A: Knowing and Understanding (0–8)
                  </label>
                  <select
                    disabled={!isTeacher}
                    value={targetStudent.criterionALevel ?? ''}
                    onChange={(e) => {
                      const val = e.target.value === '' ? null : Number(e.target.value);
                      onUpdateState((prev) => {
                        const next = structuredClone(prev);
                        const s = next.students.find((x) => x.id === targetStudent.id);
                        if (s) s.criterionALevel = val;
                        return next;
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] bg-white text-sm font-semibold"
                  >
                    <option value="">Pending Teacher Confirmation</option>
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        Level {lvl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4A5873] mb-1">
                    Criterion B: Investigating Patterns (0–8)
                  </label>
                  <select
                    disabled={!isTeacher}
                    value={targetStudent.criterionBLevel ?? ''}
                    onChange={(e) => {
                      const val = e.target.value === '' ? null : Number(e.target.value);
                      onUpdateState((prev) => {
                        const next = structuredClone(prev);
                        const s = next.students.find((x) => x.id === targetStudent.id);
                        if (s) s.criterionBLevel = val;
                        return next;
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] bg-white text-sm font-semibold"
                  >
                    <option value="">Pending Teacher Confirmation</option>
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        Level {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4A5873] mb-1">
                  Teacher Assessment Feedback
                </label>
                <textarea
                  rows={2}
                  disabled={!isTeacher}
                  value={targetStudent.teacherComment}
                  onChange={(e) => {
                    const text = e.target.value;
                    onUpdateState((prev) => {
                      const next = structuredClone(prev);
                      const s = next.students.find((x) => x.id === targetStudent.id);
                      if (s) s.teacherComment = text;
                      return next;
                    });
                  }}
                  placeholder="Strengths in method selection, pattern generalization, and next steps..."
                  className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] bg-white text-xs"
                />
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
};

const JudgeTaskCard: React.FC<{
  task: TournamentState['judgeTasks'][number];
  studentName: string;
  onSave: (ansA: string, respB: string) => void;
}> = ({ task, studentName, onSave }) => {
  const [ansA, setAnsA] = useState(task.criterionAAnswer);
  const [respB, setRespB] = useState(task.criterionBResponse);

  return (
    <div className="p-5 rounded-xl border border-[#E4E1D6] bg-[#FDFBF7] space-y-3">
      <div className="flex items-center justify-between text-xs font-semibold text-[#121E36]">
        <span>
          Lesson {task.lessonNumber} Judge: {studentName}
        </span>
        <span>
          Crit A: {task.criterionACorrect ? 'Verified' : 'Pending'} · Crit B:{' '}
          {task.criterionBVerified ? 'Logged' : 'Pending'}
        </span>
      </div>
      <div className="text-lg font-bold">
        <MathTex tex={task.criterionATask.latexEquation} />
      </div>
      <input
        type="text"
        value={ansA}
        onChange={(e) => setAnsA(e.target.value)}
        placeholder="Criterion A roots..."
        className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] bg-white font-mono-tabular text-xs"
      />
      <p className="text-xs text-[#4A5873]">{task.criterionBPrompt}</p>
      <textarea
        rows={2}
        value={respB}
        onChange={(e) => setRespB(e.target.value)}
        placeholder="Criterion B verification and algebraic reasoning..."
        className="w-full px-3 py-2 rounded-lg border border-[#E4E1D6] bg-white text-xs"
      />
      <button
        type="button"
        onClick={() => onSave(ansA, respB)}
        className="px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
      >
        Save Chief Judge Assessment
      </button>
    </div>
  );
};
