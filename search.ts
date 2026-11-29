// Two-phase solver (Kociemba): IDA* phase 1 into G1, then IDA* phase 2 to solved.
// Budget is a fixed NODE count (never the wall clock), so two runs are identical.
// Strategy per cube, per UD-axis orientation:
//   stage 1 (guarantee): minimal phase-1 depth, a few prefixes, phase 2 capped
//     -> always a valid solution (~20-24 moves);
//   stage 2 (optimise): for total T = 14, 15, ... enumerate phase-1 prefixes at
//     every depth d and test phase 2 capped at T-d (small) -> near-optimal totals.
// Tries three orientations of the UD axis and keeps the shortest solution.
import { applyMoves, cubieFromFacelets, type Cubie } from './cube.ts';
import { buildTables, cpOf, epOf, flipOf, N_FLIP, N_SLICE, N_SP, P2_MOVES, sliceOf, spOf, twistOf, type Tables } from './coords.ts';
import { buildPrune, type Prune } from './prune.ts';
import { ROT_PERMS, moveMapOf, rotateFacelets } from './rot.ts';

export interface SolveOpts {
  nodesPerCube: number;
  p1Collect: number;     // stage-1 phase-1 solutions at the minimal depth
  maxP1Depth: number;
  maxP2Depth: number;
  axes: number;          // orientations of the UD axis to try (1 or 3)
  enumCollect: number;   // stage-2 phase-1 solutions kept per depth
  p2CapFirst: number;    // stage-1 node cap, first phase-2 attempt
  p2CapRest: number;     // stage-1 node cap, later phase-2 attempts
  p2CapTarget: number;   // stage-2 node cap per phase-2 attempt
}

export const DEFAULT_OPTS: SolveOpts = {
  nodesPerCube: 20000000, p1Collect: 6, maxP1Depth: 13, maxP2Depth: 18, axes: 6,
  enumCollect: 6000, p2CapFirst: 500000, p2CapRest: 100000, p2CapTarget: 5000,
};

// Three orientations of the UD axis: identity, 90 deg about the R-L axis
// (UD axis becomes the old F-B axis), 90 deg about the F-B axis (UD axis
// becomes the old R-L axis). Rotations are sticker permutations (rot.ts),
// never face turns: a face turn cannot move a centre.
const OPP = [3, 4, 5, 0, 1, 2]; // opposite face

export class Solver {
  tb: Tables; pr: Prune; opts: SolveOpts;
  nodes = 0; budget = 0; aborted = false;
  best: number[] | null = null; bestLen = 99;
  dbgP1 = 0; dbgP2 = 0; dbgD1 = -1; dbgP1Sols = 0;
  private p1sols: number[][] = [];
  private p1path: number[] = [];

  constructor(tb: Tables, pr: Prune, opts: SolveOpts) {
    this.tb = tb; this.pr = pr; this.opts = opts;
  }

  private count(): boolean {
    this.nodes++;
    if (this.nodes > this.budget) { this.aborted = true; return false; }
    return true;
  }

  // Phase-1 lower bound: max of the three pairwise pruning tables.
  private lb1(tw: number, fl: number, sl: number): number {
    const a = this.pr.twistFlip[tw * N_FLIP + fl];
    const b = this.pr.flipSlice[fl * N_SLICE + sl];
    const c = this.pr.twistSlice[tw * N_SLICE + sl];
    return a > b ? (a > c ? a : c) : (b > c ? b : c);
  }

  // Phase 1 DFS to exact depthLeft; gathers up to `limit` solutions.
  // Returns true when the limit was reached (caller stops the search).
  private dfs1(tw: number, fl: number, sl: number, depthLeft: number, prevFace: number, limit: number): boolean {
    if (!this.count()) return false;
    this.dbgP1++;
    if (tw === 0 && fl === 0 && sl === 0) {
      if (depthLeft === 0) {
        this.p1sols.push(this.p1path.slice());
        return this.p1sols.length >= limit;
      }
      return false; // through G1 early: a shorter solution exists, never extend
    }
    if (depthLeft === 0) return false;
    if (this.lb1(tw, fl, sl) > depthLeft) return false;
    for (let m = 0; m < 18; m++) {
      const f = (m / 3) | 0;
      if (f === prevFace) continue;
      if (prevFace >= 0 && f === OPP[prevFace] && f < prevFace) continue;
      this.p1path.push(m);
      const done = this.dfs1(this.tb.twistMove[tw * 18 + m], this.tb.flipMove[fl * 18 + m],
        this.tb.sliceMove[sl * 18 + m], depthLeft - 1, f, limit);
      this.p1path.pop();
      if (done || this.aborted) return done;
    }
    return false;
  }

  // Phase 2 DFS with explicit path; first hit at a fixed depth is shortest for that depth.
  private dfs2(cp: number, ep: number, sp: number, depthLeft: number, prevFace: number, path: number[]): number[] | null {
    if (!this.count()) return null;
    this.dbgP2++;
    if (cp === 0 && ep === 0 && sp === 0) return depthLeft === 0 ? path.slice() : null;
    if (depthLeft === 0) return null;
    const lb = Math.max(this.pr.cornerSlice[cp * N_SP + sp], this.pr.edgeSlice[ep * N_SP + sp]);
    if (lb > depthLeft) return null;
    for (let mi = 0; mi < 10; mi++) {
      const m = P2_MOVES[mi];
      const f = (m / 3) | 0;
      if (f === prevFace) continue;
      if (prevFace >= 0 && f === OPP[prevFace] && f < prevFace) continue;
      path.push(m);
      const r = this.dfs2(this.tb.cpMove[cp * 10 + mi], this.tb.epMove[ep * 10 + mi],
        this.tb.spMove[sp * 10 + mi], depthLeft - 1, f, path);
      path.pop();
      if (r !== null || this.aborted) return r;
    }
    return null;
  }

  // Phase-2 IDA* for one phase-1 prefix, node-capped; null when nothing beats capLen.
  private solve2(cube: Cubie, capLen: number, nodeCap: number): number[] | null {
    const cp = cpOf(cube), ep = epOf(cube), sp = spOf(cube);
    const lb = Math.max(this.pr.cornerSlice[cp * N_SP + sp], this.pr.edgeSlice[ep * N_SP + sp]);
    const savedBudget = this.budget;
    this.budget = Math.min(this.budget, this.nodes + nodeCap);
    let found: number[] | null = null;
    for (let d = lb; d <= Math.min(capLen, this.opts.maxP2Depth); d++) {
      found = this.dfs2(cp, ep, sp, d, -1, []);
      if (found !== null || this.aborted) break;
    }
    this.budget = savedBudget;
    this.aborted = this.nodes > this.budget;
    return found;
  }

  // Phase-2 lower bound of a G1 state: max of the two phase-2 pruning tables.
  private lb2(cube: Cubie): number {
    return Math.max(this.pr.cornerSlice[cpOf(cube) * N_SP + spOf(cube)],
      this.pr.edgeSlice[epOf(cube) * N_SP + spOf(cube)]);
  }

  // Try phase-2 for each phase-1 prefix; keep the best total. Caps are per attempt.
  private tryP1Solutions(cube: Cubie, sols: number[][], capFirst: number, capRest: number): void {
    for (let i = 0; i < sols.length; i++) {
      const p1 = sols[i];
      if (this.aborted || p1.length >= this.bestLen) break;
      const c = { cp: cube.cp.slice(), co: cube.co.slice(), ep: cube.ep.slice(), eo: cube.eo.slice() };
      applyMoves(c, p1);
      if (this.lb2(c) > this.bestLen - p1.length - 1) continue;
      const p2 = this.solve2(c, this.bestLen - p1.length - 1, i === 0 ? capFirst : capRest);
      if (p2 !== null) {
        const total = p1.concat(p2);
        if (total.length < this.bestLen) { this.best = total; this.bestLen = total.length; }
      }
    }
  }

  solve(facelets: string): number[] {
    const orig = cubieFromFacelets(facelets.trim());
    if (orig === null) return [];
    this.nodes = 0; this.aborted = false;
    this.dbgP1 = 0; this.dbgP2 = 0; this.dbgD1 = -1; this.dbgP1Sols = 0;
    const totalBudget = this.opts.nodesPerCube;
    let globalBest: number[] | null = null;
    const nAxes = Math.min(this.opts.axes, ROT_PERMS.length);
    this.budget = totalBudget; // one global node budget; axes run in turn until it is spent
    for (let ax = 0; ax < nAxes; ax++) {
      const map = moveMapOf(ROT_PERMS[ax]);
      const cube = cubieFromFacelets(rotateFacelets(facelets.trim(), ROT_PERMS[ax]));
      if (cube === null) return globalBest ?? [];
      const axisStart = this.nodes;
      this.aborted = false;
      this.best = null; this.bestLen = 99;
      const tw = twistOf(cube), fl = flipOf(cube), sl = sliceOf(cube);
      const lb = this.lb1(tw, fl, sl);
      // --- stage 1: guarantee a solution ---
      let d1 = -1;
      for (let d = lb; d <= this.opts.maxP1Depth; d++) {
        this.p1sols = []; this.p1path = [];
        this.dfs1(tw, fl, sl, d, -1, this.opts.p1Collect);
        if (this.p1sols.length > 0) { d1 = d; break; }
        if (this.aborted) break;
      }
      if (d1 >= 0) {
        if (this.dbgD1 < 0) this.dbgD1 = d1;
        this.dbgP1Sols += this.p1sols.length;
        this.tryP1Solutions(cube, this.p1sols, this.opts.p2CapFirst, this.opts.p2CapRest);
      }
      // --- stage 2: optimise by total length ---
      if (this.best !== null && !this.aborted) {
        // Enumerate phase-1 prefixes at every depth, spread over first moves
        // (plain DFS order clusters them in one subtree), cache them per depth.
        const byDepth = new Map<number, number[][]>();
        const enumBudget = totalBudget; // enumeration stops on its own caps, not a slice
        const perBranch = Math.max(1, Math.ceil(this.opts.enumCollect / 18));
        for (let d = lb; d <= Math.min(this.opts.maxP1Depth, this.bestLen - 1); d++) {
          if (d < 1 || this.nodes >= enumBudget) break;
          const acc: number[][] = [];
          for (let m0 = 0; m0 < 18 && this.nodes < enumBudget; m0++) {
            this.p1sols = []; this.p1path = [m0];
            const savedBudget = this.budget;
            this.budget = Math.min(this.budget, enumBudget);
            this.dfs1(this.tb.twistMove[tw * 18 + m0], this.tb.flipMove[fl * 18 + m0],
              this.tb.sliceMove[sl * 18 + m0], d - 1, (m0 / 3) | 0, perBranch);
            this.budget = savedBudget;
            this.aborted = this.nodes > this.budget;
            acc.push(...this.p1sols);
            if (this.aborted) break;
          }
          if (acc.length > 0) byDepth.set(d, acc);
          if (this.aborted) break;
        }
        // For T upward, test each cached prefix with phase 2 capped at T-d.
        let improved = false;
        for (let T = 14; T < this.bestLen && !improved && !this.aborted; T++) {
          for (const [d, sols] of byDepth) {
            if (d > T) continue;
            for (const p1 of sols) {
              if (this.aborted || this.nodes >= this.budget) break;
              const c = { cp: cube.cp.slice(), co: cube.co.slice(), ep: cube.ep.slice(), eo: cube.eo.slice() };
              applyMoves(c, p1);
              if (this.lb2(c) > T - d) continue;
              const p2 = this.solve2(c, T - d, this.opts.p2CapTarget);
              if (p2 !== null) {
                const total = p1.concat(p2);
                if (total.length < this.bestLen) { this.best = total; this.bestLen = total.length; }
                improved = true;
                break;
              }
            }
            if (improved) break;
          }
        }
      }
      if (this.best !== null) {
        const mapped = this.best.map((m) => map[(m / 3) | 0] * 3 + (m % 3));
        if (globalBest === null || mapped.length < globalBest.length) globalBest = mapped;
      }
      if (this.nodes >= totalBudget) break;
    }
    return globalBest ?? [];
  }
}

// Build move + pruning tables once, then solve many cubes with one Solver.
export function createSolver(opts: SolveOpts): Solver {
  const tb = buildTables();
  const pr = buildPrune(tb);
  return new Solver(tb, pr, opts);
}
