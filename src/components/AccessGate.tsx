import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { TeamId } from '../types/tournament';

interface ClassroomLobbySnapshot {
  hostConnected: boolean;
  claimedSeatIds: string[];
  teamNames: Record<TeamId, string>;
  studentNames: Record<string, string>;
}

interface AccessGateProps {
  portalMode: 'student' | 'host';
  onSwitchPortal: (mode: 'student' | 'host') => void;
  onAuthenticatedStaff: (role: 'teacher' | 'judge', token: string) => void;
  onJoinStudent: (studentId: string, studentName: string) => void;
  externalError?: string | null;
}

const TEAM_CONFIG: {
  id: TeamId;
  defaultName: string;
  shape: string;
  bgBold: string;
  bgCard: string;
  border: string;
  textDark: string;
}[] = [
  { id: 'alpha', defaultName: 'Discriminant', shape: '▲', bgBold: '#46178F', bgCard: '#EAE4FA', border: '#7C5CBF', textDark: '#2E1163' },
  { id: 'beta', defaultName: 'Factoring', shape: '◆', bgBold: '#26890C', bgCard: '#DFF6EB', border: '#2FA877', textDark: '#104D33' },
  { id: 'gamma', defaultName: 'Vieta', shape: '●', bgBold: '#C98A00', bgCard: '#FEF5D4', border: '#D4A017', textDark: '#5C4000' },
  { id: 'delta', defaultName: 'Complete the Square', shape: '■', bgBold: '#E21B3C', bgCard: '#FDE4E1', border: '#E05A47', textDark: '#751423' },
];

export const AccessGate: React.FC<AccessGateProps> = ({
  portalMode,
  onSwitchPortal,
  onAuthenticatedStaff,
  onJoinStudent,
  externalError,
}) => {
  const [selectedTeam, setSelectedTeam] = useState<TeamId>('alpha');
  const [selectedSeatNum, setSelectedSeatNum] = useState<number>(1);
  const [studentName, setStudentName] = useState('');
  const [studentError, setStudentError] = useState<string | null>(null);
  const [lobby, setLobby] = useState<ClassroomLobbySnapshot>({
    hostConnected: false,
    claimedSeatIds: [],
    teamNames: { alpha: 'Discriminant', beta: 'Factoring', gamma: 'Vieta', delta: 'Complete the Square' },
    studentNames: {},
  });

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [hasEnvTeacherCode, setHasEnvTeacherCode] = useState(false);
  const [hasJudgeCode, setHasJudgeCode] = useState(true);
  const [statusError, setStatusError] = useState(false);
  const [setupTeacherCode, setSetupTeacherCode] = useState('');
  const [setupJudgeCode, setSetupJudgeCode] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingStaff, setSubmittingStaff] = useState(false);

  const loadLobbyAndStatus = useCallback(async (attempt = 0): Promise<void> => {
    try {
      const [statusRes, classroomRes] = await Promise.all([
        fetch('/api/auth/status', { cache: 'no-store' }),
        fetch('/api/classroom', { cache: 'no-store' }),
      ]);
      if (!statusRes.ok) throw new Error('Status check failed');
      const statusData = await statusRes.json();
      setNeedsSetup(Boolean(statusData.needsSetup));
      setHasEnvTeacherCode(Boolean(statusData.hasEnvTeacherCode));
      setHasJudgeCode(Boolean(statusData.hasJudgeCode));
      setStatusError(false);
      setCheckingStatus(false);

      if (classroomRes.ok) {
        setLobby((await classroomRes.json()) as ClassroomLobbySnapshot);
      }
    } catch {
      if (attempt < 4) {
        window.setTimeout(() => void loadLobbyAndStatus(attempt + 1), 1000);
      } else {
        setStatusError(true);
        setCheckingStatus(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadLobbyAndStatus(0);
    if (portalMode !== 'student') return;
    const id = window.setInterval(() => {
      fetch('/api/classroom', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setLobby(d);
        })
        .catch(() => {});
    }, 5000);
    return () => window.clearInterval(id);
  }, [loadLobbyAndStatus, portalMode]);

  const handleStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setStudentError(null);
    const trimmed = studentName.trim();
    if (!trimmed) {
      setStudentError('Write your name first.');
      return;
    }
    const studentId = `stu_${selectedTeam}_${selectedSeatNum}`;
    if (lobby.claimedSeatIds.includes(studentId)) {
      setStudentError(`Seat #${selectedSeatNum} is already in use. Pick another number.`);
      return;
    }
    onJoinStudent(studentId, trimmed);
  };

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
      if (!res.ok) setAuthError(data.error || 'Could not save codes.');
      else onAuthenticatedStaff(data.role, data.token);
    } catch {
      setAuthError('Server busy. Please retry.');
    } finally {
      setSubmittingStaff(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmittingStaff(true);
    try {
      let res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: staffCode }),
      });
      if (res.status >= 500) {
        await new Promise((r) => setTimeout(r, 600));
        res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: staffCode }),
        });
      }
      const data = await res.json();
      if (!res.ok) {
        if (data.needsSetup) {
          setNeedsSetup(true);
        }
        setAuthError(data.error || 'Invalid access code.');
      } else {
        onAuthenticatedStaff(data.role, data.token);
      }
    } catch {
      setAuthError('Server unreachable. Please try again.');
    } finally {
      setSubmittingStaff(false);
    }
  };

  const activeTeamMeta = TEAM_CONFIG.find((t) => t.id === selectedTeam)!;
  const activeSeatId = `stu_${selectedTeam}_${selectedSeatNum}`;
  const isSelectedSeatTaken = lobby.claimedSeatIds.includes(activeSeatId);

  return (
    <div className="min-h-screen bg-[#25094D] text-white flex flex-col justify-center px-4 py-8">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="text-center space-y-1">
          <h1 className="font-display text-4xl font-bold">Quadratic League</h1>
          <p className="text-sm text-white/75">
            {portalMode === 'host'
              ? 'Teacher & Chief Judge Portal'
              : 'Student Live Match'}
          </p>
        </div>

        {portalMode === 'student' ? (
          <div className="rounded-3xl bg-white text-[#121E36] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-display text-xl font-bold">
                <Users className="w-5 h-5 text-[#26890C]" />
                <span>Join Group</span>
              </div>
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                  lobby.hostConnected ? 'bg-[#DFF6EB] text-[#104D33]' : 'bg-[#FEF5D4] text-[#5C4000]'
                }`}
              >
                {lobby.hostConnected ? 'Live' : 'Waiting for Teacher'}
              </span>
            </div>

            <form onSubmit={handleStudentSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {TEAM_CONFIG.map((team) => {
                  const isSelected = selectedTeam === team.id;
                  return (
                    <button
                      key={team.id}
                      type="button"
                      onClick={() => {
                        setSelectedTeam(team.id);
                        setStudentError(null);
                      }}
                      className={`p-3 rounded-2xl border-2 text-left font-display font-bold text-sm cursor-pointer transition-transform ${
                        isSelected ? 'scale-[1.01] ring-2 ring-[#121E36]' : 'opacity-90 hover:opacity-100'
                      }`}
                      style={{
                        backgroundColor: isSelected ? team.bgBold : team.bgCard,
                        borderColor: isSelected ? team.bgBold : team.border,
                        color: isSelected ? '#FFFFFF' : team.textDark,
                      }}
                    >
                      {team.shape} {lobby.teamNames[team.id] || team.defaultName}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-6 gap-2">
                {[1, 2, 3, 4, 5, 6].map((num) => {
                  const seatId = `stu_${selectedTeam}_${num}`;
                  const isTaken = lobby.claimedSeatIds.includes(seatId);
                  const isSelected = selectedSeatNum === num;
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => {
                        setSelectedSeatNum(num);
                        setStudentError(null);
                      }}
                      className={`py-2 rounded-xl border-2 font-display font-bold text-sm cursor-pointer ${
                        isSelected
                          ? 'text-white'
                          : isTaken
                          ? 'bg-[#F3F1EA] border-[#E4E1D6] text-[#4A5873]/50'
                          : 'bg-white border-[#E4E1D6] text-[#121E36]'
                      }`}
                      style={
                        isSelected
                          ? { backgroundColor: activeTeamMeta.bgBold, borderColor: activeTeamMeta.bgBold }
                          : undefined
                      }
                    >
                      #{num}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                required
                maxLength={40}
                value={studentName}
                onChange={(e) => {
                  setStudentName(e.target.value);
                  setStudentError(null);
                }}
                placeholder="Write your name..."
                className="w-full px-4 py-3 rounded-xl border-2 border-[#E4E1D6] focus:border-[#46178F] focus:outline-none text-sm font-semibold"
              />

              {(studentError || externalError) && (
                <p className="text-xs font-semibold text-[#E21B3C]">
                  {studentError || externalError}
                </p>
              )}

              <button
                type="submit"
                disabled={isSelectedSeatTaken}
                className="w-full py-3 rounded-xl font-display font-bold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: activeTeamMeta.bgBold }}
              >
                {isSelectedSeatTaken ? `Seat #${selectedSeatNum} In Use` : 'Join Match →'}
              </button>
            </form>
          </div>
        ) : (
          <div className="rounded-3xl bg-white text-[#121E36] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-display text-xl font-bold">
                <ShieldCheck className="w-5 h-5 text-[#46178F]" />
                <span>{needsSetup ? 'Create Teacher & Judge Codes' : 'Teacher / Judge Sign In'}</span>
              </div>
              {statusError && (
                <button
                  type="button"
                  onClick={() => {
                    setCheckingStatus(true);
                    void loadLobbyAndStatus(0);
                  }}
                  className="text-xs font-semibold text-[#46178F] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retry
                </button>
              )}
            </div>

            {checkingStatus ? (
              <div className="py-6 text-center text-sm text-[#4A5873]">Checking room status...</div>
            ) : needsSetup ? (
              <form onSubmit={handleStaffSetup} className="space-y-3">
                <p className="text-xs text-[#4A5873]">
                  No codes are set yet. Enter your Teacher code and Judge code (at least 4 characters each) to start.
                </p>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#121E36]">
                    Teacher Code (min 4 characters)
                  </label>
                  <div className="relative">
                    <input
                      type={showCode ? 'text' : 'password'}
                      required
                      minLength={4}
                      value={setupTeacherCode}
                      onChange={(e) => {
                        setSetupTeacherCode(e.target.value);
                        setAuthError(null);
                      }}
                      placeholder="e.g. 4+ characters"
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-[#E4E1D6] font-mono-tabular text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCode((s) => !s)}
                      aria-label={showCode ? 'Hide codes' : 'Show codes'}
                      className="absolute right-3 top-2.5 text-[#4A5873] cursor-pointer"
                    >
                      {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#121E36]">
                    Chief Judge Code (min 4 characters)
                  </label>
                  <input
                    type={showCode ? 'text' : 'password'}
                    required={!hasJudgeCode}
                    minLength={4}
                    value={setupJudgeCode}
                    onChange={(e) => {
                      setSetupJudgeCode(e.target.value);
                      setAuthError(null);
                    }}
                    placeholder="Must differ from Teacher code"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4E1D6] font-mono-tabular text-sm"
                  />
                </div>
                {authError && <p className="text-xs font-semibold text-[#E21B3C]">{authError}</p>}
                <button
                  type="submit"
                  disabled={submittingStaff}
                  className="w-full py-3 rounded-xl bg-[#46178F] text-white font-display font-bold text-sm hover:bg-[#5B22B5] cursor-pointer"
                >
                  {submittingStaff ? 'Saving...' : 'Save Codes & Start'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleStaffLogin} className="space-y-3">
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#4A5873] absolute left-3.5 top-3" />
                  <input
                    type={showCode ? 'text' : 'password'}
                    required
                    value={staffCode}
                    onChange={(e) => {
                      setStaffCode(e.target.value);
                      setAuthError(null);
                    }}
                    placeholder="Enter Teacher or Judge code..."
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[#E4E1D6] font-mono-tabular text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCode((s) => !s)}
                    aria-label={showCode ? 'Hide code' : 'Show code'}
                    className="absolute right-3 top-2.5 text-[#4A5873] cursor-pointer"
                  >
                    {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {authError && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#E21B3C]">{authError}</p>
                    <p className="text-[11px] text-[#4A5873]">
                      {hasEnvTeacherCode
                        ? 'Codes are case-sensitive and read from TEACHER_ACCESS_CODE / JUDGE_ACCESS_CODE in Settings → Secrets.'
                        : 'Codes are case-sensitive and must match what was created at setup (or configured in Secrets).'}
                    </p>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={submittingStaff}
                  className="w-full py-3 rounded-xl bg-[#46178F] text-white font-display font-bold text-sm hover:bg-[#5B22B5] cursor-pointer"
                >
                  {submittingStaff ? 'Checking...' : 'Sign In'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Discreet Portal Switch Link */}
        <div className="text-center">
          <button
            type="button"
            onClick={() => onSwitchPortal(portalMode === 'student' ? 'host' : 'student')}
            className="text-xs text-white/60 hover:text-white underline cursor-pointer"
          >
            {portalMode === 'student'
              ? 'Teacher or Chief Judge? Go to Host Link (/host)'
              : '← Student? Go to Student Link (/student)'}
          </button>
        </div>
      </div>
    </div>
  );
};
