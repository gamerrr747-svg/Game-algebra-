import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Coins,
  Grid,
  HelpCircle,
  KeyRound,
  Layers,
  Lock,
  Shuffle,
  Unlock,
} from 'lucide-react';
import { ALL_TOPICS, DifficultyLevel, QuadraticProblem, TournamentState } from '../types/tournament';
import {
  checkEquivalentQuadraticEquation,
  checkStudentRoots,
  evaluateSafeNumericExpression,
  generateQuadraticProblem,
} from '../math/quadraticEngine';
import { getStudentDisplayName } from '../data/defaultState';
import { MathTex } from './MathTex';

interface PracticeArenaProps {
  state: TournamentState;
  onSound: (type: 'correct' | 'incorrect' | 'roundStart' | 'victory') => void;
}

type PracticeGameId =
  | 'bingo'
  | 'matching'
  | 'memory'
  | 'missing'
  | 'auction'
  | 'mystery'
  | 'challenge'
  | 'escape';

const GAMES: { id: PracticeGameId; title: string; desc: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'bingo', title: 'Quadratic Bingo', desc: '4×4 equation grid & root callouts', Icon: Grid },
  { id: 'matching', title: 'Equation Matching', desc: 'Pair equations with exact roots', Icon: Layers },
  { id: 'memory', title: 'Memory Cards', desc: 'Flip & pair quadratics with Δ/roots', Icon: Award },
  { id: 'missing', title: 'Missing Coefficient', desc: 'Deduce b, c, or a from clues', Icon: HelpCircle },
  { id: 'auction', title: 'Root Auction', desc: 'Bid virtual coins & solve lots', Icon: Coins },
  { id: 'mystery', title: 'Mystery Equation', desc: 'Reconstruct from clue reveals', Icon: KeyRound },
  { id: 'challenge', title: 'Random Challenge', desc: 'Spin student + method + equation', Icon: Shuffle },
  { id: 'escape', title: 'Math Escape Room', desc: 'Unlock all 4 quadratic vaults', Icon: Lock },
];

export const PracticeArena: React.FC<PracticeArenaProps> = ({ state, onSound }) => {
  const [activeGame, setActiveGame] = useState<PracticeGameId>('bingo');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(state.difficulty);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-[#4A5873]">
            Practice Arena · 8 Interactive Quadratic Games
          </div>
          <h1 className="font-display text-3xl font-bold text-[#121E36] mt-1">
            Skill Building & Warm-Up Games
          </h1>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-[#4A5873]">Difficulty:</span>
          {(['Foundation', 'Standard', 'Advanced'] as DifficultyLevel[]).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDifficulty(d)}
              className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer ${
                difficulty === d
                  ? 'bg-[#121E36] text-white border-[#121E36]'
                  : 'bg-white text-[#4A5873] border-[#E4E1D6]'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      {/* 8 Mini-Game Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {GAMES.map((g) => {
          const Icon = g.Icon;
          const active = activeGame === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setActiveGame(g.id)}
              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#EAE4FA] border-[#7C5CBF] text-[#3B2373]'
                  : 'bg-white border-[#E4E1D6] text-[#121E36] hover:bg-[#F3F1EA]'
              }`}
            >
              <Icon className="w-4 h-4 mb-1.5" />
              <div className="text-xs font-bold leading-tight">{g.title}</div>
              <div className="text-[11px] opacity-75 mt-0.5 line-clamp-1">{g.desc}</div>
            </button>
          );
        })}
      </div>

      <div className="rounded-2xl border border-[#E4E1D6] bg-white p-6">
        {activeGame === 'bingo' && <QuadraticBingo difficulty={difficulty} onSound={onSound} />}
        {activeGame === 'matching' && <EquationMatching difficulty={difficulty} onSound={onSound} />}
        {activeGame === 'memory' && <MemoryCardsGame difficulty={difficulty} onSound={onSound} />}
        {activeGame === 'missing' && <MissingCoefficientGame difficulty={difficulty} onSound={onSound} />}
        {activeGame === 'auction' && <RootAuctionGame difficulty={difficulty} onSound={onSound} />}
        {activeGame === 'mystery' && <MysteryEquationGame difficulty={difficulty} onSound={onSound} />}
        {activeGame === 'challenge' && (
          <RandomStudentChallenge state={state} difficulty={difficulty} onSound={onSound} />
        )}
        {activeGame === 'escape' && <MathEscapeRoom difficulty={difficulty} onSound={onSound} />}
      </div>
    </main>
  );
};

// ============================================================================
// 1. Quadratic Bingo
// ============================================================================
const QuadraticBingo: React.FC<{ difficulty: DifficultyLevel; onSound: (t: 'correct' | 'incorrect' | 'victory') => void }> = ({
  difficulty,
  onSound,
}) => {
  const [seed, setSeed] = useState(0);
  const board = useMemo(() => {
    void seed;
    const cells: QuadraticProblem[] = [];
    for (let i = 0; i < 16; i++) {
      cells.push(generateQuadraticProblem(difficulty, ALL_TOPICS[i % 4]));
    }
    return cells;
  }, [difficulty, seed]);

  const [callIdx, setCallIdx] = useState(0);
  const [marked, setMarked] = useState<boolean[]>(Array(16).fill(false));
  const [feedback, setFeedback] = useState('');

  const callOrder = useMemo(() => {
    const indices = Array.from({ length: 16 }, (_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    return indices;
  }, [board]);

  const targetProblem = board[callOrder[callIdx % 16]];

  const hasBingo = useMemo(() => {
    for (let r = 0; r < 4; r++) {
      if ([0, 1, 2, 3].every((c) => marked[r * 4 + c])) return true;
    }
    for (let c = 0; c < 4; c++) {
      if ([0, 1, 2, 3].every((r) => marked[r * 4 + c])) return true;
    }
    if ([0, 5, 10, 15].every((i) => marked[i])) return true;
    if ([3, 6, 9, 12].every((i) => marked[i])) return true;
    return false;
  }, [marked]);

  const handleCellClick = (idx: number) => {
    if (marked[idx]) return;
    const cell = board[idx];
    const sameRoots =
      cell.roots.length === targetProblem.roots.length &&
      cell.roots.every((r, i) => r === targetProblem.roots[i]);
    if (sameRoots) {
      const next = [...marked];
      next[idx] = true;
      setMarked(next);
      setFeedback('Match! Tile marked.');
      onSound('correct');
      setCallIdx((c) => (c + 1) % 16);
    } else {
      setFeedback('Not that equation — check the sum/product or roots!');
      onSound('incorrect');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Quadratic Bingo (4×4)</h2>
          <p className="text-xs text-[#4A5873]">
            Click the equation on the grid that matches the called roots and discriminant.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSeed((s) => s + 1);
            setMarked(Array(16).fill(false));
            setCallIdx(0);
            setFeedback('');
          }}
          className="px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
        >
          New Bingo Card
        </button>
      </div>

      <div className="p-4 rounded-xl bg-[#EAE4FA] border border-[#C7B8EE] flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-[#432A82]">Current Callout</div>
          <div className="text-lg font-bold text-[#121E36] mt-0.5">
            Roots: <span className="font-mono-tabular">{targetProblem.roots.join(' and ')}</span> · Δ ={' '}
            <span className="font-mono-tabular">{targetProblem.discriminant}</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {feedback && <span className="text-xs font-semibold text-[#121E36]">{feedback}</span>}
          <button
            type="button"
            onClick={() => setCallIdx((c) => (c + 1) % 16)}
            className="px-3 py-1.5 rounded-lg bg-white border border-[#C7B8EE] text-xs font-semibold cursor-pointer"
          >
            Next Callout
          </button>
        </div>
      </div>

      {hasBingo && (
        <div className="p-4 rounded-xl bg-[#DFF6EB] border border-[#A7E3C6] text-[#125439] font-bold flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5" /> BINGO! Complete 4-in-a-row achieved!
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {board.map((prob, idx) => (
          <button
            key={prob.id + idx}
            type="button"
            onClick={() => handleCellClick(idx)}
            className={`p-4 rounded-xl border text-center transition-colors cursor-pointer min-h-[84px] flex items-center justify-center ${
              marked[idx]
                ? 'bg-[#DFF6EB] border-[#2FA877] text-[#125439] font-bold'
                : 'bg-[#FDFBF7] border-[#E4E1D6] hover:bg-[#FEF5D4]'
            }`}
          >
            <MathTex tex={prob.latexEquation} />
          </button>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// 2. Equation Matching
// ============================================================================
const EquationMatching: React.FC<{ difficulty: DifficultyLevel; onSound: (t: 'correct' | 'incorrect') => void }> = ({
  difficulty,
  onSound,
}) => {
  const [roundSeed, setRoundSeed] = useState(0);
  const pairs = useMemo(() => {
    void roundSeed;
    return Array.from({ length: 5 }, (_, i) => generateQuadraticProblem(difficulty, ALL_TOPICS[i % 4]));
  }, [difficulty, roundSeed]);

  const shuffledRoots = useMemo(() => {
    const arr = pairs.map((p) => ({ id: p.id, label: `x = ${p.roots.join(', ')}` }));
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }, [pairs]);

  const [selectedEq, setSelectedEq] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [attempts, setAttempts] = useState(0);

  const handleRootPick = (id: string) => {
    if (!selectedEq || matchedIds.includes(id)) return;
    setAttempts((a) => a + 1);
    if (selectedEq === id) {
      setMatchedIds((prev) => [...prev, id]);
      setSelectedEq(null);
      onSound('correct');
    } else {
      onSound('incorrect');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Equation Matching</h2>
          <p className="text-xs text-[#4A5873]">
            Select an equation on the left, then match it to its exact root pair on the right. Matched:{' '}
            {matchedIds.length}/5 · Attempts: {attempts}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setRoundSeed((s) => s + 1);
            setMatchedIds([]);
            setSelectedEq(null);
            setAttempts(0);
          }}
          className="px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
        >
          New Set
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2.5">
          {pairs.map((p) => {
            const done = matchedIds.includes(p.id);
            const active = selectedEq === p.id;
            return (
              <button
                key={p.id}
                type="button"
                disabled={done}
                onClick={() => setSelectedEq(p.id)}
                className={`w-full p-4 rounded-xl border text-left cursor-pointer ${
                  done
                    ? 'bg-[#DFF6EB] border-[#A7E3C6] text-[#125439]'
                    : active
                    ? 'bg-[#EAE4FA] border-[#7C5CBF]'
                    : 'bg-[#FDFBF7] border-[#E4E1D6] hover:bg-[#F3F1EA]'
                }`}
              >
                <MathTex tex={p.latexEquation} />
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {shuffledRoots.map((r) => {
            const done = matchedIds.includes(r.id);
            return (
              <button
                key={r.id}
                type="button"
                disabled={done}
                onClick={() => handleRootPick(r.id)}
                className={`w-full p-4 rounded-xl border text-left font-mono-tabular text-sm font-semibold cursor-pointer ${
                  done
                    ? 'bg-[#DFF6EB] border-[#A7E3C6] text-[#125439]'
                    : 'bg-white border-[#E4E1D6] hover:bg-[#FEF5D4]'
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 3. Mathematical Memory Cards
// ============================================================================
const MemoryCardsGame: React.FC<{ difficulty: DifficultyLevel; onSound: (t: 'correct' | 'incorrect') => void }> = ({
  difficulty,
  onSound,
}) => {
  const [seed, setSeed] = useState(0);
  const cards = useMemo(() => {
    void seed;
    const probs = Array.from({ length: 6 }, (_, i) => generateQuadraticProblem(difficulty, ALL_TOPICS[i % 4]));
    const deck = probs.flatMap((p) => [
      { key: `${p.id}_eq`, pairId: p.id, isTex: true, content: p.latexEquation },
      { key: `${p.id}_rt`, pairId: p.id, isTex: false, content: `Roots: ${p.roots.join(', ')}` },
    ]);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }, [difficulty, seed]);

  const [flipped, setFlipped] = useState<number[]>([]);
  const [solvedPairs, setSolvedPairs] = useState<string[]>([]);
  const [moves, setMoves] = useState(0);

  const flipCard = (idx: number) => {
    if (flipped.includes(idx) || solvedPairs.includes(cards[idx].pairId) || flipped.length === 2) {
      return;
    }
    const next = [...flipped, idx];
    setFlipped(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      const [a, b] = next;
      if (cards[a].pairId === cards[b].pairId) {
        setSolvedPairs((p) => [...p, cards[a].pairId]);
        setFlipped([]);
        onSound('correct');
      } else {
        onSound('incorrect');
        setTimeout(() => setFlipped([]), 850);
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Mathematical Memory Cards</h2>
          <p className="text-xs text-[#4A5873]">
            Pairs found: {solvedPairs.length}/6 · Moves: {moves}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSeed((s) => s + 1);
            setFlipped([]);
            setSolvedPairs([]);
            setMoves(0);
          }}
          className="px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
        >
          Reshuffle Deck
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {cards.map((card, idx) => {
          const revealed = flipped.includes(idx) || solvedPairs.includes(card.pairId);
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => flipCard(idx)}
              className={`h-24 rounded-xl border p-3 flex items-center justify-center text-center transition-colors cursor-pointer ${
                solvedPairs.includes(card.pairId)
                  ? 'bg-[#DFF6EB] border-[#A7E3C6] text-[#125439]'
                  : revealed
                  ? 'bg-[#EAE4FA] border-[#7C5CBF] text-[#121E36]'
                  : 'bg-[#121E36] border-[#121E36] text-white hover:bg-[#1E2F52]'
              }`}
            >
              {revealed ? (
                card.isTex ? (
                  <MathTex tex={card.content} />
                ) : (
                  <span className="font-mono-tabular text-sm font-semibold">{card.content}</span>
                )
              ) : (
                <span className="font-display text-sm font-semibold">Card {idx + 1}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 4. Find the Missing Coefficient
// ============================================================================
const MissingCoefficientGame: React.FC<{ difficulty: DifficultyLevel; onSound: (t: 'correct' | 'incorrect') => void }> = ({
  difficulty,
  onSound,
}) => {
  const [problem, setProblem] = useState(() => generateQuadraticProblem(difficulty, 'Vieta Theorem'));
  const [hideTarget, setHideTarget] = useState<'b' | 'c'>('b');
  const [guess, setGuess] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [streak, setStreak] = useState(0);

  const maskedLatex = useMemo(() => {
    const aPart = problem.a === 1 ? 'x^2' : `${problem.a}x^2`;
    const bPart = hideTarget === 'b' ? '+ bx' : problem.b >= 0 ? `+ ${problem.b}x` : `- ${Math.abs(problem.b)}x`;
    const cPart = hideTarget === 'c' ? '+ c' : problem.c >= 0 ? `+ ${problem.c}` : `- ${Math.abs(problem.c)}`;
    return `${aPart} ${bPart} ${cPart} = 0`;
  }, [problem, hideTarget]);

  const checkAnswer = () => {
    const val = evaluateSafeNumericExpression(guess);
    const expected = hideTarget === 'b' ? problem.b : problem.c;
    if (val !== null && Math.abs(val - expected) < 1e-4) {
      setStreak((s) => s + 1);
      setStatusMsg(`Correct! ${hideTarget} = ${expected}.`);
      onSound('correct');
    } else {
      setStreak(0);
      setStatusMsg(`Incorrect — remember Vieta: x₁ + x₂ = -b/a and x₁·x₂ = c/a.`);
      onSound('incorrect');
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold">Find the Missing Coefficient</h2>
          <p className="text-xs text-[#4A5873]">Streak: {streak} correct in a row</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setProblem(generateQuadraticProblem(difficulty, 'Vieta Theorem'));
            setHideTarget((t) => (t === 'b' ? 'c' : 'b'));
            setGuess('');
            setStatusMsg('');
          }}
          className="px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
        >
          Next Challenge
        </button>
      </div>

      <div className="p-6 rounded-xl bg-[#FEF5D4]/60 border border-[#F2DA82] space-y-2">
        <div className="text-2xl font-bold text-[#121E36]">
          <MathTex tex={maskedLatex} />
        </div>
        <div className="text-sm text-[#634700]">
          Given clue: One root is <strong className="font-mono-tabular">{problem.roots[0]}</strong> and{' '}
          {hideTarget === 'b'
            ? `the other root is ${problem.roots[1]}.`
            : `the sum of roots is ${problem.sumOfRoots}.`}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <input
          type="text"
          value={guess}
          onChange={(e) => setGuess(e.target.value)}
          placeholder={`Enter value of ${hideTarget}...`}
          className="px-4 py-2.5 rounded-lg border border-[#E4E1D6] font-mono-tabular text-sm w-48"
        />
        <button
          type="button"
          onClick={checkAnswer}
          className="px-5 py-2.5 rounded-lg bg-[#121E36] text-white text-sm font-semibold cursor-pointer"
        >
          Check {hideTarget}
        </button>
      </div>
      {statusMsg && <p className="text-sm font-semibold text-[#121E36]">{statusMsg}</p>}
    </div>
  );
};

// ============================================================================
// 5. Root Auction (Virtual Game Coins Only)
// ============================================================================
const RootAuctionGame: React.FC<{ difficulty: DifficultyLevel; onSound: (t: 'correct' | 'incorrect') => void }> = ({
  difficulty,
  onSound,
}) => {
  const [coins, setCoins] = useState(100);
  const [bid, setBid] = useState(20);
  const [lot, setLot] = useState(() => generateQuadraticProblem(difficulty, 'Discriminant & Formula'));
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState('');

  const handleSolveLot = () => {
    const ok = checkStudentRoots(answer, lot);
    if (ok) {
      setCoins((c) => c + bid);
      setResult(`Lot won! +${bid} virtual game coins.`);
      onSound('correct');
    } else {
      setCoins((c) => Math.max(0, c - bid));
      setResult(`Missed! Roots were ${lot.roots.join(', ')}. -${bid} virtual coins.`);
      onSound('incorrect');
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold">Root Auction (Virtual Points Only)</h2>
          <p className="text-xs text-[#4A5873]">
            Inspect the clue, place a virtual coin bid, and solve the quadratic to double your stake.
          </p>
        </div>
        <div className="px-4 py-2 rounded-xl bg-[#FEF5D4] border border-[#F2DA82] font-mono-tabular font-bold text-sm text-[#634700]">
          Bank: {coins} virtual coins
        </div>
      </div>

      <div className="p-5 rounded-xl bg-[#F3F1EA] border border-[#E4E1D6] space-y-2">
        <div className="text-xs text-[#4A5873]">
          Clue: Δ = {lot.discriminant} · Product of roots = {lot.productOfRoots}
        </div>
        <div className="text-2xl font-bold text-[#121E36]">
          <MathTex tex={lot.latexEquation} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-xs font-medium text-[#4A5873]">
          Bid:
          <input
            type="number"
            min={5}
            max={Math.max(5, coins)}
            value={bid}
            onChange={(e) => setBid(Number(e.target.value))}
            className="ml-2 w-20 px-2.5 py-2 rounded-lg border border-[#E4E1D6] font-mono-tabular text-sm"
          />
        </label>
        <input
          type="text"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Enter roots (e.g. 2, -3)"
          className="px-3.5 py-2 rounded-lg border border-[#E4E1D6] font-mono-tabular text-sm"
        />
        <button
          type="button"
          onClick={handleSolveLot}
          className="px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
        >
          Bid & Solve
        </button>
        <button
          type="button"
          onClick={() => {
            setLot(generateQuadraticProblem(difficulty, 'Discriminant & Formula'));
            setAnswer('');
            setResult('');
          }}
          className="px-3.5 py-2 rounded-lg border border-[#E4E1D6] text-xs font-semibold cursor-pointer"
        >
          Next Lot
        </button>
      </div>
      {result && <p className="text-sm font-semibold text-[#121E36]">{result}</p>}
    </div>
  );
};

// ============================================================================
// 6. Mystery Equation
// ============================================================================
const MysteryEquationGame: React.FC<{ difficulty: DifficultyLevel; onSound: (t: 'correct' | 'incorrect') => void }> = ({
  difficulty,
  onSound,
}) => {
  const [prob, setProb] = useState(() =>
    generateQuadraticProblem(difficulty, 'Vieta Theorem', { forceMonic: true })
  );
  const [cluesRevealed, setCluesRevealed] = useState(1);
  const [eqInput, setEqInput] = useState('');
  const [feedback, setFeedback] = useState('');

  const clues = [
    `Leading coefficient a = ${prob.a}`,
    `Sum of roots (x₁ + x₂) = ${prob.sumOfRoots}`,
    `Product of roots (x₁ · x₂) = ${prob.productOfRoots}`,
    `Discriminant Δ = ${prob.discriminant}`,
  ];

  const handleCheck = () => {
    const ok = checkEquivalentQuadraticEquation(eqInput, prob.a, prob.b, prob.c);
    if (ok) {
      setFeedback(`Solved with ${cluesRevealed} clues! Equation: ${prob.latexEquation}`);
      onSound('correct');
    } else {
      setFeedback('Not equivalent yet — check your signs on -b/a and c/a.');
      onSound('incorrect');
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold">Mystery Equation</h2>
          <p className="text-xs text-[#4A5873]">
            Reconstruct the quadratic equation ax² + bx + c = 0 using the fewest clues possible.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setProb(generateQuadraticProblem(difficulty, 'Vieta Theorem', { forceMonic: true }));
            setCluesRevealed(1);
            setEqInput('');
            setFeedback('');
          }}
          className="px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
        >
          New Mystery
        </button>
      </div>

      <div className="space-y-2">
        {clues.slice(0, cluesRevealed).map((c, i) => (
          <div key={i} className="p-3 rounded-lg bg-[#EAE4FA]/60 border border-[#C7B8EE] text-sm font-medium">
            Clue {i + 1}: {c}
          </div>
        ))}
        {cluesRevealed < clues.length && (
          <button
            type="button"
            onClick={() => setCluesRevealed((c) => c + 1)}
            className="px-3 py-1.5 rounded-lg border border-[#E4E1D6] text-xs font-semibold cursor-pointer"
          >
            Reveal Next Clue ({cluesRevealed}/{clues.length})
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        <input
          type="text"
          value={eqInput}
          onChange={(e) => setEqInput(e.target.value)}
          placeholder="e.g. x^2 - 5x + 6 = 0"
          className="px-4 py-2.5 rounded-lg border border-[#E4E1D6] font-mono-tabular text-sm w-64"
        />
        <button
          type="button"
          onClick={handleCheck}
          className="px-4 py-2.5 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
        >
          Verify Equation
        </button>
      </div>
      {feedback && <p className="text-sm font-semibold text-[#121E36]">{feedback}</p>}
    </div>
  );
};

// ============================================================================
// 7. Random Student Challenge
// ============================================================================
const RandomStudentChallenge: React.FC<{
  state: TournamentState;
  difficulty: DifficultyLevel;
  onSound: (t: 'correct' | 'incorrect' | 'roundStart') => void;
}> = ({ state, difficulty, onSound }) => {
  const [selectedStudent, setSelectedStudent] = useState(state.students[0]);
  const [topic, setTopic] = useState(ALL_TOPICS[0]);
  const [prob, setProb] = useState(() => generateQuadraticProblem(difficulty, ALL_TOPICS[0]));
  const [ans, setAns] = useState('');
  const [status, setStatus] = useState('');

  const spinChallenge = () => {
    const pool = state.students.filter((s) => s.teamId !== 'judge');
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    const chosenTopic = ALL_TOPICS[Math.floor(Math.random() * ALL_TOPICS.length)];
    setSelectedStudent(chosen);
    setTopic(chosenTopic);
    setProb(generateQuadraticProblem(difficulty, chosenTopic));
    setAns('');
    setStatus('');
    onSound('roundStart');
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold">Random Student Challenge</h2>
          <p className="text-xs text-[#4A5873]">
            Randomly draw a student, method, and verified quadratic equation.
          </p>
        </div>
        <button
          type="button"
          onClick={spinChallenge}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
        >
          <Shuffle className="w-3.5 h-3.5" /> Spin New Challenge
        </button>
      </div>

      <div className="p-5 rounded-xl bg-[#DFF6EB]/60 border border-[#A7E3C6] space-y-2">
        <div className="text-sm font-semibold text-[#125439]">
          Challenger: {selectedStudent ? getStudentDisplayName(selectedStudent) : 'Student'} · Required Method: {topic}
        </div>
        <div className="text-2xl font-bold text-[#121E36]">
          <MathTex tex={prob.latexEquation} />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <input
          type="text"
          value={ans}
          onChange={(e) => setAns(e.target.value)}
          placeholder="Enter roots..."
          className="px-4 py-2 rounded-lg border border-[#E4E1D6] font-mono-tabular text-sm w-48"
        />
        <button
          type="button"
          onClick={() => {
            const ok = checkStudentRoots(ans, prob);
            setStatus(ok ? 'Verified correct!' : `Try again. Expected roots: ${prob.roots.join(', ')}`);
            onSound(ok ? 'correct' : 'incorrect');
          }}
          className="px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
        >
          Verify Answer
        </button>
      </div>
      {status && <p className="text-sm font-semibold text-[#121E36]">{status}</p>}
    </div>
  );
};

// ============================================================================
// 8. Mathematical Escape Room (4 Chambers)
// ============================================================================
const MathEscapeRoom: React.FC<{ difficulty: DifficultyLevel; onSound: (t: 'correct' | 'incorrect' | 'victory') => void }> = ({
  difficulty,
  onSound,
}) => {
  const [seed, setSeed] = useState(0);
  const chambers = useMemo(() => {
    void seed;
    return [
      {
        title: 'Chamber 1: Factoring Vault',
        prob: generateQuadraticProblem(difficulty, 'Factoring'),
        prompt: 'Find the positive (or larger) root to unlock Gate 1:',
        check: (val: number, p: QuadraticProblem) => Math.abs(val - Math.max(...p.numericRoots)) < 1e-4,
      },
      {
        title: 'Chamber 2: Discriminant Gate',
        prob: generateQuadraticProblem(difficulty, 'Discriminant & Formula'),
        prompt: 'Compute Δ = b² - 4ac to unlock Gate 2:',
        check: (val: number, p: QuadraticProblem) => Math.abs(val - p.discriminant) < 1e-4,
      },
      {
        title: 'Chamber 3: Completing the Square',
        prob: generateQuadraticProblem(difficulty, 'Completing the Square', { forceEvenB: true, forceMonic: true }),
        prompt: 'Find the vertex shift h = -b / (2a) to unlock Gate 3:',
        check: (val: number, p: QuadraticProblem) => Math.abs(val - -p.b / (2 * p.a)) < 1e-4,
      },
      {
        title: 'Chamber 4: Vieta Core',
        prob: generateQuadraticProblem(difficulty, 'Vieta Theorem'),
        prompt: 'Compute (x₁ + x₂) + (x₁ · x₂) to unlock the Final Vault:',
        check: (val: number, p: QuadraticProblem) =>
          Math.abs(val - (-p.b / p.a + p.c / p.a)) < 1e-4,
      },
    ];
  }, [difficulty, seed]);

  const [unlocked, setUnlocked] = useState<boolean[]>([false, false, false, false]);
  const [inputs, setInputs] = useState<string[]>(['', '', '', '']);

  const allEscaped = unlocked.every(Boolean);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Mathematical Escape Room</h2>
          <p className="text-xs text-[#4A5873]">
            Unlock all 4 chambers in sequence using factoring, discriminant, completing the square, and Vieta’s theorem.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSeed((s) => s + 1);
            setUnlocked([false, false, false, false]);
            setInputs(['', '', '', '']);
          }}
          className="px-4 py-2 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
        >
          Reset Escape Room
        </button>
      </div>

      {allEscaped && (
        <div className="p-4 rounded-xl bg-[#DFF6EB] border border-[#A7E3C6] text-[#125439] font-bold">
          Escaped! All four quadratic locks decoded!
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {chambers.map((ch, idx) => {
          const isAccessible = idx === 0 || unlocked[idx - 1];
          const isOpen = unlocked[idx];
          return (
            <div
              key={ch.title}
              className={`p-5 rounded-xl border space-y-3 ${
                isOpen
                  ? 'bg-[#DFF6EB]/60 border-[#A7E3C6]'
                  : isAccessible
                  ? 'bg-[#FDFBF7] border-[#E4E1D6]'
                  : 'bg-[#F3F1EA]/60 border-[#E4E1D6] opacity-70'
              }`}
            >
              <div className="flex items-center justify-between text-sm font-bold">
                <span>{ch.title}</span>
                {isOpen ? <Unlock className="w-4 h-4 text-[#125439]" /> : <Lock className="w-4 h-4 text-[#4A5873]" />}
              </div>
              <div className="text-xl font-bold">
                <MathTex tex={ch.prob.latexEquation} />
              </div>
              <p className="text-xs text-[#4A5873]">{ch.prompt}</p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  disabled={!isAccessible || isOpen}
                  value={inputs[idx]}
                  onChange={(e) => {
                    const copy = [...inputs];
                    copy[idx] = e.target.value;
                    setInputs(copy);
                  }}
                  placeholder="Code..."
                  className="px-3 py-1.5 rounded-lg border border-[#E4E1D6] font-mono-tabular text-sm w-32 bg-white"
                />
                {!isOpen && isAccessible && (
                  <button
                    type="button"
                    onClick={() => {
                      const val = evaluateSafeNumericExpression(inputs[idx]);
                      if (val !== null && ch.check(val, ch.prob)) {
                        const next = [...unlocked];
                        next[idx] = true;
                        setUnlocked(next);
                        onSound(next.every(Boolean) ? 'victory' : 'correct');
                      } else {
                        onSound('incorrect');
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#121E36] text-white text-xs font-semibold cursor-pointer"
                  >
                    Unlock
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
