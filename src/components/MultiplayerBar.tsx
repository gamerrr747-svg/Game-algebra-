import React from 'react';
import {
  LogOut,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  TournamentMode,
  TournamentState,
  UserPerspective,
} from '../types/tournament';

interface MultiplayerBarProps {
  state: TournamentState;
  perspective: UserPerspective;
  muted: boolean;
  onToggleMute: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onSetTournamentMode: (m: TournamentMode) => void;
  onLogout: () => void;
}

export const MultiplayerBar: React.FC<MultiplayerBarProps> = ({
  state,
  perspective,
  muted,
  onToggleMute,
  isFullscreen,
  onToggleFullscreen,
  onSetTournamentMode,
  onLogout,
}) => {
  return (
    <div className="no-print bg-[#F3F1EA] border-b border-[#E4E1D6]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Left: Role & Tournament Context */}
        <div className="flex flex-wrap items-center gap-2 text-[#4A5873]">
          <span className="inline-flex items-center gap-1 font-bold text-[#121E36]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#46178F]" />
            {perspective === 'judge' ? 'Chief Judge Mode' : 'Teacher Mode'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Round {state.currentRound} of 6 · Lesson {state.currentLesson} of{' '}
            {state.mode === '80min' ? 2 : 3}
          </span>
        </div>

        {/* Right: Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Tournament Duration Toggle */}
          <div
            className="flex items-center p-0.5 bg-[#E4E1D6]/70 rounded-lg"
            role="group"
            aria-label="Tournament Duration"
          >
            <button
              type="button"
              onClick={() => onSetTournamentMode('80min')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                state.mode === '80min'
                  ? 'bg-white text-[#121E36] shadow-xs'
                  : 'text-[#4A5873] hover:text-[#121E36]'
              }`}
            >
              80 min
            </button>
            <button
              type="button"
              onClick={() => onSetTournamentMode('120min')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                state.mode === '120min'
                  ? 'bg-white text-[#121E36] shadow-xs'
                  : 'text-[#4A5873] hover:text-[#121E36]'
              }`}
            >
              120 min
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="p-1.5 rounded-lg border border-[#E4E1D6] bg-white text-[#121E36] hover:bg-[#FDFBF7] cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="p-1.5 rounded-lg border border-[#E4E1D6] bg-white text-[#121E36] hover:bg-[#FDFBF7] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4E1D6] bg-white text-[#4A5873] hover:text-[#121E36] font-medium cursor-pointer"
            title="Lock & Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" /> Lock
          </button>
        </div>
      </div>
    </div>
  );
};
