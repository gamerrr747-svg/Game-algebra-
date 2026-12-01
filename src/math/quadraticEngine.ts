import {
  DifficultyLevel,
  ErrorType,
  FinalBossPrompt,
  PatternDiscoveryPrompt,
  QuadraticProblem,
  QuadraticTopic,
  StepByStepSolution,
} from '../types/tournament';

// ============================================================================
// 1. Exact Rational Arithmetic (No floating point drift, no eval)
// ============================================================================

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x === 0 ? 1 : x;
}

export class Fraction {
  public readonly num: number;
  public readonly den: number;

  constructor(num: number, den = 1) {
    if (den === 0) {
      throw new Error('Division by zero in Fraction');
    }
    const sign = den < 0 ? -1 : 1;
    const g = gcd(num, den);
    this.num = (sign * num) / g;
    this.den = Math.abs(den) / g;
  }

  static fromNumber(val: number): Fraction {
    if (Number.isInteger(val)) return new Fraction(val, 1);
    const str = val.toFixed(6).replace(/0+$/, '');
    const parts = str.split('.');
    if (parts.length === 1) return new Fraction(parseInt(parts[0], 10), 1);
    const decLen = parts[1].length;
    const den = Math.pow(10, decLen);
    const num = Math.round(val * den);
    return new Fraction(num, den);
  }

  add(other: Fraction): Fraction {
    return new Fraction(this.num * other.den + other.num * this.den, this.den * other.den);
  }

  sub(other: Fraction): Fraction {
    return new Fraction(this.num * other.den - other.num * this.den, this.den * other.den);
  }

  mul(other: Fraction): Fraction {
    return new Fraction(this.num * other.num, this.den * other.den);
  }

  div(other: Fraction): Fraction {
    return new Fraction(this.num * other.den, this.den * other.num);
  }

  equals(other: Fraction): boolean {
    return this.num === other.num && this.den === other.den;
  }

  toNumber(): number {
    return this.num / this.den;
  }

  toString(): string {
    if (this.den === 1) return `${this.num}`;
    return `${this.num}/${this.den}`;
  }

  toLatex(): string {
    if (this.den === 1) return `${this.num}`;
    if (this.num < 0) return `-\\frac{${Math.abs(this.num)}}{${this.den}}`;
    return `\\frac{${this.num}}{${this.den}}`;
  }
}

// ============================================================================
// 2. Safe Recursive-Descent Math Expression Parser (Zero eval)
// ============================================================================

type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenizeMath(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = input
    .replace(/√/g, 'sqrt')
    .replace(/−|–/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  while (i < s.length) {
    const ch = s[i];
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < s.length && /[0-9.]/.test(s[i])) {
        numStr += s[i++];
      }
      const val = Number(numStr);
      if (Number.isNaN(val)) throw new Error('Invalid number');
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = '';
      while (i < s.length && /[a-zA-Z]/.test(s[i])) {
        id += s[i++].toLowerCase();
      }
      tokens.push({ type: 'ident', value: id });
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    throw new Error(`Unsupported token: ${ch}`);
  }
  return tokens;
}

export function evaluateSafeNumericExpression(expr: string): number | null {
  try {
    const tokens = tokenizeMath(expr);
    if (tokens.length === 0) return null;
    let pos = 0;

    const peek = (): Token | undefined => tokens[pos];
    const consume = (): Token => tokens[pos++];

    function parseExpr(): number {
      let left = parseTerm();
      while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
        const op = (consume() as { value: string }).value;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseTerm(): number {
      let left = parsePower();
      while (
        peek() &&
        ((peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[*/]$/)) ||
          peek()?.type === 'lparen' ||
          peek()?.type === 'ident')
      ) {
        if (peek()?.type === 'op') {
          const op = (consume() as { value: string }).value;
          const right = parsePower();
          if (op === '/') {
            if (Math.abs(right) < 1e-12) throw new Error('Divide by zero');
            left = left / right;
          } else {
            left = left * right;
          }
        } else {
          // Implicit multiplication e.g. 2sqrt(5) or 2(3)
          const right = parsePower();
          left = left * right;
        }
      }
      return left;
    }

    function parsePower(): number {
      let base = parseUnary();
      if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
        consume();
        const exp = parsePower();
        base = Math.pow(base, exp);
      }
      return base;
    }

    function parseUnary(): number {
      if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
        consume();
        return -parseUnary();
      }
      if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
        consume();
        return parseUnary();
      }
      return parsePrimary();
    }

    function parsePrimary(): number {
      const tok = peek();
      if (!tok) throw new Error('Unexpected end');
      if (tok.type === 'num') {
        consume();
        return tok.value;
      }
      if (tok.type === 'ident') {
        consume();
        if (tok.value === 'sqrt') {
          if (peek()?.type === 'lparen') {
            consume();
            const val = parseExpr();
            if (peek()?.type !== 'rparen') throw new Error('Missing )');
            consume();
            if (val < 0) throw new Error('Negative sqrt');
            return Math.sqrt(val);
          }
          const val = parsePrimary();
          if (val < 0) throw new Error('Negative sqrt');
          return Math.sqrt(val);
        }
        throw new Error(`Unknown identifier ${tok.value}`);
      }
      if (tok.type === 'lparen') {
        consume();
        const val = parseExpr();
        if (peek()?.type !== 'rparen') throw new Error('Missing )');
        consume();
        return val;
      }
      throw new Error('Unexpected token');
    }

    const result = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(result)) return null;
    return result;
  } catch {
    return null;
  }
}

/**
 * Parses student root input in flexible formats:
 * - "2, 3" / "3, 2"
 * - "x = 2, x = 3" / "x1 = 1/2; x2 = -3"
 * - "{-2, 5}"
 * - "3 ± 2" or "3 +- sqrt(5)"
 * - Single repeated root "4"
 */
export function parseStudentRoots(rawInput: string): number[] {
  const cleaned = rawInput
    .trim()
    .replace(/[{}[\]]/g, '')
    .replace(/x_?[12]?\s*=/gi, '')
    .replace(/\band\b|\bor\b/gi, ',');

  if (!cleaned) return [];

  // Expand ± or +- notation
  const expandedParts: string[] = [];
  for (const part of cleaned.split(/[,;]+/)) {
    const p = part.trim();
    if (!p) continue;
    if (p.includes('±') || p.includes('+-')) {
      const plus = p.replace('±', '+').replace('+-', '+');
      const minus = p.replace('±', '-').replace('+-', '-');
      expandedParts.push(plus, minus);
    } else {
      expandedParts.push(p);
    }
  }

  const values: number[] = [];
  for (const part of expandedParts) {
    const val = evaluateSafeNumericExpression(part);
    if (val !== null) {
      values.push(val);
    } else {
      return []; // If any segment fails to parse cleanly, treat as unparseable
    }
  }
  return values;
}

/**
 * Independently verifies student roots against a*x^2 + b*x + c = 0
 * Accepts any order, equivalent fractions/decimals, and repeated roots given once or twice.
 */
export function checkStudentRoots(rawInput: string, problem: QuadraticProblem): boolean {
  const parsed = parseStudentRoots(rawInput);
  if (parsed.length === 0) return false;

  const uniqueExpected = Array.from(
    new Set(problem.numericRoots.map((r) => Math.round(r * 1e6) / 1e6))
  ).sort((x, y) => x - y);

  const uniqueGiven: number[] = [];
  for (const val of parsed) {
    const rounded = Math.round(val * 1e6) / 1e6;
    if (!uniqueGiven.some((u) => Math.abs(u - rounded) < 1e-4)) {
      uniqueGiven.push(rounded);
    }
  }
  uniqueGiven.sort((x, y) => x - y);

  if (uniqueGiven.length !== uniqueExpected.length) return false;

  // Check both equality to expected roots AND direct substitution a*x^2 + b*x + c == 0
  return uniqueExpected.every((exp, idx) => {
    const g = uniqueGiven[idx];
    const residual = problem.a * g * g + problem.b * g + problem.c;
    return Math.abs(exp - g) < 1e-4 && Math.abs(residual) < 1e-4;
  });
}

/**
 * Evaluates a quadratic expression in x at several test points to verify algebraic equivalence
 * (e.g., factored form "(x-2)(x-3)=0" or standard form "x^2 - 5x + 6 = 0")
 */
export function evaluateQuadraticInX(expr: string, xVal: number): number | null {
  // Replace x with numerical value carefully (respecting implicit multiplication like 2x or 3(x-1))
  const normalized = expr
    .replace(/=0$/i, '')
    .replace(/−|–/g, '-')
    .replace(/(\d)(x)/gi, '$1*$2')
    .replace(/\)(x)/gi, ')*$1')
    .replace(/(x)\(/gi, '$1*(')
    .replace(/\)\(/g, ')*(')
    .replace(/x/gi, `(${xVal})`);
  return evaluateSafeNumericExpression(normalized);
}

export function checkEquivalentQuadraticEquation(
  studentEquationInput: string,
  a: number,
  b: number,
  c: number
): boolean {
  const trimmed = studentEquationInput.trim();
  if (!trimmed) return false;
  let lhs = trimmed;
  let rhs = '0';
  if (trimmed.includes('=')) {
    const parts = trimmed.split('=');
    if (parts.length !== 2) return false;
    lhs = parts[0];
    rhs = parts[1];
  }

  const testPoints = [-2, -1, 0, 1, 2, 3, 5];
  const ratios: number[] = [];
  for (const x of testPoints) {
    const lVal = evaluateQuadraticInX(lhs, x);
    const rVal = evaluateQuadraticInX(rhs, x);
    if (lVal === null || rVal === null) return false;
    const studentPoly = lVal - rVal;
    const targetPoly = a * x * x + b * x + c;
    if (Math.abs(targetPoly) < 1e-6) {
      if (Math.abs(studentPoly) > 1e-4) return false;
    } else {
      ratios.push(studentPoly / targetPoly);
    }
  }
  if (ratios.length < 2) return false;
  const baseRatio = ratios[0];
  if (Math.abs(baseRatio) < 1e-6) return false;
  return ratios.every((r) => Math.abs(r - baseRatio) < 1e-4);
}

// ============================================================================
// 3. Formatting & LaTeX Builders
// ============================================================================

export function formatQuadraticLatex(a: number, b: number, c: number): string {
  const terms: string[] = [];
  if (a === 1) terms.push('x^2');
  else if (a === -1) terms.push('-x^2');
  else terms.push(`${a}x^2`);

  if (b !== 0) {
    if (b === 1) terms.push('+ x');
    else if (b === -1) terms.push('- x');
    else if (b > 0) terms.push(`+ ${b}x`);
    else terms.push(`- ${Math.abs(b)}x`);
  }

  if (c !== 0) {
    if (c > 0) terms.push(`+ ${c}`);
    else terms.push(`- ${Math.abs(c)}`);
  }

  return `${terms.join(' ')} = 0`;
}

function buildStepByStepSolutions(
  a: number,
  b: number,
  c: number,
  r1: Fraction,
  r2: Fraction
): StepByStepSolution[] {
  const disc = b * b - 4 * a * c;
  const sqrtDisc = Math.round(Math.sqrt(disc));
  const isPerfectSq = sqrtDisc * sqrtDisc === disc;

  // 1. Factoring
  const factorSteps: string[] = [];
  if (a === 1) {
    const sign1 = r1.num >= 0 ? `- ${r1.toLatex()}` : `+ ${new Fraction(-r1.num, r1.den).toLatex()}`;
    const sign2 = r2.num >= 0 ? `- ${r2.toLatex()}` : `+ ${new Fraction(-r2.num, r2.den).toLatex()}`;
    factorSteps.push(
      `\\text{Find two numbers whose sum is } ${-b} \\text{ and product is } ${c}.`,
      `(${`x ${sign1}`})(${`x ${sign2}`}) = 0`,
      `x_1 = ${r1.toLatex()}, \\quad x_2 = ${r2.toLatex()}`
    );
  } else {
    const f1Coeff = r1.den;
    const f1Const = -r1.num;
    const f2Coeff = r2.den;
    const f2Const = -r2.num;
    const leftMul = a / (f1Coeff * f2Coeff);
    const prefix = leftMul === 1 ? '' : `${leftMul}`;
    const t1 = `${f1Coeff === 1 ? '' : f1Coeff}x ${f1Const >= 0 ? `+ ${f1Const}` : `- ${Math.abs(f1Const)}`}`;
    const t2 = `${f2Coeff === 1 ? '' : f2Coeff}x ${f2Const >= 0 ? `+ ${f2Const}` : `- ${Math.abs(f2Const)}`}`;
    factorSteps.push(
      `\\text{Factor } ${formatQuadraticLatex(a, b, c)} \\text{ using ac-splitting (}ac = ${a * c}\\text{, }b = ${b}\\text{).}`,
      `${prefix}(${t1})(${t2}) = 0`,
      `x_1 = ${r1.toLatex()}, \\quad x_2 = ${r2.toLatex()}`
    );
  }

  // 2. Discriminant & Quadratic Formula
  const formulaSteps: string[] = [
    `a = ${a}, \\; b = ${b}, \\; c = ${c}`,
    `\\Delta = b^2 - 4ac = (${b})^2 - 4(${a})(${c}) = ${b * b} - ${4 * a * c} = ${disc}`,
    `x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a} = \\frac{${-b} \\pm ${isPerfectSq ? sqrtDisc : `\\sqrt{${disc}}`}}{${2 * a}}`,
    `x_1 = ${r1.toLatex()}, \\quad x_2 = ${r2.toLatex()}`,
  ];

  // 3. Completing the Square
  const p = new Fraction(b, 2 * a);
  const q = new Fraction(disc, 4 * a * a);
  const pSign = p.num >= 0 ? `+ ${p.toLatex()}` : `- ${new Fraction(-p.num, p.den).toLatex()}`;
  const ctsSteps: string[] = [
    a === 1
      ? `x^2 ${b >= 0 ? `+ ${b}x` : `- ${Math.abs(b)}x`} = ${-c}`
      : `\\text{Divide by } ${a}: \\; x^2 + ${new Fraction(b, a).toLatex()}x = ${new Fraction(-c, a).toLatex()}`,
    `\\left(x ${pSign}\\right)^2 = ${q.toLatex()}`,
    `x ${pSign} = \\pm ${isPerfectSq ? new Fraction(sqrtDisc, 2 * a).toLatex() : `\\sqrt{${q.toLatex()}}`}`,
    `x_1 = ${r1.toLatex()}, \\quad x_2 = ${r2.toLatex()}`,
  ];

  // 4. Vieta's Theorem
  const sumFrac = new Fraction(-b, a);
  const prodFrac = new Fraction(c, a);
  const vietaSteps: string[] = [
    `x_1 + x_2 = -\\frac{b}{a} = ${sumFrac.toLatex()}`,
    `x_1 \\cdot x_2 = \\frac{c}{a} = ${prodFrac.toLatex()}`,
    `\\text{Pair matching sum } ${sumFrac.toLatex()} \\text{ and product } ${prodFrac.toLatex()}: \\; x_1 = ${r1.toLatex()}, \\; x_2 = ${r2.toLatex()}`,
  ];

  return [
    { method: 'Factoring', steps: factorSteps, summary: `Roots: ${r1.toString()}, ${r2.toString()}` },
    {
      method: 'Discriminant & Formula',
      steps: formulaSteps,
      summary: `Δ = ${disc}; Roots: ${r1.toString()}, ${r2.toString()}`,
    },
    {
      method: 'Completing the Square',
      steps: ctsSteps,
      summary: `Vertex shift ${p.toString()}; Roots: ${r1.toString()}, ${r2.toString()}`,
    },
    {
      method: 'Vieta Theorem',
      steps: vietaSteps,
      summary: `Sum = ${sumFrac.toString()}, Product = ${prodFrac.toString()}`,
    },
  ];
}

// ============================================================================
// 4. Controlled Quadratic Equation Generator (Verified Independently)
// ============================================================================

function randomChoice<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function generateQuadraticProblem(
  difficulty: DifficultyLevel,
  topic: QuadraticTopic,
  options?: { forceMonic?: boolean; forceEvenB?: boolean; avoidZeroRoot?: boolean }
): QuadraticProblem {
  for (let attempt = 0; attempt < 40; attempt++) {
    let a = 1;
    let r1: Fraction;
    let r2: Fraction;

    if (difficulty === 'Foundation') {
      a = 1;
      const pool = options?.avoidZeroRoot
        ? [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6]
        : [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
      const v1 = randomChoice(pool);
      let v2 = randomChoice(pool);
      if (topic === 'Completing the Square' || options?.forceEvenB) {
        // Ensure b = -(v1+v2) is even so (b/2)^2 is an integer in Foundation
        const sameParity = pool.filter((x) => Math.abs(x + v1) % 2 === 0);
        v2 = randomChoice(sameParity.length ? sameParity : pool);
      }
      r1 = new Fraction(v1, 1);
      r2 = new Fraction(v2, 1);
    } else if (difficulty === 'Standard') {
      const useNonMonic = !options?.forceMonic && Math.random() < 0.4;
      if (useNonMonic) {
        a = randomChoice([2, 3]);
        const n1 = randomChoice([-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]);
        const n2 = randomChoice([-4, -3, -2, -1, 0, 1, 2, 3, 4]);
        r1 = new Fraction(n1, a);
        r2 = new Fraction(n2, 1);
      } else {
        a = 1;
        const pool = [-9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
        const v1 = randomChoice(pool);
        const v2 = randomChoice(pool);
        r1 = new Fraction(v1, 1);
        r2 = new Fraction(v2, 1);
      }
    } else {
      // Advanced
      const useNonMonic = !options?.forceMonic && Math.random() < 0.6;
      if (useNonMonic) {
        a = randomChoice([2, 3, 4, 5, 6]);
        const d1 = randomChoice([1, 2, 3]);
        const d2 = randomChoice([1, 2]);
        const n1 = randomChoice([-7, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 7]);
        const n2 = randomChoice([-5, -3, -2, -1, 1, 2, 3, 5]);
        r1 = new Fraction(n1, d1);
        r2 = new Fraction(n2, d2);
        // Scale a so a*(x-r1)*(x-r2) has integer coefficients
        const needed = (r1.den * r2.den) / gcd(r1.den, r2.den);
        if (a % needed !== 0) a = needed * randomChoice([1, 2]);
      } else {
        a = 1;
        const pool = [-12, -10, -9, -8, -7, -6, -5, -4, -3, -2, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
        r1 = new Fraction(randomChoice(pool), 1);
        r2 = new Fraction(randomChoice(pool), 1);
      }
    }

    // Compute exact integer coefficients: a*(x - r1)*(x - r2) = a*x^2 - a*(r1+r2)*x + a*(r1*r2)
    const sum = r1.add(r2);
    const prod = r1.mul(r2);
    const bFrac = new Fraction(-a, 1).mul(sum);
    const cFrac = new Fraction(a, 1).mul(prod);

    if (bFrac.den !== 1 || cFrac.den !== 1) continue;
    const b = bFrac.num;
    const c = cFrac.num;

    // Avoid trivial b=0, c=0
    if (b === 0 && c === 0) continue;

    // Independent exact verification: a*r^2 + b*r + c === 0
    const check1 = new Fraction(a).mul(r1).mul(r1).add(new Fraction(b).mul(r1)).add(new Fraction(c));
    const check2 = new Fraction(a).mul(r2).mul(r2).add(new Fraction(b).mul(r2)).add(new Fraction(c));
    if (check1.num !== 0 || check2.num !== 0) continue;

    const disc = b * b - 4 * a * c;
    if (disc < 0) continue;

    // Sort roots canonically
    const sortedFracs = [r1, r2].sort((u, v) => u.toNumber() - v.toNumber());
    const numericRoots = sortedFracs.map((f) => f.toNumber());
    const roots = sortedFracs.map((f) => f.toString());

    return {
      id: `q_${Math.random().toString(36).slice(2, 10)}`,
      a,
      b,
      c,
      latexEquation: formatQuadraticLatex(a, b, c),
      roots,
      numericRoots,
      discriminant: disc,
      sumOfRoots: sum.toString(),
      productOfRoots: prod.toString(),
      recommendedTopic: topic,
      difficulty,
      solutions: buildStepByStepSolutions(a, b, c, sortedFracs[0], sortedFracs[1]),
      verified: true,
    };
  }

  // Guaranteed safe fallback (verified x^2 - 5x + 6 = 0)
  const r1 = new Fraction(2);
  const r2 = new Fraction(3);
  return {
    id: `q_fallback_${Date.now()}`,
    a: 1,
    b: -5,
    c: 6,
    latexEquation: 'x^2 - 5x + 6 = 0',
    roots: ['2', '3'],
    numericRoots: [2, 3],
    discriminant: 1,
    sumOfRoots: '5',
    productOfRoots: '6',
    recommendedTopic: topic,
    difficulty,
    solutions: buildStepByStepSolutions(1, -5, 6, r1, r2),
    verified: true,
  };
}

export function generateScrambledRelayEquation(problem: QuadraticProblem): string {
  const { a, b, c } = problem;
  // Move c or bx to the RHS or wrap in simple distribution so Stage 1 must rewrite to standard form
  const rhsC = -c;
  const shift = randomChoice([1, 2, 3]);
  const aLeft = a;
  const bLeft = b + shift;
  const lhs = `${aLeft === 1 ? '' : aLeft}x^2 ${bLeft >= 0 ? `+ ${bLeft}x` : `- ${Math.abs(bLeft)}x`}`;
  const rhsTerms: string[] = [];
  rhsTerms.push(`${shift === 1 ? '' : shift}x`);
  if (rhsC > 0) rhsTerms.push(`+ ${rhsC}`);
  else if (rhsC < 0) rhsTerms.push(`- ${Math.abs(rhsC)}`);
  return `${lhs} = ${rhsTerms.join(' ')}`;
}

// ============================================================================
// 5. Round 3 Error Detective Generator (All 6 Required Error Types)
// ============================================================================

export function generateErrorDetectiveSet(
  difficulty: DifficultyLevel,
  studentIds: string[],
  teamId: 'alpha' | 'beta' | 'gamma' | 'delta'
) {
  const errorTypes: ErrorType[] = [
    'Incorrect Factorization',
    'Incorrect Discriminant',
    'Quadratic Formula Sign Error',
    'Completing the Square Error',
    'Vieta Theorem Misuse',
    'Missing or Extraneous Root',
  ];

  return errorTypes.map((errType, idx) => {
    let prob = generateQuadraticProblem(difficulty, 'Factoring', { forceMonic: true, avoidZeroRoot: true });
    let flawedSteps: string[] = [];
    let flawedConclusion = '';
    let actualErrorDescription = '';

    if (errType === 'Incorrect Factorization') {
      prob = generateQuadraticProblem(difficulty, 'Factoring', { forceMonic: true, avoidZeroRoot: true });
      const r1 = prob.numericRoots[0];
      const r2 = prob.numericRoots[1];
      // Flaw: forgot to flip signs when reading roots from factors, or used wrong signs
      flawedSteps = [
        prob.latexEquation,
        `(x ${r1 >= 0 ? `- ${r1}` : `+ ${Math.abs(r1)}`})(x ${r2 >= 0 ? `- ${r2}` : `+ ${Math.abs(r2)}`}) = 0`,
        `\\text{Therefore } x = ${-r1} \\text{ or } x = ${-r2}`,
      ];
      flawedConclusion = `${-r1}, ${-r2}`;
      actualErrorDescription = `Sign inversion error when solving linear factors: from (x - r) = 0, x equals r (not -r). Correct roots are ${prob.roots.join(' and ')}.`;
    } else if (errType === 'Incorrect Discriminant') {
      // Ensure c < 0 so 4ac is negative and student forgets double negative
      const p1 = randomChoice([1, 2, 3, 4]);
      const p2 = -randomChoice([2, 3, 4, 5]);
      const a = 1;
      const b = -(p1 + p2);
      const c = p1 * p2; // negative
      const rSorted = [p2, p1].sort((u, v) => u - v);
      prob = {
        id: `err_disc_${teamId}_${idx}`,
        a,
        b,
        c,
        latexEquation: formatQuadraticLatex(a, b, c),
        roots: rSorted.map(String),
        numericRoots: rSorted,
        discriminant: b * b - 4 * a * c,
        sumOfRoots: String(-b),
        productOfRoots: String(c),
        recommendedTopic: 'Discriminant & Formula',
        difficulty,
        solutions: buildStepByStepSolutions(a, b, c, new Fraction(rSorted[0]), new Fraction(rSorted[1])),
        verified: true,
      };
      const wrongDisc = b * b + 4 * a * c; // subtracted instead of adding -4ac
      flawedSteps = [
        prob.latexEquation,
        `\\Delta = b^2 - 4ac = (${b})^2 - 4(1)(${Math.abs(c)}) = ${b * b} - ${4 * Math.abs(c)} = ${wrongDisc}`,
        `x = \\frac{${-b} \\pm \\sqrt{${wrongDisc}}}{2}`,
      ];
      flawedConclusion = `Wrong discriminant Δ = ${wrongDisc}`;
      actualErrorDescription = `Dropped the negative sign on c = ${c} when computing Δ = b² - 4ac. Since c < 0, -4(1)(${c}) = +${4 * Math.abs(c)}, so Δ = ${prob.discriminant}.`;
    } else if (errType === 'Quadratic Formula Sign Error') {
      // b is negative, student writes b instead of -b in numerator
      const p1 = randomChoice([2, 3, 4]);
      const p2 = randomChoice([5, 6, 7]);
      const a = 1;
      const b = -(p1 + p2); // negative
      const c = p1 * p2;
      const rSorted = [p1, p2].sort((u, v) => u - v);
      prob = {
        id: `err_qfsign_${teamId}_${idx}`,
        a,
        b,
        c,
        latexEquation: formatQuadraticLatex(a, b, c),
        roots: rSorted.map(String),
        numericRoots: rSorted,
        discriminant: b * b - 4 * a * c,
        sumOfRoots: String(-b),
        productOfRoots: String(c),
        recommendedTopic: 'Discriminant & Formula',
        difficulty,
        solutions: buildStepByStepSolutions(a, b, c, new Fraction(rSorted[0]), new Fraction(rSorted[1])),
        verified: true,
      };
      const sqrtD = Math.round(Math.sqrt(prob.discriminant));
      flawedSteps = [
        prob.latexEquation,
        `x = \\frac{b \\pm \\sqrt{b^2 - 4ac}}{2a} = \\frac{${b} \\pm ${sqrtD}}{2}`,
        `x_1 = ${(b - sqrtD) / 2}, \\quad x_2 = ${(b + sqrtD) / 2}`,
      ];
      flawedConclusion = `${(b - sqrtD) / 2}, ${(b + sqrtD) / 2}`;
      actualErrorDescription = `Used +b (${b}) instead of -b (${-b}) in the quadratic formula. Correct roots are ${prob.roots.join(' and ')}.`;
    } else if (errType === 'Completing the Square Error') {
      const p1 = randomChoice([1, 2, 3]);
      const p2 = p1 + randomChoice([2, 4]); // even sum/difference
      const a = 1;
      const b = -(p1 + p2);
      const c = p1 * p2;
      const halfB = b / 2;
      const sqHalfB = halfB * halfB;
      const rSorted = [p1, p2].sort((u, v) => u - v);
      prob = {
        id: `err_cts_${teamId}_${idx}`,
        a,
        b,
        c,
        latexEquation: formatQuadraticLatex(a, b, c),
        roots: rSorted.map(String),
        numericRoots: rSorted,
        discriminant: b * b - 4 * a * c,
        sumOfRoots: String(-b),
        productOfRoots: String(c),
        recommendedTopic: 'Completing the Square',
        difficulty,
        solutions: buildStepByStepSolutions(a, b, c, new Fraction(rSorted[0]), new Fraction(rSorted[1])),
        verified: true,
      };
      flawedSteps = [
        prob.latexEquation,
        `x^2 ${b}x = ${-c}`,
        `x^2 ${b}x + ${sqHalfB} = ${-c} \\quad \\text{(added } ${sqHalfB} \\text{ to left side only)}`,
        `(x ${halfB >= 0 ? `+ ${halfB}` : `- ${Math.abs(halfB)}`})^2 = ${-c}`,
      ];
      flawedConclusion = `Forgot to add ${sqHalfB} to RHS`;
      actualErrorDescription = `Added (b/2)² = ${sqHalfB} to the left-hand side without adding ${sqHalfB} to the right-hand side. RHS should be ${-c} + ${sqHalfB} = ${-c + sqHalfB}.`;
    } else if (errType === 'Vieta Theorem Misuse') {
      prob = generateQuadraticProblem(difficulty, 'Vieta Theorem', { forceMonic: true, avoidZeroRoot: true });
      const { a, b, c } = prob;
      flawedSteps = [
        prob.latexEquation,
        `\\text{By Vieta's theorem: } x_1 + x_2 = \\frac{b}{a} = ${b}, \\quad x_1 x_2 = ${c}`,
        `\\text{Roots must be } ${-prob.numericRoots[0]} \\text{ and } ${-prob.numericRoots[1]}`,
      ];
      flawedConclusion = `${-prob.numericRoots[0]}, ${-prob.numericRoots[1]}`;
      actualErrorDescription = `Vieta's sum formula is x₁ + x₂ = -b/a (${-b / a}), not +b/a (${b / a}). Correct roots are ${prob.roots.join(' and ')}.`;
    } else {
      // Missing or Extraneous Root: x^2 - kx = 0 -> dividing both sides by x loses x = 0
      const k = randomChoice([3, 4, 5, 6, 7, -4, -5]);
      const a = 1;
      const b = -k;
      const c = 0;
      const rSorted = [0, k].sort((u, v) => u - v);
      prob = {
        id: `err_missing_${teamId}_${idx}`,
        a,
        b,
        c,
        latexEquation: formatQuadraticLatex(a, b, c),
        roots: rSorted.map(String),
        numericRoots: rSorted,
        discriminant: b * b,
        sumOfRoots: String(k),
        productOfRoots: '0',
        recommendedTopic: 'Factoring',
        difficulty,
        solutions: buildStepByStepSolutions(a, b, c, new Fraction(rSorted[0]), new Fraction(rSorted[1])),
        verified: true,
      };
      flawedSteps = [
        `${prob.latexEquation}`,
        `x^2 = ${k}x`,
        `\\text{Divide both sides by } x: \\; x = ${k}`,
      ];
      flawedConclusion = `Only x = ${k}`;
      actualErrorDescription = `Dividing both sides by variable x eliminates the solution x = 0. Factoring x(x - ${k}) = 0 yields both x = 0 and x = ${k}.`;
    }

    return {
      id: `ed_${teamId}_${idx}`,
      studentId: studentIds[idx],
      teamId,
      errorType: errType,
      problem: prob,
      flawedStepsLatex: flawedSteps,
      flawedConclusion,
      actualErrorDescription,
      identifiedErrorInput: '',
      correctionInput: '',
      identifiedCorrectly: false,
      correctedAndExplained: false,
      pointsAwarded: 0,
      status: 'pending' as const,
    };
  });
}

// ============================================================================
// 6. Round 5 (Pattern Discovery) & Round 6 (Final Boss) Investigation Banks
// ============================================================================

export const PATTERN_DISCOVERY_BANK: PatternDiscoveryPrompt[] = [
  {
    id: 'pat_consecutive_roots',
    title: 'Consecutive Integer Roots & Coefficient Growth',
    patternTheme: 'Consecutive integer roots',
    examplesLatex: ['x^2 - 5x + 6 = 0', 'x^2 - 7x + 12 = 0', 'x^2 - 9x + 20 = 0'],
    tableRows: [
      { eqLatex: 'x^2 - 5x + 6 = 0', r1: '2', r2: '3', bCoeff: '-5', cCoeff: '6', sum: '5', product: '6', discriminant: '1' },
      { eqLatex: 'x^2 - 7x + 12 = 0', r1: '3', r2: '4', bCoeff: '-7', cCoeff: '12', sum: '7', product: '12', discriminant: '1' },
      { eqLatex: 'x^2 - 9x + 20 = 0', r1: '4', r2: '5', bCoeff: '-9', cCoeff: '20', sum: '9', product: '20', discriminant: '1' },
    ],
    predictionPrompt: 'Predict the next equation in this sequence (with roots 5 and 6) and the 10th equation (starting from n = 2).',
    expectedPredictionAnswer: 'x^2 - 11x + 30 = 0',
    generalRuleHint: 'Let the smaller root be n and the larger root be n + 1.',
    expectedGeneralRuleSummary: 'x² − (2n + 1)x + n(n + 1) = 0 has roots n and n + 1, and discriminant Δ = 1.',
    verificationPrompt: 'Verify your general rule with n = 8 (or n = -4) by substituting the predicted roots back into the equation.',
    algebraicJustificationSummary:
      '(x - n)(x - (n + 1)) = x² - (2n + 1)x + n(n + 1). Also Δ = (-(2n+1))² - 4(1)(n²+n) = 4n² + 4n + 1 - 4n² - 4n = 1, proving the roots always differ by √Δ = 1.',
  },
  {
    id: 'pat_fixed_diff',
    title: 'Roots Differing by a Fixed Constant d = 3',
    patternTheme: 'Roots differing by a fixed number',
    examplesLatex: ['x^2 - 5x + 4 = 0', 'x^2 - 7x + 10 = 0', 'x^2 - 9x + 18 = 0'],
    tableRows: [
      { eqLatex: 'x^2 - 5x + 4 = 0', r1: '1', r2: '4', bCoeff: '-5', cCoeff: '4', sum: '5', product: '4', discriminant: '9' },
      { eqLatex: 'x^2 - 7x + 10 = 0', r1: '2', r2: '5', bCoeff: '-7', cCoeff: '10', sum: '7', product: '10', discriminant: '9' },
      { eqLatex: 'x^2 - 9x + 18 = 0', r1: '3', r2: '6', bCoeff: '-9', cCoeff: '18', sum: '9', product: '18', discriminant: '9' },
    ],
    predictionPrompt: 'Predict the 4th equation in this sequence (roots 4 and 7) and its discriminant.',
    expectedPredictionAnswer: 'x^2 - 11x + 28 = 0',
    generalRuleHint: 'Let the roots be n and n + 3.',
    expectedGeneralRuleSummary: 'x² − (2n + 3)x + n(n + 3) = 0 has roots n and n + 3, with constant discriminant Δ = 9 = 3².',
    verificationPrompt: 'Test your rule with n = 6 (roots 6 and 9) and confirm Δ = 9.',
    algebraicJustificationSummary:
      '(x - n)(x - (n + 3)) = x² - (2n + 3)x + n(n + 3). Δ = (2n + 3)² - 4n(n + 3) = 4n² + 12n + 9 - 4n² - 12n = 9 = d².',
  },
  {
    id: 'pat_opposite_roots',
    title: 'Opposite Roots & Vanishing Linear Term',
    patternTheme: 'Opposite roots',
    examplesLatex: ['x^2 - 4 = 0', 'x^2 - 9 = 0', 'x^2 - 16 = 0'],
    tableRows: [
      { eqLatex: 'x^2 - 4 = 0', r1: '-2', r2: '2', bCoeff: '0', cCoeff: '-4', sum: '0', product: '-4', discriminant: '16' },
      { eqLatex: 'x^2 - 9 = 0', r1: '-3', r2: '3', bCoeff: '0', cCoeff: '-9', sum: '0', product: '-9', discriminant: '36' },
      { eqLatex: 'x^2 - 16 = 0', r1: '-4', r2: '4', bCoeff: '0', cCoeff: '-16', sum: '0', product: '-16', discriminant: '64' },
    ],
    predictionPrompt: 'Predict the next two equations in the sequence and explain what happens to b and Δ.',
    expectedPredictionAnswer: 'x^2 - 25 = 0',
    generalRuleHint: 'Let the roots be −k and +k.',
    expectedGeneralRuleSummary: 'x² − k² = 0 has opposite roots ±k, coefficient b = 0, and Δ = 4k².',
    verificationPrompt: 'Verify your rule for k = 7 (roots -7 and 7).',
    algebraicJustificationSummary:
      '(x - k)(x + k) = x² - k². By Vieta, x₁ + x₂ = -b/a = 0 implies b = 0, and Δ = 0² - 4(1)(-k²) = 4k².',
  },
  {
    id: 'pat_repeated_roots',
    title: 'Repeated Roots & Perfect Square Trinomials',
    patternTheme: 'Repeated roots and discriminant zero',
    examplesLatex: ['x^2 - 2x + 1 = 0', 'x^2 - 4x + 4 = 0', 'x^2 - 6x + 9 = 0'],
    tableRows: [
      { eqLatex: 'x^2 - 2x + 1 = 0', r1: '1', r2: '1', bCoeff: '-2', cCoeff: '1', sum: '2', product: '1', discriminant: '0' },
      { eqLatex: 'x^2 - 4x + 4 = 0', r1: '2', r2: '2', bCoeff: '-4', cCoeff: '4', sum: '4', product: '4', discriminant: '0' },
      { eqLatex: 'x^2 - 6x + 9 = 0', r1: '3', r2: '3', bCoeff: '-6', cCoeff: '9', sum: '6', product: '9', discriminant: '0' },
    ],
    predictionPrompt: 'Predict the 4th and 5th equations in this sequence and state their discriminants.',
    expectedPredictionAnswer: 'x^2 - 8x + 16 = 0',
    generalRuleHint: 'Let the repeated root be k.',
    expectedGeneralRuleSummary: 'x² − 2kx + k² = 0 has a single repeated root x = k and Δ = 0, meaning c = (b/2)².',
    verificationPrompt: 'Verify with k = 9 and also test k = -5.',
    algebraicJustificationSummary:
      '(x - k)² = x² - 2kx + k². Its discriminant is Δ = (-2k)² - 4(1)(k²) = 4k² - 4k² = 0, confirming a unique repeated root.',
  },
];

export const FINAL_BOSS_BANK: FinalBossPrompt[] = [
  {
    id: 'boss_consecutive_family',
    title: 'The Consecutive Parameter Family',
    familyLatex: 'x^2 - (2k + 1)x + k(k + 1) = 0',
    casesK: [1, 2, 3],
    casesLatex: ['x^2 - 3x + 2 = 0', 'x^2 - 5x + 6 = 0', 'x^2 - 7x + 12 = 0'],
    casesRoots: [
      ['1', '2'],
      ['2', '3'],
      ['3', '4'],
    ],
    unfamiliarK: 15,
    unfamiliarExpectedRoots: ['15', '16'],
    generalRootsLatex: 'x_1 = k, \\quad x_2 = k + 1',
    discriminantFormulaLatex: '\\Delta = (2k+1)^2 - 4k(k+1) = 1',
    justificationKey:
      'Factoring yields (x - k)(x - (k + 1)) = 0; expanding gives x² - (2k + 1)x + k(k + 1). Discriminant Δ = 4k² + 4k + 1 - 4k² - 4k = 1 > 0 for all real k, guaranteeing two distinct real roots differing by 1.',
  },
  {
    id: 'boss_symmetric_shift',
    title: 'The Balanced Gap Family',
    familyLatex: 'x^2 - 2kx + (k^2 - 1) = 0',
    casesK: [2, 3, 4],
    casesLatex: ['x^2 - 4x + 3 = 0', 'x^2 - 6x + 8 = 0', 'x^2 - 8x + 15 = 0'],
    casesRoots: [
      ['1', '3'],
      ['2', '4'],
      ['3', '5'],
    ],
    unfamiliarK: 12,
    unfamiliarExpectedRoots: ['11', '13'],
    generalRootsLatex: 'x_1 = k - 1, \\quad x_2 = k + 1',
    discriminantFormulaLatex: '\\Delta = (-2k)^2 - 4(k^2 - 1) = 4',
    justificationKey:
      'Completing the square gives (x - k)² = 1, so x - k = ±1 and x = k ± 1. Discriminant Δ = 4k² - 4k² + 4 = 4, always positive.',
  },
  {
    id: 'boss_reciprocal_family',
    title: 'The Reciprocal Non-Monic Family',
    familyLatex: 'kx^2 - (k^2 + 1)x + k = 0 \\quad (k \\neq 0)',
    casesK: [2, 3, 4],
    casesLatex: ['2x^2 - 5x + 2 = 0', '3x^2 - 10x + 3 = 0', '4x^2 - 17x + 4 = 0'],
    casesRoots: [
      ['1/2', '2'],
      ['1/3', '3'],
      ['1/4', '4'],
    ],
    unfamiliarK: 9,
    unfamiliarExpectedRoots: ['1/9', '9'],
    generalRootsLatex: 'x_1 = \\frac{1}{k}, \\quad x_2 = k',
    discriminantFormulaLatex: '\\Delta = (k^2 + 1)^2 - 4k^2 = (k^2 - 1)^2',
    justificationKey:
      'Factoring gives (kx - 1)(x - k) = 0. Also by Vieta, product of roots = k/k = 1 (reciprocals) and sum = (k²+1)/k = k + 1/k. Δ = k⁴ + 2k² + 1 - 4k² = (k² - 1)² ≥ 0.',
  },
];
