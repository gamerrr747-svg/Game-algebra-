import React from 'react';
import {
  LogOut,
  Maximize2,
  Minimize2,
  Radio,
  ShieldCheck,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  TournamentMode,
  TournamentState,
  UserPerspective,
} from '../types/tournament';
import { getStudentDisplayName } from '../data/defaultState';

interface MultiplayerBarProps {
  state: TournamentState;
  perspective: UserPerspective;
  activeStudentId: string;
  muted: boolean;
  onToggleMute: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  roomCode: string | null;
  wsConnected: boolean;
  connectedCount: number;
  claimedSeats: Record<string, string>;
  roomError: string | null;
  onCreateRoom: () => void;
  onLeaveRoom: () => void;
  onSetTournamentMode: (m: TournamentMode) => void;
  onLogout: () => void;
}

export const MultiplayerBar: React.FC<MultiplayerBarProps> = ({
  state,
  perspective,
  activeStudentId,
  muted,
  onToggleMute,
  isFullscreen,
  onToggleFullscreen,
  roomCode,
  wsConnected,
  claimedSeats,
  roomError,
  onCreateRoom,
  onLeaveRoom,
  onSetTournamentMode,
  onLogout,
}) => {
  const isStaff = perspective === 'teacher' || perspective === 'judge';
  const activeStudent = state.students.find((s) => s.id === activeStudentId);
  const activeGroupName =
    activeStudent && activeStudent.teamId !== 'judge'
      ? state.teams[activeStudent.teamId].name
      : '';

  return (
    <div className="no-print bg-[#F3F1EA] border-b border-[#E4E1D6]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Left: Context metadata */}
        <div className="flex flex-wrap items-center gap-2 text-[#4A5873]">
          <span className="inline-flex items-center gap-1 font-bold text-[#121E36]">
            {isStaff ? (
              <ShieldCheck className="w-3.5 h-3.5 text-[#46178F]" />
            ) : (
              <Users className="w-3.5 h-3.5 text-[#26890C]" />
            )}
            {perspective === 'teacher'
              ? 'Teacher Interface'
              : perspective === 'judge'
              ? 'Chief Judge Interface'
              : `${activeStudent ? getStudentDisplayName(activeStudent) : 'Student'}${
                  activeGroupName ? ` · ${activeGroupName}` : ''
                }`}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Round {state.currentRound} of 6 · Lesson {state.currentLesson} of{' '}
            {state.mode === '80min' ? 2 : 3}
          </span>

          {isStaff && roomCode && wsConnected && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#125439]">
                Live Student Sync ({Object.keys(claimedSeats).length}/24 students joined)
              </span>
            </>
          )}
          {roomError && <span className="text-[#E21B3C] font-semibold">· {roomError}</span>}
        </div>

        {/* Right: Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {isStaff && (
            <>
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

              {!roomCode || !wsConnected ? (
                <button
                  type="button"
                  onClick={onCreateRoom}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#26890C] text-white font-semibold hover:bg-[#2FA877] cursor-pointer whitespace-nowrap"
                >
                  <Radio className="w-3.5 h-3.5" />
                  Start Live Student Sync
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-3 py-1.5 rounded-lg border border-[#E4E1D6] bg-white text-[#751D12] font-semibold hover:bg-[#FDE4E1] cursor-pointer whitespace-nowrap"
                >
                  Pause Sync
                </button>
              )}
            </>
          )}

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

          {isStaff && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4E1D6] bg-white text-[#4A5873] hover:text-[#121E36] font-medium cursor-pointer"
              title="Switch Interface / Lock"
            >
              <LogOut className="w-3.5 h-3.5" /> Lock
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
