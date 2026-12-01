import React, { useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Radio,
  Users,
  Volume2,
  VolumeX,
  ShieldCheck,
  Monitor,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  OperationMode,
  TournamentMode,
  TournamentState,
  UserPerspective,
} from '../types/tournament';

interface MultiplayerBarProps {
  state: TournamentState;
  operationMode: OperationMode;
  onSetOperationMode: (mode: OperationMode) => void;
  perspective: UserPerspective;
  onSetPerspective: (p: UserPerspective) => void;
  activeStudentId: string;
  onSetActiveStudentId: (id: string) => void;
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
  onJoinRoom: (code: string, role: UserPerspective, studentId?: string) => void;
  onLeaveRoom: () => void;
  onSetTournamentMode: (m: TournamentMode) => void;
}

export const MultiplayerBar: React.FC<MultiplayerBarProps> = ({
  state,
  operationMode,
  onSetOperationMode,
  perspective,
  onSetPerspective,
  activeStudentId,
  onSetActiveStudentId,
  muted,
  onToggleMute,
  isFullscreen,
  onToggleFullscreen,
  roomCode,
  wsConnected,
  connectedCount,
  claimedSeats,
  roomError,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSetTournamentMode,
}) => {
  const [joinInput, setJoinInput] = useState('');
  const [showRoomModal, setShowRoomModal] = useState(false);

  return (
    <div className="no-print bg-[#F3F1EA] border-b border-[#E4E1D6]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Left: Context metadata (zero-pill unboxed typography with · separators) */}
        <div className="flex flex-wrap items-center gap-2 text-[#4A5873]">
          <span className="font-semibold text-[#121E36]">Grade 8 IB MYP</span>
          <span aria-hidden="true">·</span>
          <span>25 Students (4 Teams + Chief Judge)</span>
          <span aria-hidden="true">·</span>
          <span>
            Round {state.currentRound} of 6 · Lesson {state.currentLesson} of{' '}
            {state.mode === '80min' ? 2 : 3}
          </span>
          {roomCode && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#125439]">
                {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                Room {roomCode} ({connectedCount} online)
              </span>
            </>
          )}
        </div>

        {/* Right: Interactive workspace toggles */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Tournament Duration Toggle */}
          <div className="flex items-center p-0.5 bg-[#E4E1D6]/70 rounded-lg" role="group" aria-label="Tournament Duration">
            <button
              type="button"
              onClick={() => onSetTournamentMode('80min')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                state.mode === '80min'
                  ? 'bg-white text-[#121E36] shadow-xs'
                  : 'text-[#4A5873] hover:text-[#121E36]'
              }`}
            >
              80 min (2 Lessons)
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
              120 min (3 Lessons)
            </button>
          </div>

          {/* Operation Mode Toggle */}
          <div className="flex items-center p-0.5 bg-[#E4E1D6]/70 rounded-lg" role="group" aria-label="Operation Mode">
            <button
              type="button"
              onClick={() => onSetOperationMode('projector')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                operationMode === 'projector'
                  ? 'bg-white text-[#121E36] shadow-xs'
                  : 'text-[#4A5873] hover:text-[#121E36]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              Classroom Projector
            </button>
            <button
              type="button"
              onClick={() => {
                onSetOperationMode('multiplayer');
                setShowRoomModal(true);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                operationMode === 'multiplayer'
                  ? 'bg-white text-[#121E36] shadow-xs'
                  : 'text-[#4A5873] hover:text-[#121E36]'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              Multiplayer Sync
            </button>
          </div>

          {/* Perspective Switcher */}
          <div className="flex items-center p-0.5 bg-[#E4E1D6]/70 rounded-lg" role="group" aria-label="User Role View">
            <button
              type="button"
              onClick={() => onSetPerspective('teacher')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                perspective === 'teacher'
                  ? 'bg-white text-[#121E36] shadow-xs'
                  : 'text-[#4A5873] hover:text-[#121E36]'
              }`}
            >
              Teacher
            </button>
            <button
              type="button"
              onClick={() => onSetPerspective('judge')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                perspective === 'judge'
                  ? 'bg-white text-[#121E36] shadow-xs'
                  : 'text-[#4A5873] hover:text-[#121E36]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Chief Judge
            </button>
            <button
              type="button"
              onClick={() => onSetPerspective('student')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                perspective === 'student'
                  ? 'bg-white text-[#121E36] shadow-xs'
                  : 'text-[#4A5873] hover:text-[#121E36]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Student Seat
            </button>
          </div>

          {perspective === 'student' && (
            <select
              aria-label="Active Student Seat"
              value={activeStudentId}
              onChange={(e) => onSetActiveStudentId(e.target.value)}
              className="px-2.5 py-1 rounded-lg border border-[#C7B8EE] bg-white text-[#121E36] font-medium focus:outline-2 focus:outline-[#7C5CBF]"
            >
              {state.students
                .filter((s) => s.teamId !== 'judge')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({state.teams[s.teamId as keyof typeof state.teams].name})
                  </option>
                ))}
            </select>
          )}

          {/* Mute Toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="p-1.5 rounded-lg border border-[#E4E1D6] bg-white text-[#121E36] hover:bg-[#FDFBF7] cursor-pointer"
            title={muted ? 'Sound Muted' : 'Sound On'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="p-1.5 rounded-lg border border-[#E4E1D6] bg-white text-[#121E36] hover:bg-[#FDFBF7] cursor-pointer"
            title="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Multiplayer Room Setup Drawer */}
      {operationMode === 'multiplayer' && showRoomModal && (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-3 bg-white border-t border-[#E4E1D6] flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="font-semibold text-sm text-[#121E36]">
              Live Classroom Multiplayer Session (WebSocket Sync)
            </div>
            <p className="text-xs text-[#4A5873]">
              Teacher hosts a live room code; students join from their own devices and lock into their assigned seat.
            </p>
            {roomError && <p className="text-xs font-medium text-[#751D12]">{roomError}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!roomCode ? (
              <>
                <button
                  type="button"
                  onClick={onCreateRoom}
                  className="px-3.5 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold hover:bg-[#1E2F52] cursor-pointer"
                >
                  Host Live Room (Teacher)
                </button>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="6-char Room Code"
                    value={joinInput}
                    onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                    maxLength={6}
                    className="px-3 py-1.5 rounded-lg border border-[#E4E1D6] text-xs font-mono-tabular uppercase w-36"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (joinInput.trim().length >= 4) {
                        onJoinRoom(
                          joinInput.trim(),
                          perspective,
                          perspective === 'student' ? activeStudentId : undefined
                        );
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#EAE4FA] text-[#3B2373] border border-[#C7B8EE] text-xs font-semibold hover:bg-[#DFD5F8] cursor-pointer"
                  >
                    Join Room
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-3">
                <span className="text-xs text-[#121E36]">
                  Active Code: <strong className="font-mono-tabular text-sm">{roomCode}</strong> ·{' '}
                  {Object.keys(claimedSeats).length}/24 student seats claimed
                </span>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-3 py-1.5 rounded-lg border border-[#E4E1D6] text-xs font-medium text-[#751D12] hover:bg-[#FDE4E1] cursor-pointer"
                >
                  Disconnect Room
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowRoomModal(false)}
              className="px-2.5 py-1.5 text-xs text-[#4A5873] hover:text-[#121E36] cursor-pointer"
            >
              Hide
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
