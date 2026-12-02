import React from 'react';
import { LogOut, Volume2, VolumeX } from 'lucide-react';
import { TeamId, TournamentState, UserPerspective } from '../types/tournament';
import { getStudentDisplayName } from '../data/defaultState';

export type ActiveTab = 'tournament' | 'leaderboard' | 'setup';

interface HeaderProps {
  state: TournamentState;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  perspective: UserPerspective;
  activeStudentId: string;
  activeStudentName?: string;
  claimedSeatIds: string[];
  projectorMode: boolean;
  onToggleProjector: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onLogout: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  state,
  activeTab,
  onSelectTab,
  perspective,
  activeStudentId,
  activeStudentName,
  claimedSeatIds,
  projectorMode,
  onToggleProjector,
  muted,
  onToggleMute,
  onLogout,
}) => {
  const isStudent = perspective === 'student';
  const activeStudent = state.students.find((s) => s.id === activeStudentId);
  const studentDisplay =
    activeStudentName?.trim() ||
    (activeStudent ? getStudentDisplayName(activeStudent) : 'Student');
  const teamName =
    activeStudent && activeStudent.teamId !== 'judge'
      ? state.teams[activeStudent.teamId as TeamId]?.name || ''
      : '';

  const navItems: { id: ActiveTab; label: string }[] = isStudent
    ? [
        { id: 'tournament', label: 'Live Match' },
        { id: 'leaderboard', label: 'Leaderboard' },
      ]
    : [
        { id: 'tournament', label: 'Live Match' },
        { id: 'leaderboard', label: 'Leaderboard' },
        { id: 'setup', label: 'Setup & Grades' },
      ];

  return (
    <header className="no-print sticky top-0 z-40 bg-[#FDFBF7]/95 backdrop-blur border-b border-[#E4E1D6]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        {/* Left: Brand + Role Context */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onSelectTab('tournament')}
            className="font-display text-lg font-bold tracking-tight text-[#121E36] whitespace-nowrap cursor-pointer"
          >
            Quadratic League
          </button>
          <span className="hidden sm:inline-block text-xs font-semibold px-2.5 py-0.5 rounded-md bg-[#EAE4FA] text-[#46178F] truncate">
            {isStudent
              ? `${studentDisplay}${teamName ? ` · ${teamName}` : ''} #${
                  (activeStudent?.seatIndex ?? 0) + 1
                }`
              : perspective === 'judge'
              ? `Chief Judge · ${claimedSeatIds.length}/24 live`
              : `Teacher · ${claimedSeatIds.length}/24 live`}
          </span>
        </div>

        {/* Center: Clean Tabs */}
        <nav aria-label="Primary Navigation" className="flex items-center gap-5 text-sm font-medium text-[#4A5873]">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'border-[#46178F] text-[#121E36] font-bold'
                    : 'border-transparent hover:text-[#121E36]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Minimal Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="p-1.5 rounded-lg border border-[#E4E1D6] bg-white text-[#4A5873] hover:text-[#121E36] cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {!isStudent && (
            <button
              type="button"
              onClick={onToggleProjector}
              className="hidden sm:inline-flex px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#121E36] text-white cursor-pointer"
            >
              {projectorMode ? 'Exit Projector' : 'Projector'}
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[#E4E1D6] bg-white text-[#4A5873] hover:text-[#121E36] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isStudent ? 'Leave' : 'Sign Out'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
