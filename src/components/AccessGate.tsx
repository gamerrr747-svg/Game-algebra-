import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Radio, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { TeamId, TournamentState } from '../types/tournament';
import { getStudentDisplayName } from '../data/defaultState';

interface AccessGateProps {
  state: TournamentState;
  serverOffline: boolean;
  onAuthenticatedStaff: (role: 'teacher' | 'judge', token: string) => void;
  onJoinStudentRoom: (studentId: string) => void;
  onEnterOfflineProjector: () => void;
  roomError: string | null;
}

interface ClassroomSummary {
  hostConnected: boolean;
  connectedCount: number;
  claimedSeatIds: string[];
  teamNames: Record<TeamId, string> | null;
  studentNames: Record<string, string> | null;
}

const TEAM_ORDER: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];

const GROUP_STYLE: Record<TeamId, { shape: string; bg: string; activeBg: string; border: string; text: string }> = {
  alpha: {
    shape: '▲',
    bg: '#EAE4FA',
    activeBg: '#46178F',
    border: '#7C5CBF',
    text: '#2E1163',
  },
  beta: {
    shape: '◆',
    bg: '#DFF6EB',
    activeBg: '#26890C',
    border: '#2FA877',
    text: '#104D33',
  },
  gamma: {
    shape: '●',
    bg: '#FEF5D4',
    activeBg: '#C98A00',
    border: '#D4A017',
    text: '#5C4000',
  },
  delta: {
    shape: '■',
    bg: '#FDE4E1',
    activeBg: '#E21B3C',
    border: '#E05A47',
    text: '#751423',
  },
};

export const AccessGate: React.FC<AccessGateProps> = ({
  state,
  serverOffline,
  onAuthenticatedStaff,
  onJoinStudentRoom,
  onEnterOfflineProjector,
  roomError,
}) => {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [hasJudgeCode, setHasJudgeCode] = useState<boolean>(true);
  const [setupTeacherCode, setSetupTeacherCode] = useState('');
  const [setupJudgeCode, setSetupJudgeCode] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingStaff, setSubmittingStaff] = useState(false);

  // Student join state (no code required: choose Group + Student Number 1..6)
  const [selectedTeam, setSelectedTeam] = useState<TeamId>('alpha');
  const [selectedSeatIdx, setSelectedSeatIdx] = useState<number>(0);
  const [classroomInfo, setClassroomInfo] = useState<ClassroomSummary | null>(null);

  const loadStatus = useCallback(() => {
    fetch('/api/auth/status')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        setNeedsSetup(Boolean(data.needsSetup));
        setHasJudgeCode(Boolean(data.hasJudgeCode));
      })
      .catch(() => {
        setNeedsSetup(null);
      });

    fetch('/api/classroom')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setClassroomInfo(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleStaffSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmittingStaff(true);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teacherCode: setupTeacherCode, judgeCode: setupJudgeCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Could not configure codes.');
      } else {
        onAuthenticatedStaff(data.role, data.token);
      }
    } catch {
      setAuthError('Server unavailable. You can still use Offline Projector Mode.');
    } finally {
      setSubmittingStaff(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmittingStaff(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: staffCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Invalid access code.');
      } else {
        onAuthenticatedStaff(data.role, data.token);
      }
    } catch {
      setAuthError('Server unavailable. You can still use Offline Projector Mode.');
    } finally {
      setSubmittingStaff(false);
    }
  };

  const selectedStudentId = `stu_${selectedTeam}_${selectedSeatIdx + 1}`;
  const teamMembers = state.students
    .filter((s) => s.teamId === selectedTeam)
    .sort((a, b) => a.seatIndex - b.seatIndex);

  const getGroupDisplayName = (tid: TeamId) =>
    classroomInfo?.teamNames?.[tid] || state.teams[tid].name;

  const getSeatLabel = (studentId: string, idx: number) => {
    const liveName = classroomInfo?.studentNames?.[studentId];
    if (liveName) return liveName;
    const localStu = teamMembers[idx];
    return localStu ? getStudentDisplayName(localStu) : `Student ${idx + 1}`;
  };

  const isSelectedSeatClaimed = classroomInfo?.claimedSeatIds?.includes(selectedStudentId) ?? false;

  return (
    <div className="min-h-screen bg-[#25094D] text-white flex flex-col justify-center px-4 py-10">
      <div className="max-w-5xl w-full mx-auto space-y-8">
        {/* Championship Title */}
        <div className="text-center space-y-2">
          <div className="text-xs font-semibold tracking-wider text-[#FEF5D4]">
            GRADE 8 IB MYP MATHEMATICS · CHAMPIONSHIP PORTAL
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-balance">
            Quadratic League
          </h1>
          <p className="text-sm text-white/80 max-w-xl mx-auto">
            Teachers and Chief Judges enter with their staff code. Students simply select their Group and Student Number (1–6) to join the live session.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* INTERFACE 1: TEACHER / CHIEF JUDGE CODE */}
          <div className="rounded-3xl bg-white text-[#121E36] p-7 border-2 border-[#C7B8EE] flex flex-col justify-between gap-6 shadow-xl">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#46178F]">
                <ShieldCheck className="w-4 h-4" /> INTERFACE 1 · TEACHER &amp; CHIEF JUDGE
              </div>
              <h2 className="font-display text-2xl font-bold">Host &amp; Answer Keys</h2>
              <p className="text-xs text-[#4A5873]">
                Full access to edit group and student names, view all questions &amp; step-by-step solutions, control timers, and launch questions for students.
              </p>

              {needsSetup === true ? (
                <form onSubmit={handleStaffSetup} className="space-y-3 pt-2">
                  <div className="p-3 rounded-xl bg-[#EAE4FA] text-xs font-semibold text-[#2E1163]">
                    First-run setup: register your Teacher code and Chief Judge code so both roles can sign in.
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Teacher Code (min 4 characters)
                    </label>
                    <input
                      type={showCode ? 'text' : 'password'}
                      required
                      minLength={4}
                      value={setupTeacherCode}
                      onChange={(e) => setSetupTeacherCode(e.target.value)}
                      placeholder="Enter Teacher code..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4E1D6] font-mono-tabular text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Chief Judge Code (min 4 characters)
                    </label>
                    <input
                      type={showCode ? 'text' : 'password'}
                      required={!hasJudgeCode}
                      minLength={4}
                      value={setupJudgeCode}
                      onChange={(e) => setSetupJudgeCode(e.target.value)}
                      placeholder="Enter Chief Judge code..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4E1D6] font-mono-tabular text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCode((s) => !s)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A5873] hover:text-[#121E36] cursor-pointer"
                  >
                    {showCode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showCode ? 'Hide codes' : 'Show codes while typing'}
                  </button>
                  {authError && <p className="text-xs font-semibold text-[#E21B3C]">{authError}</p>}
                  <button
                    type="submit"
                    disabled={submittingStaff}
                    className="w-full py-3 rounded-xl bg-[#46178F] text-white font-display font-bold text-sm hover:bg-[#5B22B5] cursor-pointer"
                  >
                    Save Codes &amp; Enter Teacher Dashboard
                  </button>
                </form>
              ) : needsSetup === false ? (
                <form onSubmit={handleStaffLogin} className="space-y-3 pt-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Teacher or Chief Judge Access Code
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#4A5873] absolute left-3.5 top-3" />
                      <input
                        type={showCode ? 'text' : 'password'}
                        required
                        value={staffCode}
                        onChange={(e) => setStaffCode(e.target.value)}
                        placeholder="Enter Teacher or Judge code..."
                        className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[#E4E1D6] font-mono-tabular text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCode((s) => !s)}
                        aria-label={showCode ? 'Hide access code' : 'Show access code'}
                        className="absolute right-3 top-2.5 text-[#4A5873] hover:text-[#121E36] cursor-pointer"
                      >
                        {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  {!hasJudgeCode && (
                    <p className="text-[11px] font-medium text-[#C98A00]">
                      Chief Judge code is not set yet. Log in as Teacher to set the Judge code in Controls.
                    </p>
                  )}
                  {authError && <p className="text-xs font-semibold text-[#E21B3C]">{authError}</p>}
                  <button
                    type="submit"
                    disabled={submittingStaff}
                    className="w-full py-3 rounded-xl bg-[#46178F] text-white font-display font-bold text-sm hover:bg-[#5B22B5] cursor-pointer"
                  >
                    Unlock Teacher / Judge Interface
                  </button>
                </form>
              ) : (
                <div className="p-4 rounded-xl bg-[#F3F1EA] text-xs text-[#4A5873] flex items-center justify-between gap-2">
                  <span>
                    {serverOffline
                      ? 'Running without live backend server. Use Offline Projector Mode below.'
                      : 'Connecting to server...'}
                  </span>
                  <button
                    type="button"
                    onClick={loadStatus}
                    className="inline-flex items-center gap-1 font-semibold text-[#46178F] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Retry
                  </button>
                </div>
              )}
            </div>

            {serverOffline && (
              <button
                type="button"
                onClick={onEnterOfflineProjector}
                className="w-full py-2.5 rounded-xl border border-[#E4E1D6] text-xs font-semibold text-[#121E36] hover:bg-[#F3F1EA] cursor-pointer"
              >
                Open Offline Classroom Projector Mode
              </button>
            )}
          </div>

          {/* INTERFACE 2: STUDENT GROUP & NUMBER PICKER (NO CODE NEEDED) */}
          <div className="rounded-3xl bg-[#FDFBF7] text-[#121E36] p-7 border-2 border-[#2FA877] flex flex-col justify-between gap-6 shadow-xl">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#125439]">
                <Radio className="w-4 h-4" /> INTERFACE 2 · STUDENT LIVE MATCH
              </div>
              <h2 className="font-display text-2xl font-bold">Choose Group &amp; Student Number</h2>
              <p className="text-xs text-[#4A5873]">
                No room code needed. Pick your group and seat number to sync with the Teacher&apos;s screen. You can only choose or write your own answer.
              </p>

              {/* Step 1: Group Picker */}
              <div className="space-y-1.5">
                <div className="text-xs font-semibold">1. Select Your Group</div>
                <div className="grid grid-cols-2 gap-2.5">
                  {TEAM_ORDER.map((tid) => {
                    const st = GROUP_STYLE[tid];
                    const active = selectedTeam === tid;
                    return (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => setSelectedTeam(tid)}
                        className="px-3.5 py-2.5 rounded-xl border-2 text-left font-display font-bold text-sm transition-transform cursor-pointer flex items-center gap-2"
                        style={
                          active
                            ? { backgroundColor: st.activeBg, borderColor: st.activeBg, color: '#FFFFFF' }
                            : { backgroundColor: st.bg, borderColor: st.border, color: st.text }
                        }
                      >
                        <span className="text-base">{st.shape}</span>
                        <span className="truncate">{getGroupDisplayName(tid)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Student Number Picker (1..6) */}
              <div className="space-y-1.5">
                <div className="text-xs font-semibold">2. Select Your Student Number (1–6)</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[0, 1, 2, 3, 4, 5].map((idx) => {
                    const sid = `stu_${selectedTeam}_${idx + 1}`;
                    const claimed = classroomInfo?.claimedSeatIds?.includes(sid) ?? false;
                    const active = selectedSeatIdx === idx;
                    const seatLabel = getSeatLabel(sid, idx);
                    return (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => setSelectedSeatIdx(idx)}
                        className={`px-3 py-2 rounded-xl border-2 text-left text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#121E36] border-[#121E36] text-white font-bold'
                            : 'bg-white border-[#E4E1D6] text-[#121E36] hover:border-[#7C5CBF]'
                        }`}
                      >
                        <div className="font-mono-tabular font-bold">#{idx + 1}</div>
                        <div className="truncate opacity-90">
                          {seatLabel}
                          {claimed ? ' (In Use)' : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {isSelectedSeatClaimed && (
                <p className="text-xs font-semibold text-[#C98A00]">
                  Note: #{selectedSeatIdx + 1} is currently marked active on another device. Pick your own assigned seat number.
                </p>
              )}
              {roomError && <p className="text-xs font-semibold text-[#E21B3C]">{roomError}</p>}
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[11px] text-[#4A5873]">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Students stay synced to the Teacher&apos;s screen and cannot advance waves or open answer keys.</span>
              </div>
              <button
                type="button"
                disabled={serverOffline}
                onClick={() => onJoinStudentRoom(selectedStudentId)}
                className={`w-full py-3.5 rounded-xl font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer ${
                  serverOffline
                    ? 'bg-[#E4E1D6] text-[#4A5873] cursor-not-allowed'
                    : 'bg-[#26890C] text-white hover:bg-[#2FA877]'
                }`}
              >
                <Users className="w-4 h-4" /> Enter Live Student Match
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
