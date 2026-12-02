import writeXlsxFile, { type Sheet, type SheetData } from 'write-excel-file/browser';
import { getStudentDisplayName } from '../data/defaultState';
import { ROUNDS_META, TeamId, TournamentState } from '../types/tournament';

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function exportTournamentXLSX(state: TournamentState): Promise<void> {
  const teamIds: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];

  const teamData: SheetData = [
    [
      { value: 'Team', fontWeight: 'bold' },
      { value: 'R1 (12)', fontWeight: 'bold' },
      { value: 'R2 (12)', fontWeight: 'bold' },
      { value: 'R3 (12)', fontWeight: 'bold' },
      { value: 'R4 (16)', fontWeight: 'bold' },
      { value: 'R5 (24)', fontWeight: 'bold' },
      { value: 'R6 (24)', fontWeight: 'bold' },
      { value: 'Total (100)', fontWeight: 'bold' },
      { value: 'Accuracy %', fontWeight: 'bold' },
    ],
  ];

  teamIds.forEach((tid) => {
    const t = state.teams[tid];
    const total = ROUNDS_META.reduce((acc, r) => acc + (t.roundScores[r.number] || 0), 0);
    const accPct =
      t.totalTasksAttempted > 0
        ? Math.round((t.totalTasksCorrect / t.totalTasksAttempted) * 100)
        : 0;
    teamData.push([
      { type: String, value: t.name },
      { type: Number, value: t.roundScores[1] || 0 },
      { type: Number, value: t.roundScores[2] || 0 },
      { type: Number, value: t.roundScores[3] || 0 },
      { type: Number, value: t.roundScores[4] || 0 },
      { type: Number, value: t.roundScores[5] || 0 },
      { type: Number, value: t.roundScores[6] || 0 },
      { type: Number, value: total, fontWeight: 'bold' },
      { type: String, value: `${accPct}%` },
    ]);
  });

  const studentData: SheetData = [
    [
      { value: 'Group', fontWeight: 'bold' },
      { value: 'Seat', fontWeight: 'bold' },
      { value: 'Student Name', fontWeight: 'bold' },
      { value: 'Role', fontWeight: 'bold' },
      { value: 'Individual Points', fontWeight: 'bold' },
      { value: 'Attempted', fontWeight: 'bold' },
      { value: 'Correct', fontWeight: 'bold' },
      { value: 'Exit Ticket (Crit A / 4)', fontWeight: 'bold' },
      { value: 'MYP Criterion A (0-8)', fontWeight: 'bold' },
      { value: 'MYP Criterion B (0-8)', fontWeight: 'bold' },
      { value: 'Teacher Comment', fontWeight: 'bold' },
    ],
  ];

  state.students.forEach((stu) => {
    const teamLabel = stu.teamId === 'judge' ? 'Chief Judge' : state.teams[stu.teamId].name;
    studentData.push([
      { type: String, value: teamLabel },
      { type: String, value: stu.teamId === 'judge' ? 'Judge' : `#${stu.seatIndex + 1}` },
      { type: String, value: getStudentDisplayName(stu) },
      { type: String, value: stu.role },
      { type: Number, value: stu.individualPoints },
      { type: Number, value: stu.questionsAttempted },
      { type: Number, value: stu.questionsCorrect },
      { type: Number, value: stu.exitTicketScoreA },
      { type: String, value: stu.criterionALevel !== null ? String(stu.criterionALevel) : 'Pending' },
      { type: String, value: stu.criterionBLevel !== null ? String(stu.criterionBLevel) : 'Pending' },
      { type: String, value: stu.teacherComment || '' },
    ]);
  });

  const round1Data: SheetData = [
    [
      { value: 'Group', fontWeight: 'bold' },
      { value: 'Student', fontWeight: 'bold' },
      { value: 'Topic', fontWeight: 'bold' },
      { value: 'Equation', fontWeight: 'bold' },
      { value: 'Correct Roots', fontWeight: 'bold' },
      { value: 'Student Answer', fontWeight: 'bold' },
      { value: 'Points', fontWeight: 'bold' },
    ],
  ];

  state.round1.forEach((item) => {
    const stu = state.students.find((s) => s.id === item.studentId);
    round1Data.push([
      { type: String, value: state.teams[item.teamId].name },
      { type: String, value: stu ? getStudentDisplayName(stu) : item.studentId },
      { type: String, value: item.topic },
      { type: String, value: item.problem.latexEquation },
      { type: String, value: item.problem.roots.join(', ') },
      { type: String, value: item.rootsInput || '' },
      { type: Number, value: item.pointsAwarded },
    ]);
  });

  const sheets: Sheet<Blob>[] = [
    {
      sheet: 'Team Standings',
      data: teamData,
      columns: [
        { width: 22 },
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 12 },
        { width: 12 },
      ],
    },
    {
      sheet: 'Students & MYP',
      data: studentData,
      columns: [
        { width: 20 },
        { width: 8 },
        { width: 20 },
        { width: 16 },
        { width: 16 },
        { width: 12 },
        { width: 10 },
        { width: 20 },
        { width: 20 },
        { width: 20 },
        { width: 28 },
      ],
    },
    {
      sheet: 'Round 1 Tasks',
      data: round1Data,
      columns: [
        { width: 20 },
        { width: 18 },
        { width: 24 },
        { width: 24 },
        { width: 16 },
        { width: 18 },
        { width: 10 },
      ],
    },
  ];

  await writeXlsxFile(sheets).toFile(`quadratic-league-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportTournamentCSV(state: TournamentState): void {
  const rows: string[][] = [];

  rows.push(['QUADRATIC LEAGUE — MYP MATHEMATICS CHAMPIONSHIP REPORT']);
  rows.push(['Mode', state.mode === '80min' ? '80-Minute (2 Lessons)' : '120-Minute (3 Lessons)', 'MYP Year', `Year ${state.mypYear}`, 'Difficulty', state.difficulty]);
  rows.push([]);

  rows.push(['TEAM LEADERBOARD']);
  rows.push([
    'Team',
    'R1 (12)',
    'R2 (12)',
    'R3 (12)',
    'R4 (16)',
    'R5 (24)',
    'R6 (24)',
    'Total Game Points (100)',
    'Accuracy %',
  ]);

  const teamIds: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];
  teamIds.forEach((tid) => {
    const t = state.teams[tid];
    const total = ROUNDS_META.reduce((acc, r) => acc + (t.roundScores[r.number] || 0), 0);
    const accPct =
      t.totalTasksAttempted > 0
        ? Math.round((t.totalTasksCorrect / t.totalTasksAttempted) * 100)
        : 0;
    rows.push([
      t.name,
      String(t.roundScores[1] || 0),
      String(t.roundScores[2] || 0),
      String(t.roundScores[3] || 0),
      String(t.roundScores[4] || 0),
      String(t.roundScores[5] || 0),
      String(t.roundScores[6] || 0),
      String(total),
      `${accPct}%`,
    ]);
  });

  rows.push([]);
  rows.push(['INDIVIDUAL STUDENT PARTICIPATION & MYP ASSESSMENT']);
  rows.push([
    'Student Name',
    'Team',
    'Current Role',
    'Individual Points',
    'Attempted',
    'Correct',
    'Explanations',
    'Exit Ticket (Crit A / 4)',
    'MYP Criterion A (0-8)',
    'MYP Criterion B (0-8)',
    'Accommodations',
    'Teacher Comment',
  ]);

  state.students.forEach((stu) => {
    const teamLabel = stu.teamId === 'judge' ? 'Chief Judge' : state.teams[stu.teamId].name;
    rows.push([
      getStudentDisplayName(stu),
      teamLabel,
      stu.role,
      String(stu.individualPoints),
      String(stu.questionsAttempted),
      String(stu.questionsCorrect),
      String(stu.explanationCount),
      String(stu.exitTicketScoreA),
      stu.criterionALevel !== null ? String(stu.criterionALevel) : 'Pending Teacher Review',
      stu.criterionBLevel !== null ? String(stu.criterionBLevel) : 'Pending Teacher Review',
      stu.accommodations.join('; ') || 'None',
      stu.teacherComment || '',
    ]);
  });

  const csvContent = rows
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `quadratic-league-results-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportStandaloneReportHTML(state: TournamentState): void {
  const teamIds: TeamId[] = ['alpha', 'beta', 'gamma', 'delta'];
  const teamRows = teamIds
    .map((tid) => {
      const t = state.teams[tid];
      const total = ROUNDS_META.reduce((sum, r) => sum + (t.roundScores[r.number] || 0), 0);
      return `<tr>
        <td><strong>${escapeHtml(t.name)}</strong></td>
        <td>${t.roundScores[1] || 0}</td>
        <td>${t.roundScores[2] || 0}</td>
        <td>${t.roundScores[3] || 0}</td>
        <td>${t.roundScores[4] || 0}</td>
        <td>${t.roundScores[5] || 0}</td>
        <td>${t.roundScores[6] || 0}</td>
        <td><strong>${total} / 100</strong></td>
      </tr>`;
    })
    .join('');

  const studentRows = state.students
    .map((s) => {
      const teamLabel = s.teamId === 'judge' ? 'Chief Judge' : state.teams[s.teamId].name;
      return `<tr>
        <td>${escapeHtml(getStudentDisplayName(s))}</td>
        <td>${escapeHtml(teamLabel)}</td>
        <td>${escapeHtml(s.role)}</td>
        <td>${s.individualPoints}</td>
        <td>${s.questionsCorrect}/${s.questionsAttempted}</td>
        <td>${s.criterionALevel !== null ? s.criterionALevel : 'Pending'}</td>
        <td>${s.criterionBLevel !== null ? s.criterionBLevel : 'Pending'}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Quadratic League — Offline Snapshot Report</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #FDFBF7; color: #121E36; max-width: 1000px; margin: 40px auto; padding: 0 24px; }
  h1, h2 { color: #121E36; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0 32px; background: #fff; }
  th, td { border: 1px solid #E4E1D6; padding: 10px 12px; text-align: left; font-size: 14px; }
  th { background: #F3F1EA; }
  .note { color: #4A5873; font-size: 13px; }
</style>
</head>
<body>
  <h1>Quadratic League — MYP Mathematics Championship Snapshot</h1>
  <p class="note">Generated ${new Date().toLocaleString()} · Mode: ${state.mode} · MYP Year ${state.mypYear} · Note: Tournament game points are never automatically converted into official MYP achievement levels.</p>
  <h2>Team Standings</h2>
  <table>
    <thead><tr><th>Team</th><th>R1</th><th>R2</th><th>R3</th><th>R4</th><th>R5</th><th>R6</th><th>Total</th></tr></thead>
    <tbody>${teamRows}</tbody>
  </table>
  <h2>Individual Student Participation &amp; MYP Levels</h2>
  <table>
    <thead><tr><th>Student</th><th>Team</th><th>Role</th><th>Indiv. Pts</th><th>Accuracy</th><th>Criterion A (0-8)</th><th>Criterion B (0-8)</th></tr></thead>
    <tbody>${studentRows}</tbody>
  </table>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `quadratic-league-snapshot-${new Date().toISOString().slice(0, 10)}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
