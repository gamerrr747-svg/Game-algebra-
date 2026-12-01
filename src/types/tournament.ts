export type TeamId = 'alpha' | 'beta' | 'gamma' | 'delta';

export type TeamRole =
  | 'Captain'
  | 'Factorization Expert'
  | 'Formula Expert'
  | 'Square Master'
  | 'Vieta Expert'
  | 'Pattern Investigator';

export const TEAM_ROLES: TeamRole[] = [
  'Captain',
  'Factorization Expert',
  'Formula Expert',
  'Square Master',
  'Vieta Expert',
  'Pattern Investigator',
];

export type DifficultyLevel = 'Foundation' | 'Standard' | 'Advanced';

export type QuadraticTopic =
  | 'Factoring'
  | 'Discriminant & Formula'
  | 'Completing the Square'
  | 'Vieta Theorem';

export const ALL_TOPICS: QuadraticTopic[] = [
  'Factoring',
  'Discriminant & Formula',
  'Completing the Square',
  'Vieta Theorem',
];

export type TournamentMode = '80min' | '120min';
export type OperationMode = 'projector' | 'multiplayer';
export type UserPerspective = 'teacher' | 'judge' | 'student';
export type ParticipationStatus = 'pending' | 'active' | 'completed';
export type MYPYear = 1 | 3 | 5;

export type AccommodationType =
  | 'Extra Time (+50%)'
  | 'Formula Reference Card'
  | 'Large Print / High Contrast'
  | 'Oral / Scribe Support';

export const ALL_ACCOMMODATIONS: AccommodationType[] = [
  'Extra Time (+50%)',
  'Formula Reference Card',
  'Large Print / High Contrast',
  'Oral / Scribe Support',
];

export interface Student {
  id: string;
  name: string;
  teamId: TeamId | 'judge';
  seatIndex: number; // 0-5 for team students, 0 for chief judge
  role: TeamRole | 'Chief Judge';
  accommodations: AccommodationType[];
  individualPoints: number;
  questionsAttempted: number;
  questionsCorrect: number;
  explanationCount: number;
  reasoningScore: number; // Accumulated quality of reasoning (used in tie-breaking & awards)
  criterionALevel: number | null; // 0-8, strictly teacher confirmed
  criterionBLevel: number | null; // 0-8, strictly teacher confirmed
  teacherComment: string;
  criterionAEvidence: string[];
  criterionBEvidence: string[];
  exitTicketCompleted: boolean;
  exitTicketScoreA: number; // out of 4
  exitTicketAnswers: {
    q1: string;
    q2: string;
    q3: string;
    q4: string;
    critBPattern: string;
    critBRule: string;
    critBVerify: string;
    critBJustify: string;
  };
}

export interface Team {
  id: TeamId;
  name: string;
  colorName: string;
  accentHex: string;
  surfaceHex: string;
  textHex: string;
  borderHex: string;
  roundScores: Record<number, number>; // Round 1..6
  completedTasksCount: number;
  totalTasksAttempted: number;
  totalTasksCorrect: number;
  completionTimestamps: Record<number, number>;
}

export interface StepByStepSolution {
  method: QuadraticTopic;
  steps: string[]; // LaTeX-ready explanation lines
  summary: string;
}

export interface QuadraticProblem {
  id: string;
  a: number;
  b: number;
  c: number;
  latexEquation: string;
  promptEquation?: string; // e.g., non-standard form for Relay stage 1
  roots: string[]; // canonical string representation e.g. ["2", "3"] or ["1/2", "-3"]
  numericRoots: number[]; // sorted ascending
  discriminant: number;
  sumOfRoots: string;
  productOfRoots: string;
  recommendedTopic: QuadraticTopic;
  difficulty: DifficultyLevel;
  solutions: StepByStepSolution[];
  verified: boolean;
}

export interface Round1Assignment {
  studentId: string;
  teamId: TeamId;
  topic: QuadraticTopic;
  problem: QuadraticProblem;
  methodInput: string;
  rootsInput: string;
  methodCorrect: boolean;
  rootsCorrect: boolean;
  pointsAwarded: number; // 0, 1, or 2
  status: ParticipationStatus;
}

export interface RelayStageSubmission {
  stage: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  studentId: string;
  answerInput: string;
  correctedByTeacherOrNext: string;
  isCorrect: boolean;
  pointsAwarded: number; // 0, 1, or 2
  status: ParticipationStatus;
}

export interface Round2Relay {
  teamId: TeamId;
  problem: QuadraticProblem;
  scrambledLatex: string;
  stages: RelayStageSubmission[];
}

export type ErrorType =
  | 'Incorrect Factorization'
  | 'Incorrect Discriminant'
  | 'Quadratic Formula Sign Error'
  | 'Completing the Square Error'
  | 'Vieta Theorem Misuse'
  | 'Missing or Extraneous Root';

export interface ErrorDetectiveCase {
  id: string;
  studentId: string;
  teamId: TeamId;
  errorType: ErrorType;
  problem: QuadraticProblem;
  flawedStepsLatex: string[];
  flawedConclusion: string;
  actualErrorDescription: string;
  identifiedErrorInput: string;
  correctionInput: string;
  identifiedCorrectly: boolean;
  correctedAndExplained: boolean;
  pointsAwarded: number; // 0, 1, or 2
  status: ParticipationStatus;
}

export interface MethodDuelEntry {
  studentId: string;
  roleLabel: string; // e.g. "Factoring", "Quadratic Formula", "Completing the Square", "Vieta's Theorem", "Verification", "Method Comparison"
  answerInput: string;
  workInput: string;
  isCorrect: boolean;
  pointsAwarded: number;
  maxPoints: number;
  status: ParticipationStatus;
}

export interface Round4MethodDuel {
  problem: QuadraticProblem;
  teamEntries: Record<TeamId, MethodDuelEntry[]>;
}

export interface PatternDiscoveryPrompt {
  id: string;
  title: string;
  patternTheme: string;
  examplesLatex: string[];
  tableRows: {
    eqLatex: string;
    r1: string;
    r2: string;
    bCoeff: string;
    cCoeff: string;
    sum: string;
    product: string;
    discriminant: string;
  }[];
  predictionPrompt: string;
  expectedPredictionAnswer: string;
  generalRuleHint: string;
  expectedGeneralRuleSummary: string;
  verificationPrompt: string;
  algebraicJustificationSummary: string;
}

export interface Round5Investigation {
  prompt: PatternDiscoveryPrompt;
  teamStages: Record<
    TeamId,
    {
      stage: 1 | 2 | 3 | 4 | 5 | 6;
      title: string;
      studentId: string;
      tableData: string;
      relationshipNotes: string;
      predictionInput: string;
      generalRuleInput: string;
      verificationInput: string;
      justificationInput: string;
      pointsAwarded: number; // 0..4
      status: ParticipationStatus;
    }[]
  >;
}

export interface FinalBossPrompt {
  id: string;
  title: string;
  familyLatex: string;
  casesK: number[];
  casesLatex: string[];
  casesRoots: string[][];
  unfamiliarK: number;
  unfamiliarExpectedRoots: string[];
  generalRootsLatex: string;
  discriminantFormulaLatex: string;
  justificationKey: string;
}

export interface Round6FinalBoss {
  prompt: FinalBossPrompt;
  teamStages: Record<
    TeamId,
    {
      stage: 1 | 2 | 3 | 4 | 5 | 6;
      title: string;
      studentId: string;
      responseInput: string;
      pointsAwarded: number; // 0..4
      status: ParticipationStatus;
    }[]
  >;
}

export interface ChiefJudgeDispute {
  id: string;
  timestamp: string;
  round: number;
  teamId: TeamId;
  studentId?: string;
  type: 'Challenge Request' | 'Answer Dispute' | 'Scoring Review';
  description: string;
  status: 'Open' | 'Resolved by Teacher' | 'Dismissed';
  teacherResolution?: string;
}

export interface ScoreAuditEntry {
  id: string;
  timestamp: string;
  actor: 'Teacher' | 'Chief Judge' | 'System';
  teamId: TeamId;
  round: number;
  delta: number;
  reason: string;
}

export interface JudgeAssessmentTask {
  id: string;
  judgeStudentId: string;
  lessonNumber: 1 | 2 | 3;
  criterionATask: QuadraticProblem;
  criterionAAnswer: string;
  criterionACorrect: boolean;
  criterionBPrompt: string;
  criterionBResponse: string;
  criterionBVerified: boolean;
}

export type RoundPhase = 'RULES_BRIEFING' | 'ACTIVE_QUESTION' | 'REVEAL_ANSWER' | 'ROUND_PODIUM';

export interface TournamentState {
  id: string;
  tournamentStarted: boolean;
  tournamentCompleted: boolean;
  mode: TournamentMode; // '80min' (2 lessons) or '120min' (3 lessons)
  currentLesson: 1 | 2 | 3;
  currentRound: 1 | 2 | 3 | 4 | 5 | 6;
  roundPhase: RoundPhase;
  activeSubStep: number; // 1..6 sequential wave/question/stage reveal
  rulesAcknowledged: boolean;
  difficulty: DifficultyLevel;
  enabledTopics: QuadraticTopic[];
  mypYear: MYPYear;
  timerSecondsRemaining: number;
  timerRunning: boolean;
  roundDurations: Record<number, number>; // in seconds
  teams: Record<TeamId, Team>;
  students: Student[];
  chiefJudgeId: string;
  judgeHistory: { lesson: number; studentId: string; studentName: string }[];
  judgeTasks: JudgeAssessmentTask[];
  round1: Round1Assignment[];
  round2: Record<TeamId, Round2Relay>;
  round3: ErrorDetectiveCase[];
  round4: Round4MethodDuel;
  round5: Round5Investigation;
  round6: Round6FinalBoss;
  disputes: ChiefJudgeDispute[];
  auditLog: ScoreAuditEntry[];
  lastSelectedPresenter: { teamId: TeamId; studentId: string; studentName: string } | null;
  awardOverrides: Record<string, string>; // awardKey -> studentId or teamId
}

export type RoundMeta = {
  number: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  subtitle: string;
  durationMinutes: number;
  maxPoints: number;
  criterionFocus: string;
  rules: string[];
  scoringRule: string;
};

export const ROUNDS_META: RoundMeta[] = [
  {
    number: 1,
    title: 'Speed Battle',
    subtitle: 'Independent accuracy across all four quadratic methods',
    durationMinutes: 7,
    maxPoints: 12,
    criterionFocus: 'Criterion A',
    rules: [
      'Questions are revealed ONE wave at a time (Wave 1 to Wave 6). Future questions stay locked.',
      'In each wave, one designated student per team solves their own equation independently.',
      'No teammate may submit or answer on behalf of another student.',
      'Mathematical accuracy always comes first — there is no bonus for rushing with wrong steps.',
    ],
    scoringRule: '1 pt for correct method + 1 pt for verified roots (max 12 pts per team). All 6 members must contribute for full score.',
  },
  {
    number: 2,
    title: 'Mathematical Relay',
    subtitle: 'Six-stage collaborative solving chain with stage verification',
    durationMinutes: 8,
    maxPoints: 12,
    criterionFocus: 'Criterion A',
    rules: [
      'The relay unlocks ONE stage at a time (Stages 1 to 6). Upcoming stages remain hidden.',
      'Each student completes one relay link: Standard Form → Coefficients → Method → Algebra → Roots → Verification.',
      'You can view and respectfully correct the previous teammate’s output before locking in your stage.',
      'Correcting an earlier mistake does NOT penalize later teammates who solve accurately from the correction.',
    ],
    scoringRule: '2 pts per accurate stage (max 12 pts per team). All 6 relay links must be completed.',
  },
  {
    number: 3,
    title: 'Error Detective',
    subtitle: 'Identify, diagnose, and correct flawed quadratic solutions',
    durationMinutes: 8,
    maxPoints: 12,
    criterionFocus: 'Criterion A',
    rules: [
      'Flawed student solutions are revealed ONE case at a time (Cases 1 to 6).',
      'Inspect the algebraic steps carefully for factorization, discriminant, formula sign, completing-the-square, Vieta, or missing-root errors.',
      'First diagnose the exact error type, then provide the corrected roots and explanation.',
      'Teammates may not peek at upcoming cases before the host reveals them.',
    ],
    scoringRule: '1 pt for identifying the exact error + 1 pt for correcting and explaining it (max 12 pts per team).',
  },
  {
    number: 4,
    title: 'Method Duel',
    subtitle: 'Solve one equation four ways, verify, and evaluate efficiency',
    durationMinutes: 10,
    maxPoints: 16,
    criterionFocus: 'Criterion A',
    rules: [
      'All four teams receive the SAME quadratic equation once the duel starts.',
      'Students 1–4 solve the equation using four distinct methods: Factoring, Formula, Completing the Square, and Vieta.',
      'Student 5 verifies all roots by substitution; Student 6 compares efficiency and justifies the best method.',
      'Reveal answers wave-by-wave or lock in all 6 roles before the official Kahoot Answer Reveal.',
    ],
    scoringRule: '4 methods × 3 pts (12 pts) + Verification (2 pts) + Efficiency comparison (2 pts) = 16 pts max.',
  },
  {
    number: 5,
    title: 'Pattern Discovery',
    subtitle: 'Investigate sequences, generalize rules, verify, and justify',
    durationMinutes: 15,
    maxPoints: 24,
    criterionFocus: 'Criterion B',
    rules: [
      'Investigation stages are revealed sequentially (Stages 1 to 6) so every team progresses fairly.',
      'Stage 1: Solve & organize table · Stage 2: Identify relationships · Stage 3: Predict unfamiliar cases.',
      'Stage 4: Formulate a general algebraic rule · Stage 5: Verify with new examples · Stage 6: Justify algebraically.',
      'Write clear algebraic evidence — Criterion B rewards valid general rules and proofs, not guesses.',
    ],
    scoringRule: '6 investigation stages × 4 pts each = 24 pts max per team.',
  },
  {
    number: 6,
    title: 'Final Boss',
    subtitle: 'Parameterized quadratic family derivation and algebraic proof',
    durationMinutes: 15,
    maxPoints: 24,
    criterionFocus: 'Criterion B & Synthesis',
    rules: [
      'The Final Boss family equation is revealed stage-by-stage (Stages 1 to 6).',
      'Test concrete parameter values (k = 1, 2, 3) before predicting an unfamiliar k value.',
      'Derive general roots in terms of k, evaluate the discriminant Δ(k), and write a complete algebraic justification.',
      'All 6 team members must contribute their assigned stage to unlock full championship points.',
    ],
    scoringRule: '6 synthesis stages × 4 pts each = 24 pts max per team.',
  },
];

export type TeamMessageKind = 'chat' | 'hint_request' | 'method_vote' | 'cheer';

export interface TeamMessage {
  id: string;
  teamId: TeamId;
  studentId: string;
  senderName: string;
  kind: TeamMessageKind;
  text: string;
  suggestedMethod?: QuadraticTopic;
  timestamp: string;
}

export interface StudentActionPayload {
  actionType:
    | 'round1_submit'
    | 'round2_submit'
    | 'round3_submit'
    | 'round4_submit'
    | 'round5_submit'
    | 'round6_submit';
  teamId?: TeamId;
  stage?: 1 | 2 | 3 | 4 | 5 | 6;
  caseId?: string;
  rootsInput?: string;
  methodInput?: string;
  answerInput?: string;
  correctedNote?: string;
  identifiedErrorInput?: string;
  correctionInput?: string;
  workInput?: string;
  fields?: Record<string, string>;
  responseInput?: string;
}

