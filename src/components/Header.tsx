import React from 'react';
import { UserPerspective } from '../types/tournament';

export type ActiveTab = 'tournament' | 'leaderboard' | 'practice' | 'assessment' | 'controls';

interface HeaderProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  perspective: UserPerspective;
  projectorMode: boolean;
  onToggleProjector: () => void;
  onLogout: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  perspective,
  projectorMode,
  onToggleProjector,
  onLogout,
}) => {
  const isStudent = perspective === 'student';

  const navItems: { id: ActiveTab; label: string }[] = isStudent
    ? [
        { id: 'tournament', label: 'Live Match' },
        { id: 'leaderboard', label: 'Leaderboard' },
        { id: 'assessment', label: 'Exit Ticket' },
      ]
    : [
        { id: 'tournament', label: 'Tournament' },
        { id: 'leaderboard', label: 'Leaderboard' },
        { id: 'practice', label: 'Practice Arena' },
        { id: 'assessment', label: 'Assessment' },
        { id: 'controls', label: 'Controls' },
      ];

  return (
    <header className="no-print sticky top-0 z-40 bg-[#FDFBF7]/95 backdrop-blur border-b border-[#E4E1D6]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('tournament')}
          className="font-display text-xl font-bold tracking-tight text-[#121E36] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7C5CBF]"
        >
          Quadratic League
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4A5873]"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#7C5CBF] ${
                  isActive
                    ? 'border-[#121E36] text-[#121E36] font-semibold'
                    : 'border-transparent hover:text-[#121E36] hover:border-[#C7B8EE]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          {isStudent ? (
            <button
              type="button"
              onClick={onLogout}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#E21B3C] text-white hover:bg-[#C61533] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Leave Match
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleProjector}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#121E36] text-[#FDFBF7] hover:bg-[#1E2F52] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C5CBF]"
            >
              {projectorMode ? 'Exit Projector' : 'Projector View'}
            </button>
          )}
        </div>
      </div>

      {/* Mobile compact nav row */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden flex items-center gap-4 px-4 pb-2 overflow-x-auto text-xs font-medium text-[#4A5873]"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`py-1 border-b-2 whitespace-nowrap shrink-0 ${
                isActive ? 'border-[#121E36] text-[#121E36] font-semibold' : 'border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
