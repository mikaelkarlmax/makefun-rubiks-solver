// Whole-cube rotations, as permutations of the 54 facelet positions.
// Each facelet position gets 3D coordinates from the net layout (face normal n,
// "up" direction u as drawn, right r = view x up); a rotation is a coordinate
// transform, matched back to positions. This moves centres too, unlike face turns.
const FACES = 'URFDLB';

// [normal, up] per face; right = (view direction) x up, view = -normal.
const FRAME: Record<string, [number[], number[]]> = {
  U: [[0, 1, 0], [0, 0, -1]], // F at the bottom of U's picture
  D: [[0, -1, 0], [0, 0, 1]], // F at the top of D's picture
  R: [[1, 0, 0], [0, 1, 0]],
  L: [[-1, 0, 0], [0, 1, 0]],
  F: [[0, 0, 1], [0, 1, 0]],
  B: [[0, 0, -1], [0, 1, 0]],
};

function cross(a: number[], b: number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// 3D coordinates of all 54 facelet positions.
export const POS3D: number[][] = (() => {
  const pos: number[][] = new Array(54);
  for (let f = 0; f < 6; f++) {
    const [n, u] = FRAME[FACES[f]];
    const view = [-n[0], -n[1], -n[2]];
    const r = cross(view, u);
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      const a = 1 - row, b = col - 1;
      pos[9 * f + row * 3 + col] = [n[0] + u[0] * a + r[0] * b, n[1] + u[1] * a + r[1] * b, n[2] + u[2] * a + r[2] * b];
    }
  }
  return pos;
})();

const keyOf = (p: number[]): string => p[0] + ',' + p[1] + ',' + p[2];
const BY_COORD = new Map<string, number>(POS3D.map((p, i) => [keyOf(p), i]));

// Rotation as a coordinate transform; returns perm with perm[p] = where the
// sticker at position p moves to.
function rotationPerm(t: (p: number[]) => number[]): number[] {
  const perm = new Array(54);
  for (let p = 0; p < 54; p++) perm[p] = BY_COORD.get(keyOf(t(POS3D[p]))) as number;
  return perm;
}

// Rx: 90 deg about +x (U->F, F->D, D->B, B->U). Rz: 90 deg about +z (U->L, L->D, D->R, R->U).
const RX = rotationPerm(([x, y, z]) => [x, -z, y]);
const RZ = rotationPerm(([x, y, z]) => [-y, x, z]);
const compose = (a: number[], b: number[]): number[] => a.map((p) => b[p]);
const RX2 = compose(RX, RX);
const RZ2 = compose(RZ, RZ);
// Six orientations: identity, UD axis flipped, FB axis (2 flips), RL axis (2 flips).
// Flips of the same axis are isomorphic as search spaces, but the enumerated
// prefix set (DFS order, capped) differs, so each can find a better total.
export const ROT_PERMS: number[][] = [
  POS3D.map((_, i) => i), // identity
  RX2, // UD axis, U<->D
  RX, RZ, // FB / RL axis
  compose(RX2, RX), compose(RZ2, RZ), // FB / RL axis, flipped
];

// Face permutation of a rotation: faceOf[original face] = face it now occupies.
// moveMap[rotated-frame face] = original face (for mapping solution moves back).
export function moveMapOf(perm: number[]): number[] {
  const faceOf = new Array(6);
  for (let f = 0; f < 6; f++) faceOf[f] = (perm[9 * f + 4] / 9) | 0;
  const map = new Array(6);
  for (let a = 0; a < 6; a++) map[faceOf[a]] = a;
  return map;
}

export function rotateFacelets(s: string, perm: number[]): string {
  const out = new Array(54);
  for (let p = 0; p < 54; p++) out[perm[p]] = s[p];
  return out.join('');
}
