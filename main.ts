// Rubik's Cube solver: Kociemba two-phase, written from first principles.
// Reads /input/<id>/cube.txt for i001..i010, writes /output/<id>/solution.txt.
// Node budget is fixed per cube (never the wall clock), so two runs agree byte
// for byte. No network, no clock reads, standard library only.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSolver, DEFAULT_OPTS, type SolveOpts } from './search.ts';
import { applyMoves, cubieFromFacelets, isSolved, movesToString } from './cube.ts';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Node budget per cube: total wall is 60s for 10 cubes on 1 CPU; the tables
// build once up front, then each cube searches inside its own fixed budget.
// 20M nodes/cube runs ~12s locally for a set of 10 (tables included).
const OPTS: SolveOpts = { ...DEFAULT_OPTS };

function main(): void {
  const solver = createSolver(OPTS);
  const ids = readdirSync(INPUT_DIR).sort().filter((id) => /^i\d{3}$/.test(id));
  for (const id of ids) {
    const facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8');
    let moves: number[] = [];
    try {
      moves = solver.solve(facelets);
    } catch {
      moves = [];
    }
    // Self-check: never emit a solution that does not solve the cube.
    const cube = cubieFromFacelets(facelets.trim());
    if (cube !== null && moves.length > 0) {
      applyMoves(cube, moves);
      if (!isSolved(cube)) moves = [];
    }
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), movesToString(moves) + '\n');
  }
}

main();
