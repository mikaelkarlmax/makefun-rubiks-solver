// Kociemba coordinates, encoded from cubie state and moved by tables that are
// generated at runtime from the six face turns (never shipped as data).
// Phase 1: twist (corner orientation, 3^7), flip (edge orientation, 2^11),
//   slice (which 4 of 12 edge slots hold the E-slice edges FR,FL,BL,BR; C(12,4)).
// Phase 2: corner permutation (8!), UD-edge permutation (8!), E-slice permutation (4!).
import { BASIC, applyMove, solvedCubie, type Cubie } from './cube.ts';

export const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495;
export const N_CP = 40320, N_EP = 40320, N_SP = 24;

// Binomial coefficients C(n,k) for n<=12.
const C: number[][] = [];
for (let n = 0; n <= 12; n++) {
  C[n] = [];
  for (let k = 0; k <= 12; k++) C[n][k] = k === 0 ? 1 : k > n ? 0 : C[n - 1][k - 1] + C[n - 1][k];
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

// --- encode ---
export function twistOf(c: Cubie): number {
  let v = 0; for (let i = 0; i < 7; i++) v = v * 3 + c.co[i]; return v;
}
export function flipOf(c: Cubie): number {
  let v = 0; for (let i = 0; i < 11; i++) v = v * 2 + c.eo[i]; return v;
}
// Colex ranking of the 4 slice-edge slots (ascending positions p0<p1<p2<p3),
// flipped so the solved state (edges home) is 0 like every other coordinate.
export function sliceOf(c: Cubie): number {
  const pos: number[] = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(i);
  return (N_SLICE - 1) - (C[pos[3]][4] + C[pos[2]][3] + C[pos[1]][2] + C[pos[0]][1]);
}
// Lehmer code of a permutation (perm[i] = which piece sits at slot i).
export function permIndex(perm: number[]): number {
  let v = 0; const n = perm.length;
  for (let i = 0; i < n; i++) {
    let s = 0; for (let j = i + 1; j < n; j++) if (perm[j] < perm[i]) s++;
    v += s * FACT[n - 1 - i];
  }
  return v;
}
export function cpOf(c: Cubie): number { return permIndex(c.cp); }
// UD edges are ep values 0..7; their relative order over the 8 UD slots.
export function epOf(c: Cubie): number {
  const p: number[] = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] < 8) p.push(c.ep[i]);
  return permIndex(p);
}
// E-slice edges (values 8..11) over the 4 slice slots, as 0..3.
export function spOf(c: Cubie): number {
  const p: number[] = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) p.push(c.ep[i] - 8);
  return permIndex(p);
}

// --- decode (into a cubie skeleton; orientation/permutation of the other pieces zeroed) ---
function twistCubie(v: number): Cubie {
  const c = solvedCubie();
  let s = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = v % 3; s += c.co[i]; v = (v / 3) | 0; }
  c.co[7] = (3 - (s % 3)) % 3;
  return c;
}
function flipCubie(v: number): Cubie {
  const c = solvedCubie();
  let s = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = v % 2; s += c.eo[i]; v = (v / 2) | 0; }
  c.eo[11] = s % 2;
  return c;
}
function sliceCubie(v: number): Cubie {
  const c = solvedCubie();
  // Undo colex ranking (of the flipped coordinate): pick largest positions greedily.
  const pos: number[] = [];
  let rest = (N_SLICE - 1) - v, k = 4;
  for (let s = 11; s >= 0 && k > 0; s--) {
    if (rest >= C[s][k]) { rest -= C[s][k]; pos.push(s); k--; }
  }
  pos.reverse();
  const slicePieces = [8, 9, 10, 11], udPieces = [0, 1, 2, 3, 4, 5, 6, 7];
  let si = 0, ui = 0;
  for (let i = 0; i < 12; i++) c.ep[i] = pos.includes(i) ? slicePieces[si++] : udPieces[ui++];
  return c;
}
function permCubie(v: number, n: number, corner: boolean): Cubie {
  const c = solvedCubie();
  const perm = new Array(n);
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (v / f) | 0; v -= q * f;
    perm[i] = avail.splice(q, 1)[0];
  }
  if (corner) c.cp = perm as number[];
  else { // UD-edge permutation over the 8 UD slots, slice edges fixed
    let ui = 0;
    for (let i = 0; i < 12; i++) if (c.ep[i] < 8) c.ep[i] = perm[ui++];
  }
  return c;
}
function spCubie(v: number): Cubie {
  const c = solvedCubie();
  const perm = new Array(4);
  const avail = [8, 9, 10, 11];
  for (let i = 0; i < 4; i++) {
    const f = FACT[3 - i];
    const q = (v / f) | 0; v -= q * f;
    perm[i] = avail.splice(q, 1)[0];
  }
  let si = 0;
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) c.ep[i] = perm[si++];
  return c;
}

// --- move tables: table[state*18+m] (phase 1) or [state*10+m] (phase 2) ---
function buildMoveTable(n: number, moves: number[], decode: (v: number) => Cubie, encode: (c: Cubie) => number): Uint16Array {
  const t = new Uint16Array(n * moves.length);
  for (let s = 0; s < n; s++) {
    for (let mi = 0; mi < moves.length; mi++) {
      const c = decode(s);
      applyMove(c, moves[mi]);
      t[s * moves.length + mi] = encode(c);
    }
  }
  return t;
}

const ALL18 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];

// Phase-2 moves only (U/D quarter+half, R2/L2/F2/B2): move numbers 0,1,2,9,10,11,4,13,7,16.
export const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

export interface Tables {
  twistMove: Uint16Array; flipMove: Uint16Array; sliceMove: Uint16Array;
  cpMove: Uint16Array; epMove: Uint16Array; spMove: Uint16Array;
}

export function buildTables(): Tables {
  const twistMove = buildMoveTable(N_TWIST, ALL18, twistCubie, twistOf);
  const flipMove = buildMoveTable(N_FLIP, ALL18, flipCubie, flipOf);
  const sliceMove = buildMoveTable(N_SLICE, ALL18, sliceCubie, sliceOf);
  const cpMove = buildMoveTable(N_CP, P2_MOVES, (v) => permCubie(v, 8, true), cpOf);
  const epMove = buildMoveTable(N_EP, P2_MOVES, (v) => permCubie(v, 8, false), epOf);
  const spMove = buildMoveTable(N_SP, P2_MOVES, spCubie, spOf);
  return { twistMove, flipMove, sliceMove, cpMove, epMove, spMove };
}
