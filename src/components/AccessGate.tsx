import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { TeamId } from '../types/tournament';

interface ClassroomLobbySnapshot {
  hostConnected: boolean;
  connectedCount: number;
  claimedSeatIds: string[];
  teamNames: Record<TeamId, string>;
  studentNames: Record<string, string>;
}

interface AccessGateProps {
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
  {
    id: 'alpha',
    defaultName: 'Discriminant',
    shape: '▲',
    bgBold: '#46178F',
    bgCard: '#EAE4FA',
    border: '#7C5CBF',
    textDark: '#2E1163',
  },
  {
    id: 'beta',
    defaultName: 'Factoring',
    shape: '◆',
    bgBold: '#26890C',
    bgCard: '#DFF6EB',
    border: '#2FA877',
    textDark: '#104D33',
  },
  {
    id: 'gamma',
    defaultName: 'Vieta',
    shape: '●',
    bgBold: '#C98A00',
    bgCard: '#FEF5D4',
    border: '#D4A017',
    textDark: '#5C4000',
  },
  {
    id: 'delta',
    defaultName: 'Complete the Square',
    shape: '■',
    bgBold: '#E21B3C',
    bgCard: '#FDE4E1',
    border: '#E05A47',
    textDark: '#751423',
  },
];

export const AccessGate: React.FC<AccessGateProps> = ({
  onAuthenticatedStaff,
  onJoinStudent,
  externalError,
}) => {
  // Student portal state (Group + Seat #1..6 + Self-written Name, zero room code)
  const [selectedTeam, setSelectedTeam] = useState<TeamId>('alpha');
  const [selectedSeatNum, setSelectedSeatNum] = useState<number>(1);
  const [studentName, setStudentName] = useState('');
  const [studentError, setStudentError] = useState<string | null>(null);
  const [lobby, setLobby] = useState<ClassroomLobbySnapshot>({
    hostConnected: false,
    connectedCount: 0,
    claimedSeatIds: [],
    teamNames: {
      alpha: 'Discriminant',
      beta: 'Factoring',
      gamma: 'Vieta',
      delta: 'Complete the Square',
    },
    studentNames: {},
  });

  // Teacher / Judge portal state
  const [needsSetup, setNeedsSetup] = useState<boolean>(false);
  const [hasJudgeCode, setHasJudgeCode] = useState<boolean>(true);
  const [statusError, setStatusError] = useState<boolean>(false);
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
      const statusCt = statusRes.headers.get('content-type') || '';
      if (!statusRes.ok || !statusCt.includes('application/json')) {
        throw new Error('Status check failed');
      }
      const statusData = await statusRes.json();
      setNeedsSetup(Boolean(statusData.needsSetup));
      setHasJudgeCode(Boolean(statusData.hasJudgeCode));
      setStatusError(false);

      if (classroomRes.ok) {
        const lobbyData = (await classroomRes.json()) as ClassroomLobbySnapshot;
        setLobby(lobbyData);
      }
    } catch {
      if (attempt < 4) {
        window.setTimeout(() => {
          void loadLobbyAndStatus(attempt + 1);
        }, 1000);
      } else {
        setStatusError(true);
      }
    }
  }, []);

  useEffect(() => {
    void loadLobbyAndStatus(0);
    const interval = window.setInterval(() => {
      fetch('/api/classroom', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) setLobby(data);
        })
        .catch(() => {});
    }, 5000);
    return () => window.clearInterval(interval);
  }, [loadLobbyAndStatus]);

  const handleStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setStudentError(null);
    const trimmed = studentName.trim();
    if (!trimmed) {
      setStudentError('Please write your name before joining your group.');
      return;
    }
    const studentId = `stu_${selectedTeam}_${selectedSeatNum}`;
    if (lobby.claimedSeatIds.includes(studentId)) {
      setStudentError(
        `Student #${selectedSeatNum} in ${lobby.teamNames[selectedTeam]} is already live on another device. Choose your own Student Number.`
      );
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
      if (!res.ok) {
        setAuthError(data.error || 'Could not configure codes.');
      } else {
        onAuthenticatedStaff(data.role, data.token);
      }
    } catch {
      setAuthError('Could not reach the server. Please wait a second and try again.');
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
        setAuthError(data.error || 'Invalid access code.');
      } else {
        onAuthenticatedStaff(data.role, data.token);
      }
    } catch {
      setAuthError('Could not reach the server. Please wait a moment and click Unlock again.');
    } finally {
      setSubmittingStaff(false);
    }
  };

  const activeTeamMeta = TEAM_CONFIG.find((t) => t.id === selectedTeam)!;
  const activeSeatId = `stu_${selectedTeam}_${selectedSeatNum}`;
  const isSelectedSeatTaken = lobby.claimedSeatIds.includes(activeSeatId);

  return (
    <div className="min-h-screen bg-[#25094D] text-white flex flex-col justify-center px-4 py-10">
      <div className="max-w-5xl w-full mx-auto space-y-8">
        {/* Championship Hero Title */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-[#FEF5D4]">
            <Sparkles className="w-4 h-4" /> GRADE 8 IB MYP MATHEMATICS CHAMPIONSHIP
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-balance">
            Quadratic League
          </h1>
          <p className="text-sm sm:text-base text-white/80 max-w-2xl mx-auto">
            Students join their group below without a code — pick your Group, choose your Student Number (#1–#6), and write your name. Teacher and Chief Judge sign in with their private code.
          </p>
        </div>

        {/* Dual Portal Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* CARD 1 (Primary for classroom): Student Live Match */}
          <div className="lg:col-span-7 rounded-3xl bg-white text-[#121E36] p-6 sm:p-7 border-2 border-[#C7B8EE] space-y-5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-[#26890C]">
                  <Users className="w-4 h-4" /> STUDENT LIVE MATCH · NO CODE NEEDED
                </div>
                <h2 className="font-display text-2xl font-bold">Join Your Group</h2>
              </div>
              <span
                className={`text-xs font-semibold px-3 py-1 rounded-lg ${
                  lobby.hostConnected
                    ? 'bg-[#DFF6EB] text-[#104D33]'
                    : 'bg-[#FEF5D4] text-[#5C4000]'
                }`}
              >
                {lobby.hostConnected ? 'Teacher Match Live' : 'Waiting Lobby Ready'}
              </span>
            </div>

            <form onSubmit={handleStudentSubmit} className="space-y-5">
              {/* Step 1: Choose Group */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#4A5873]">
                  1. Choose Your Group
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {TEAM_CONFIG.map((team) => {
                    const isSelected = selectedTeam === team.id;
                    const displayName = lobby.teamNames[team.id] || team.defaultName;
                    return (
                      <button
                        key={team.id}
                        type="button"
                        onClick={() => {
                          setSelectedTeam(team.id);
                          setStudentError(null);
                        }}
                        className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                          isSelected ? 'ring-2 ring-[#121E36] scale-[1.01]' : 'opacity-90 hover:opacity-100'
                        }`}
                        style={{
                          backgroundColor: isSelected ? team.bgBold : team.bgCard,
                          borderColor: isSelected ? team.bgBold : team.border,
                          color: isSelected ? '#FFFFFF' : team.textDark,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display font-bold text-sm sm:text-base">
                            {team.shape} {displayName}
                          </span>
                          {isSelected && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Choose Student Number */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#4A5873]">
                  2. Choose Your Student Number (#1–#6)
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[1, 2, 3, 4, 5, 6].map((num) => {
                    const seatId = `stu_${selectedTeam}_${num}`;
                    const isTaken = lobby.claimedSeatIds.includes(seatId);
                    const savedName = lobby.studentNames[seatId];
                    const isSelected = selectedSeatNum === num;
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          setSelectedSeatNum(num);
                          if (savedName && !studentName.trim()) {
                            setStudentName(savedName);
                          }
                          setStudentError(null);
                        }}
                        className={`px-2 py-2.5 rounded-xl border-2 text-center transition-all cursor-pointer ${
                          isSelected
                            ? 'text-white shadow-xs'
                            : isTaken
                            ? 'bg-[#F3F1EA] border-[#E4E1D6] text-[#4A5873]/70'
                            : 'bg-white border-[#E4E1D6] text-[#121E36] hover:border-[#7C5CBF]'
                        }`}
                        style={
                          isSelected
                            ? {
                                backgroundColor: activeTeamMeta.bgBold,
                                borderColor: activeTeamMeta.bgBold,
                              }
                            : undefined
                        }
                      >
                        <div className="font-display font-bold text-sm">#{num}</div>
                        <div className="text-[10px] truncate font-medium">
                          {isTaken ? 'In Use' : savedName || 'Open'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Write Your Own Name */}
              <div className="space-y-1.5">
                <label htmlFor="student-name-input" className="block text-xs font-bold text-[#4A5873]">
                  3. Write Your Name
                </label>
                <input
                  id="student-name-input"
                  type="text"
                  required
                  maxLength={40}
                  value={studentName}
                  onChange={(e) => {
                    setStudentName(e.target.value);
                    setStudentError(null);
                  }}
                  placeholder="Enter your name (e.g. Aruzhan K.)..."
                  className="w-full px-4 py-3 rounded-xl border-2 border-[#E4E1D6] focus:border-[#46178F] focus:outline-none text-sm font-semibold"
                />
                <p className="text-[11px] text-[#4A5873]">
                  Your screen stays synced to the Teacher&apos;s board. You can only answer your live wave and help your group huddle — you cannot skip questions or click Next.
                </p>
              </div>

              {(studentError || externalError) && (
                <p className="text-xs font-semibold text-[#E21B3C] bg-[#FDE4E1] px-3 py-2 rounded-xl">
                  {studentError || externalError}
                </p>
              )}

              <button
                type="submit"
                disabled={isSelectedSeatTaken}
                className="w-full py-3.5 rounded-xl font-display font-bold text-base text-white transition-transform hover:scale-[1.01] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-md"
                style={{ backgroundColor: activeTeamMeta.bgBold }}
              >
                {isSelectedSeatTaken
                  ? `Student #${selectedSeatNum} is Currently Live`
                  : `Enter ${lobby.teamNames[selectedTeam]} as Student #${selectedSeatNum} →`}
              </button>
            </form>
          </div>

          {/* CARD 2: Teacher / Chief Judge Mode */}
          <div className="lg:col-span-5 rounded-3xl bg-white text-[#121E36] p-6 sm:p-7 border-2 border-[#C7B8EE] space-y-5 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-[#46178F]">
                  <ShieldCheck className="w-4 h-4" /> TEACHER / CHIEF JUDGE MODE
                </div>
                <h2 className="font-display text-2xl font-bold">Host &amp; Judge Sign In</h2>
              </div>
              {statusError && (
                <button
                  type="button"
                  onClick={() => void loadLobbyAndStatus(0)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#46178F] hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Reconnect
                </button>
              )}
            </div>

            {needsSetup ? (
              <form onSubmit={handleStaffSetup} className="space-y-3">
                <div className="p-3 rounded-xl bg-[#EAE4FA] text-xs font-semibold text-[#2E1163]">
                  First-run setup: register your Teacher code and Chief Judge code to protect host controls.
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
                  Save Codes &amp; Launch Host Console
                </button>
              </form>
            ) : (
              <form onSubmit={handleStaffLogin} className="space-y-3.5">
                <p className="text-xs text-[#4A5873] leading-relaxed">
                  Enter your Teacher code to project questions, control waves, and view all answer keys, or your Chief Judge code to audit scoring and disputes.
                </p>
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
                    Chief Judge code is not set yet. Sign in as Teacher to set it in Controls.
                  </p>
                )}
                {authError && <p className="text-xs font-semibold text-[#E21B3C]">{authError}</p>}
                <button
                  type="submit"
                  disabled={submittingStaff}
                  className="w-full py-3 rounded-xl bg-[#46178F] text-white font-display font-bold text-sm hover:bg-[#5B22B5] cursor-pointer"
                >
                  {submittingStaff ? 'Verifying...' : 'Unlock Teacher / Judge Mode'}
                </button>

                <div className="pt-2 border-t border-[#E4E1D6] flex items-center gap-2 text-[11px] text-[#4A5873]">
                  <Lock className="w-3.5 h-3.5 shrink-0 text-[#46178F]" />
                  <span>Answer keys and next-question controls stay locked from student screens.</span>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
