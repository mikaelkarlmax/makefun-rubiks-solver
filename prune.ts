// Pruning tables, built once per run by breadth-first search from solved.
// Phase 1: twistFlip (min moves to orient all corners+edges, slice ignored)
//   and slice (min moves to bring the E-slice edges home).
// Phase 2: cornerSlice (corners + E-slice permutation) and edgeSlice
//   (UD edges + E-slice permutation), both over the 10 phase-2 moves.
import { N_TWIST, N_FLIP, N_SLICE, N_CP, N_EP, N_SP, P2_MOVES, type Tables } from './coords.ts';

export interface Prune {
  twistFlip: Uint8Array; slice: Uint8Array;
  flipSlice: Uint8Array; twistSlice: Uint8Array;
  cornerSlice: Uint8Array; edgeSlice: Uint8Array;
}

// Generic BFS: states 0..n-1, move table t[state*nm+mi] -> state, start state 0.
function bfs(n: number, nm: number, t: Uint16Array): Uint8Array {
  const dist = new Uint8Array(n).fill(255);
  const q = new Int32Array(n);
  let head = 0, tail = 0;
  dist[0] = 0; q[tail++] = 0;
  let depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const s = q[head++];
      const base = s * nm;
      for (let m = 0; m < nm; m++) {
        const ns = t[base + m];
        if (dist[ns] === 255) { dist[ns] = depth; q[tail++] = ns; }
      }
    }
  }
  return dist;
}

export function buildPrune(tb: Tables): Prune {
  // Twist+flip combined: move table is the pair (twistMove, flipMove).
  const nTF = N_TWIST * N_FLIP;
  const twistFlip = new Uint8Array(nTF).fill(255);
  const q = new Int32Array(nTF);
  let head = 0, tail = 0;
  twistFlip[0] = 0; q[tail++] = 0;
  let depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const s = q[head++];
      const tw = (s / N_FLIP) | 0, fl = s % N_FLIP;
      const tb0 = tw * 18, fb0 = fl * 18;
      for (let m = 0; m < 18; m++) {
        const ns = tb.twistMove[tb0 + m] * N_FLIP + tb.flipMove[fb0 + m];
        if (twistFlip[ns] === 255) { twistFlip[ns] = depth; q[tail++] = ns; }
      }
    }
  }

  const slice = bfs(N_SLICE, 18, tb.sliceMove);

  // Pairwise phase-1 tables: (flip, slice) and (twist, slice). Their max with
  // twistFlip bounds phase 1 far tighter than any one of them alone.
  const nFS = N_FLIP * N_SLICE;
  const flipSlice = new Uint8Array(nFS).fill(255);
  const qFS = new Int32Array(nFS);
  head = 0; tail = 0;
  flipSlice[0] = 0; qFS[tail++] = 0;
  depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const s = qFS[head++];
      const fl = (s / N_SLICE) | 0, sl = s % N_SLICE;
      const fb = fl * 18, sb = sl * 18;
      for (let m = 0; m < 18; m++) {
        const ns = tb.flipMove[fb + m] * N_SLICE + tb.sliceMove[sb + m];
        if (flipSlice[ns] === 255) { flipSlice[ns] = depth; qFS[tail++] = ns; }
      }
    }
  }

  const nTS = N_TWIST * N_SLICE;
  const twistSlice = new Uint8Array(nTS).fill(255);
  const qTS = new Int32Array(nTS);
  head = 0; tail = 0;
  twistSlice[0] = 0; qTS[tail++] = 0;
  depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const s = qTS[head++];
      const tw = (s / N_SLICE) | 0, sl = s % N_SLICE;
      const tb0 = tw * 18, sb = sl * 18;
      for (let m = 0; m < 18; m++) {
        const ns = tb.twistMove[tb0 + m] * N_SLICE + tb.sliceMove[sb + m];
        if (twistSlice[ns] === 255) { twistSlice[ns] = depth; qTS[tail++] = ns; }
      }
    }
  }

  // Phase-2 combined tables: (cp, sp) and (ep, sp) over the 10 phase-2 moves.
  const nCS = N_CP * N_SP;
  const cornerSlice = new Uint8Array(nCS).fill(255);
  const q2 = new Int32Array(nCS);
  head = 0; tail = 0;
  cornerSlice[0] = 0; q2[tail++] = 0;
  depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const s = q2[head++];
      const cp = (s / N_SP) | 0, sp = s % N_SP;
      const cb = cp * 10, sb = sp * 10;
      for (let m = 0; m < 10; m++) {
        const ns = tb.cpMove[cb + m] * N_SP + tb.spMove[sb + m];
        if (cornerSlice[ns] === 255) { cornerSlice[ns] = depth; q2[tail++] = ns; }
      }
    }
  }

  const edgeSlice = new Uint8Array(nCS).fill(255);
  const q3 = new Int32Array(nCS);
  head = 0; tail = 0;
  edgeSlice[0] = 0; q3[tail++] = 0;
  depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const s = q3[head++];
      const ep = (s / N_SP) | 0, sp = s % N_SP;
      const eb = ep * 10, sb = sp * 10;
      for (let m = 0; m < 10; m++) {
        const ns = tb.epMove[eb + m] * N_SP + tb.spMove[sb + m];
        if (edgeSlice[ns] === 255) { edgeSlice[ns] = depth; q3[tail++] = ns; }
      }
    }
  }

  return { twistFlip, slice, flipSlice, twistSlice, cornerSlice, edgeSlice };
}

// Unused import guard: P2_MOVES documents the phase-2 move set used above.
export const _P2 = P2_MOVES.length;
