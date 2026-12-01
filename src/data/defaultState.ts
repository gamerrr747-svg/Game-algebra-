import {
  ALL_TOPICS,
  DifficultyLevel,
  MYPYear,
  QuadraticTopic,
  ROUNDS_META,
  Student,
  TEAM_ROLES,
  Team,
  TeamId,
  TournamentMode,
  TournamentState,
} from '../types/tournament';
import {
  FINAL_BOSS_BANK,
  generateErrorDetectiveSet,
  generateQuadraticProblem,
  generateScrambledRelayEquation,
  PATTERN_DISCOVERY_BANK,
} from '../math/quadraticEngine';

export interface RubricBand {
  level: string;
  descriptor: string;
  taskClarification: string;
}

export function getCriterionARubric(year: MYPYear): RubricBand[] {
  const yearNote =
    year === 1
      ? 'MYP Year 1 (Foundational integer quadratics)'
      : year === 3
      ? 'MYP Year 3 (Grade 8 — Standard & non-monic quadratics)'
      : 'MYP Year 5 (Extended — Parametric & rational coefficients)';
  return [
    {
      level: '0',
      descriptor: 'Does not reach a standard described by any of the descriptors below.',
      taskClarification: `${yearNote}: No valid mathematical attempt or roots recorded across rounds or exit ticket.`,
    },
    {
      level: '1–2',
      descriptor:
        'Selects appropriate mathematics when solving simple problems in familiar situations; generally applies it successfully.',
      taskClarification: `${yearNote}: Solves basic monic equations by inspection or factoring with partial accuracy; sign or substitution errors persist.`,
    },
    {
      level: '3–4',
      descriptor:
        'Selects appropriate mathematics when solving more complex problems in familiar situations; generally applies it successfully.',
      taskClarification: `${yearNote}: Correctly applies at least two methods (e.g., factoring and quadratic formula) to familiar equations and identifies basic calculation errors.`,
    },
    {
      level: '5–6',
      descriptor:
        'Selects appropriate mathematics when solving challenging problems in familiar situations; applies mathematical problem-solving techniques to recognize patterns.',
      taskClarification: `${yearNote}: Accurately solves monic and non-monic equations using factoring, formula, completing the square, and Vieta’s theorem; verifies roots reliably.`,
    },
    {
      level: '7–8',
      descriptor:
        'Selects appropriate mathematics when solving challenging problems in both familiar and unfamiliar situations; solves them correctly.',
      taskClarification: `${yearNote}: Consistently chooses the most efficient method across all four techniques, corrects complex errors with clear reasoning, and solves unfamiliar/parametric tasks.`,
    },
  ];
}

export function getCriterionBRubric(year: MYPYear): RubricBand[] {
  const yearNote =
    year === 1
      ? 'MYP Year 1 (Guided numerical patterns)'
      : year === 3
      ? 'MYP Year 3 (Grade 8 — Algebraic rules & verification)'
      : 'MYP Year 5 (General proof & discriminant analysis)';
  return [
    {
      level: '0',
      descriptor: 'Does not reach a standard described by any of the descriptors below.',
      taskClarification: `${yearNote}: No mathematical pattern observed, organized, or tested.`,
    },
    {
      level: '1–2',
      descriptor:
        'Applies, with teacher support, mathematical problem-solving techniques to discover simple patterns; states predictions consistent with patterns.',
      taskClarification: `${yearNote}: Completes specific equation cases in Round 5/6 tables and predicts the next numerical case with guidance.`,
    },
    {
      level: '3–4',
      descriptor:
        'Applies mathematical problem-solving techniques to discover simple patterns; suggests general rules consistent with findings.',
      taskClarification: `${yearNote}: Identifies relationships between roots, coefficients (b, c), and discriminant Δ; proposes a rule in words or partial algebra.`,
    },
    {
      level: '5–6',
      descriptor:
        'Selects and applies mathematical problem-solving techniques to discover complex patterns; describes patterns as general rules consistent with findings; verifies the validity of these general rules.',
      taskClarification: `${yearNote}: Formulates accurate algebraic rules (e.g. x² − (2k+1)x + k(k+1) = 0) and verifies them with new unfamiliar values of k.`,
    },
    {
      level: '7–8',
      descriptor:
        'Selects and applies mathematical problem-solving techniques to discover complex patterns; describes patterns as general rules consistent with correct findings; proves, or verifies and justifies, these general rules.',
      taskClarification: `${yearNote}: Proves the general rule algebraically via expansion/factoring/discriminant identity and justifies why the relationship holds for all k.`,
    },
  ];
}

const DEFAULT_NAMES: Record<TeamId, string[]> = {
  alpha: ['Liam Chen', 'Maya Patel', 'Noah Kim', 'Sofia Rossi', 'Ethan Brooks', 'Zoe Alvarez'],
  beta: ['Oliver Wright', 'Ava Nguyen', 'Lucas Silva', 'Chloe Dubois', 'Mateo Cruz', 'Hana Sato'],
  gamma: ['Elena Popov', 'Leo Kowalski', 'Aria Singh', 'Jonas Lind', 'Nadia Haddad', 'Owen Gallagher'],
  delta: ['Samira Ali', 'Julian Weber', 'Clara Jensen', 'Tariq Mansour', 'Freya Novak', 'Kai Tanaka'],
};

const DEFAULT_JUDGE_NAME = 'Aiden Mercer';

export function createDefaultTeams(): Record<TeamId, Team> {
  return {
    alpha: {
      id: 'alpha',
      name: 'Team Alpha',
      colorName: 'Purple',
      accentHex: '#7C5CBF',
      surfaceHex: '#EAE4FA',
      textHex: '#3B2373',
      borderHex: '#C7B8EE',
      roundScores: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      completedTasksCount: 0,
      totalTasksAttempted: 0,
      totalTasksCorrect: 0,
      completionTimestamps: {},
    },
    beta: {
      id: 'beta',
      name: 'Team Beta',
      colorName: 'Emerald Green',
      accentHex: '#2FA877',
      surfaceHex: '#DFF6EB',
      textHex: '#125439',
      borderHex: '#A7E3C6',
      roundScores: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      completedTasksCount: 0,
      totalTasksAttempted: 0,
      totalTasksCorrect: 0,
      completionTimestamps: {},
    },
    gamma: {
      id: 'gamma',
      name: 'Team Gamma',
      colorName: 'Golden Yellow',
      accentHex: '#D4A017',
      surfaceHex: '#FEF5D4',
      textHex: '#634700',
      borderHex: '#F2DA82',
      roundScores: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      completedTasksCount: 0,
      totalTasksAttempted: 0,
      totalTasksCorrect: 0,
      completionTimestamps: {},
    },
    delta: {
      id: 'delta',
      name: 'Team Delta',
      colorName: 'Coral Red',
      accentHex: '#E05A47',
      surfaceHex: '#FDE4E1',
      textHex: '#751D12',
      borderHex: '#F6B8B0',
      roundScores: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      completedTasksCount: 0,
      totalTasksAttempted: 0,
      totalTasksCorrect: 0,
      completionTimestamps: {},
    },
  };
}

export function createDefaultStudents(): Student[] {
  const students: Student[] = [];
  const teamIds: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];

  teamIds.forEach((teamId) => {
    DEFAULT_NAMES[teamId].forEach((name, idx) => {
      students.push({
        id: `stu_${teamId}_${idx + 1}`,
        name,
        teamId,
        seatIndex: idx,
        role: TEAM_ROLES[idx],
        accommodations: [],
        individualPoints: 0,
        questionsAttempted: 0,
        questionsCorrect: 0,
        explanationCount: 0,
        reasoningScore: 0,
        criterionALevel: null,
        criterionBLevel: null,
        teacherComment: '',
        criterionAEvidence: [],
        criterionBEvidence: [],
        exitTicketCompleted: false,
        exitTicketScoreA: 0,
        exitTicketAnswers: {
          q1: '',
          q2: '',
          q3: '',
          q4: '',
          critBPattern: '',
          critBRule: '',
          critBVerify: '',
          critBJustify: '',
        },
      });
    });
  });

  // 25th student: Chief Judge
  students.push({
    id: 'stu_judge_1',
    name: DEFAULT_JUDGE_NAME,
    teamId: 'judge',
    seatIndex: 0,
    role: 'Chief Judge',
    accommodations: [],
    individualPoints: 0,
    questionsAttempted: 0,
    questionsCorrect: 0,
    explanationCount: 0,
    reasoningScore: 0,
    criterionALevel: null,
    criterionBLevel: null,
    teacherComment: '',
    criterionAEvidence: [],
    criterionBEvidence: [],
    exitTicketCompleted: false,
    exitTicketScoreA: 0,
    exitTicketAnswers: {
      q1: '',
      q2: '',
      q3: '',
      q4: '',
      critBPattern: '',
      critBRule: '',
      critBVerify: '',
      critBJustify: '',
    },
  });

  return students;
}

export function buildRoundsPayload(
  students: Student[],
  difficulty: DifficultyLevel,
  enabledTopics: QuadraticTopic[],
  patternIdx = 0,
  bossIdx = 0
) {
  const teamIds: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];
  const topics = enabledTopics.length > 0 ? enabledTopics : ALL_TOPICS;

  // Round 1: 6 equations per team covering all 4 methods
  const r1Topics: QuadraticTopic[] = [
    topics[0 % topics.length],
    topics[1 % topics.length],
    topics[2 % topics.length],
    topics[3 % topics.length],
    topics[0 % topics.length],
    topics[1 % topics.length],
  ];

  const round1 = teamIds.flatMap((teamId) => {
    const teamStudents = students
      .filter((s) => s.teamId === teamId)
      .sort((a, b) => a.seatIndex - b.seatIndex);
    return teamStudents.map((stu, idx) => {
      const topic = r1Topics[idx % r1Topics.length];
      return {
        studentId: stu.id,
        teamId,
        topic,
        problem: generateQuadraticProblem(difficulty, topic),
        methodInput: topic,
        rootsInput: '',
        methodCorrect: false,
        rootsCorrect: false,
        pointsAwarded: 0,
        status: 'pending' as const,
      };
    });
  });

  // Round 2: 6-stage relay per team
  const relayStageTitles = [
    'Rewrite in standard form',
    'Identify coefficients a, b, c',
    'Select and explain method',
    'Perform algebraic transformations',
    'Determine the roots',
    'Verify roots by substitution',
  ];

  const round2 = {} as TournamentState['round2'];
  teamIds.forEach((teamId) => {
    const teamStudents = students
      .filter((s) => s.teamId === teamId)
      .sort((a, b) => a.seatIndex - b.seatIndex);
    const prob = generateQuadraticProblem(difficulty, topics[teamIds.indexOf(teamId) % topics.length]);
    round2[teamId] = {
      teamId,
      problem: prob,
      scrambledLatex: generateScrambledRelayEquation(prob),
      stages: relayStageTitles.map((title, idx) => ({
        stage: (idx + 1) as 1 | 2 | 3 | 4 | 5 | 6,
        title,
        studentId: teamStudents[idx]?.id || '',
        answerInput: '',
        correctedByTeacherOrNext: '',
        isCorrect: false,
        pointsAwarded: 0,
        status: idx === 0 ? ('active' as const) : ('pending' as const),
      })),
    };
  });

  // Round 3: Error Detective (6 cases per team)
  const round3 = teamIds.flatMap((teamId) => {
    const teamStudents = students
      .filter((s) => s.teamId === teamId)
      .sort((a, b) => a.seatIndex - b.seatIndex);
    return generateErrorDetectiveSet(
      difficulty,
      teamStudents.map((s) => s.id),
      teamId
    );
  });

  // Round 4: Method Duel (same equation across all 4 teams, solvable cleanly by all 4 methods)
  const duelProblem = generateQuadraticProblem(difficulty, 'Completing the Square', {
    forceMonic: difficulty === 'Foundation',
    forceEvenB: true,
    avoidZeroRoot: true,
  });

  const duelRoles = [
    'Factoring (3 pts)',
    'Discriminant & Formula (3 pts)',
    'Completing the Square (3 pts)',
    "Vieta's Theorem (3 pts)",
    'Verification by Substitution (2 pts)',
    'Efficiency Comparison (2 pts)',
  ];

  const teamEntries = {} as TournamentState['round4']['teamEntries'];
  teamIds.forEach((teamId) => {
    const teamStudents = students
      .filter((s) => s.teamId === teamId)
      .sort((a, b) => a.seatIndex - b.seatIndex);
    teamEntries[teamId] = teamStudents.map((stu, idx) => ({
      studentId: stu.id,
      roleLabel: duelRoles[idx],
      answerInput: '',
      workInput: '',
      isCorrect: false,
      pointsAwarded: 0,
      maxPoints: idx < 4 ? 3 : 2,
      status: 'pending' as const,
    }));
  });

  const round4 = {
    problem: duelProblem,
    teamEntries,
  };

  // Round 5: Pattern Discovery
  const patternPrompt = PATTERN_DISCOVERY_BANK[patternIdx % PATTERN_DISCOVERY_BANK.length];
  const r5StageTitles = [
    'Solve & organize examples',
    'Identify relationships',
    'Predict subsequent cases',
    'Formulate general rule',
    'Verify with new examples',
    'Justify rule algebraically',
  ];

  const r5Stages = {} as TournamentState['round5']['teamStages'];
  teamIds.forEach((teamId) => {
    const teamStudents = students
      .filter((s) => s.teamId === teamId)
      .sort((a, b) => a.seatIndex - b.seatIndex);
    r5Stages[teamId] = r5StageTitles.map((title, idx) => ({
      stage: (idx + 1) as 1 | 2 | 3 | 4 | 5 | 6,
      title,
      studentId: teamStudents[idx]?.id || '',
      tableData: idx === 0 ? patternPrompt.tableRows.map((r) => `${r.eqLatex}:`).join(' | ') : '',
      relationshipNotes: '',
      predictionInput: '',
      generalRuleInput: '',
      verificationInput: '',
      justificationInput: '',
      pointsAwarded: 0,
      status: 'pending' as const,
    }));
  });

  const round5 = {
    prompt: patternPrompt,
    teamStages: r5Stages,
  };

  // Round 6: Final Boss
  const bossPrompt = FINAL_BOSS_BANK[bossIdx % FINAL_BOSS_BANK.length];
  const r6StageTitles = [
    'Solve specific cases (k = 1, 2, 3)',
    'Identify relationship between roots',
    `Predict roots for k = ${bossPrompt.unfamiliarK}`,
    'Derive general roots in terms of k',
    'Investigate the discriminant',
    'Justify general result algebraically',
  ];

  const r6Stages = {} as TournamentState['round6']['teamStages'];
  teamIds.forEach((teamId) => {
    const teamStudents = students
      .filter((s) => s.teamId === teamId)
      .sort((a, b) => a.seatIndex - b.seatIndex);
    r6Stages[teamId] = r6StageTitles.map((title, idx) => ({
      stage: (idx + 1) as 1 | 2 | 3 | 4 | 5 | 6,
      title,
      studentId: teamStudents[idx]?.id || '',
      responseInput: '',
      pointsAwarded: 0,
      status: 'pending' as const,
    }));
  });

  const round6 = {
    prompt: bossPrompt,
    teamStages: r6Stages,
  };

  return { round1, round2, round3, round4, round5, round6 };
}

export function createInitialTournamentState(mode: TournamentMode = '80min'): TournamentState {
  const teams = createDefaultTeams();
  const students = createDefaultStudents();
  const judge = students.find((s) => s.teamId === 'judge')!;
  const roundDurations: Record<number, number> = {};
  ROUNDS_META.forEach((r) => {
    roundDurations[r.number] = r.durationMinutes * 60;
  });

  const roundsPayload = buildRoundsPayload(students, 'Standard', ALL_TOPICS, 0, 0);

  return {
    id: `ql_${Date.now()}`,
    tournamentStarted: false,
    tournamentCompleted: false,
    mode,
    currentLesson: 1,
    currentRound: 1,
    roundPhase: 'RULES_BRIEFING',
    activeSubStep: 1,
    rulesAcknowledged: false,
    difficulty: 'Standard',
    enabledTopics: [...ALL_TOPICS],
    mypYear: 3,
    timerSecondsRemaining: roundDurations[1],
    timerRunning: false,
    roundDurations,
    teams,
    students,
    chiefJudgeId: judge.id,
    judgeHistory: [{ lesson: 1, studentId: judge.id, studentName: judge.name }],
    judgeTasks: [
      {
        id: 'jt_1',
        judgeStudentId: judge.id,
        lessonNumber: 1,
        criterionATask: generateQuadraticProblem('Standard', 'Discriminant & Formula'),
        criterionAAnswer: '',
        criterionACorrect: false,
        criterionBPrompt:
          'Verify why x² − (2k+1)x + k(k+1) = 0 always has discriminant Δ = 1 regardless of k, and test k = 5.',
        criterionBResponse: '',
        criterionBVerified: false,
      },
    ],
    ...roundsPayload,
    disputes: [],
    auditLog: [],
    lastSelectedPresenter: null,
    awardOverrides: {},
  };
}
