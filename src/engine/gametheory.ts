import type { EngineContext, HeroId } from './types';
import { familiarityAdj, getCell } from './scoring';

/**
 * Optional advanced mode. Treats the strategic scores as the payoff of a ZERO-SUM game
 * (what I gain the opponent loses). The scores are strategic ratings, not win probabilities,
 * so the numbers below are "recommended selection frequencies", not guarantees.
 */

export interface ZeroSumSolution {
  /** value of the game for the row player (me) */
  value: number;
  rowStrategy: number[];
  colStrategy: number[];
  /** true when the equilibrium is a single pure strategy for me */
  pure: boolean;
}

const EPS = 1e-9;

/** Solve A x = b by Gaussian elimination with partial pivoting. Returns null if singular. */
function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < EPS) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

function subsets(n: number, k: number): number[][] {
  const out: number[][] = [];
  const rec = (start: number, cur: number[]) => {
    if (cur.length === k) { out.push([...cur]); return; }
    for (let i = start; i < n; i++) { cur.push(i); rec(i + 1, cur); cur.pop(); }
  };
  rec(0, []);
  return out;
}

/** Exact solution of a small zero-sum matrix game by support enumeration (fast for 2x2 and 3x3). */
export function solveZeroSum(A: number[][]): ZeroSumSolution {
  const m = A.length, n = A[0].length;
  const maxK = Math.min(m, n);
  for (let k = 1; k <= maxK; k++) {
    for (const S of subsets(m, k)) {
      for (const T of subsets(n, k)) {
        // column player mixes over T so every row in S earns the same value v:   sum_j q_j A[i][j] = v, sum q = 1
        const sysQ: number[][] = [], rhsQ: number[] = [];
        for (const i of S) { sysQ.push([...T.map((j) => A[i][j]), -1]); rhsQ.push(0); }
        sysQ.push([...T.map(() => 1), 0]); rhsQ.push(1);
        const solQ = solveLinear(sysQ, rhsQ);
        // row player mixes over S so every column in T gives the same value v:   sum_i p_i A[i][j] = v, sum p = 1
        const sysP: number[][] = [], rhsP: number[] = [];
        for (const j of T) { sysP.push([...S.map((i) => A[i][j]), -1]); rhsP.push(0); }
        sysP.push([...S.map(() => 1), 0]); rhsP.push(1);
        const solP = solveLinear(sysP, rhsP);
        if (!solQ || !solP) continue;
        const q = solQ.slice(0, k), p = solP.slice(0, k);
        const vq = solQ[k], vp = solP[k];
        if (Math.abs(vq - vp) > 1e-6) continue;
        if (q.some((x) => x < -EPS) || p.some((x) => x < -EPS)) continue;
        const row = Array(m).fill(0), col = Array(n).fill(0);
        S.forEach((i, idx) => { row[i] = Math.max(0, p[idx]); });
        T.forEach((j, idx) => { col[j] = Math.max(0, q[idx]); });
        const v = vq;
        // no profitable deviation outside the supports
        let ok = true;
        for (let i = 0; i < m && ok; i++) {
          const pay = col.reduce((s, qj, j) => s + qj * A[i][j], 0);
          if (pay > v + 1e-6) ok = false;
        }
        for (let j = 0; j < n && ok; j++) {
          const pay = row.reduce((s, pi, i) => s + pi * A[i][j], 0);
          if (pay < v - 1e-6) ok = false;
        }
        if (!ok) continue;
        return { value: v, rowStrategy: row, colStrategy: col, pure: row.filter((x) => x > 1e-6).length === 1 };
      }
    }
  }
  return fictitiousPlay(A);
}

/** Fallback for degenerate matrices. */
function fictitiousPlay(A: number[][], rounds = 20000): ZeroSumSolution {
  const m = A.length, n = A[0].length;
  const rc = Array(m).fill(0), cc = Array(n).fill(0);
  const rowPay = Array(m).fill(0), colPay = Array(n).fill(0);
  let i = 0, j = 0;
  for (let t = 0; t < rounds; t++) {
    rc[i]++; cc[j]++;
    for (let a = 0; a < m; a++) rowPay[a] += A[a][j];
    for (let b = 0; b < n; b++) colPay[b] += A[i][b];
    i = rowPay.indexOf(Math.max(...rowPay));
    j = colPay.indexOf(Math.min(...colPay));
  }
  const row = rc.map((x) => x / rounds), col = cc.map((x) => x / rounds);
  const lower = Math.min(...Array.from({ length: n }, (_, b) => row.reduce((s, p, a) => s + p * A[a][b], 0)));
  const upper = Math.max(...Array.from({ length: m }, (_, a) => col.reduce((s, q, b) => s + q * A[a][b], 0)));
  return { value: (lower + upper) / 2, rowStrategy: row, colStrategy: col, pure: row.filter((x) => x > 0.999).length === 1 };
}

/** ---------- the 2x2 selection game ---------- */

export interface FinalGame {
  myHeroes: HeroId[];
  oppHeroes: HeroId[];
  matrix: number[][]; // [my hero][their hero], score + my familiarity adjustment
  solution: ZeroSumSolution;
  /** per pure pick: how much it loses against a best-responding opponent versus the equilibrium value */
  exploitability: number[];
  /** best pure pick against a worst-case opponent (maximin) */
  maximinIndex: number;
}

export function finalGame(myHeroes: HeroId[], oppHeroes: HeroId[], ctx: EngineContext): FinalGame {
  const matrix = myHeroes.map((me) => oppHeroes.map((t) => {
    const c = getCell(me, t, ctx);
    return (c.excluded ? 50 : c.score) + familiarityAdj(ctx.familiarity[me]);
  }));
  const solution = solveZeroSum(matrix);
  const exploitability = matrix.map((row) => Math.max(0, solution.value - Math.min(...row)));
  const worsts = matrix.map((r) => Math.min(...r));
  const maximinIndex = worsts.indexOf(Math.max(...worsts));
  return { myHeroes, oppHeroes, matrix, solution, exploitability, maximinIndex };
}

/** ---------- the 3x3 simultaneous ban game ---------- */

export interface BanGame {
  /** rows = which opposing hero I ban, cols = which of my heroes they ban */
  matrix: number[][];
  mine: HeroId[];
  opp: HeroId[];
  solution: ZeroSumSolution;
  /** exploitability of each pure ban */
  exploitability: number[];
}

export function banGame(mine: HeroId[], opp: HeroId[], ctx: EngineContext): BanGame {
  const matrix = opp.map((myBan) => mine.map((theirBan) => {
    const myRem = mine.filter((h) => h !== theirBan);
    const oppRem = opp.filter((h) => h !== myBan);
    return finalGame(myRem, oppRem, ctx).solution.value;
  }));
  const solution = solveZeroSum(matrix);
  const exploitability = matrix.map((row) => Math.max(0, solution.value - Math.min(...row)));
  return { matrix, mine, opp, solution, exploitability };
}
