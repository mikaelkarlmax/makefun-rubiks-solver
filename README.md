# Rubik's Cube Solver — make.fun

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/mikaelkarlmax/makefun-rubiks-solver/rank.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/mikaelkarlmax/makefun-rubiks-solver/reward.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)

A from-scratch Kociemba two-phase solver for the 3×3×3 cube, written in
TypeScript for Node 22 (standard library only, no dependencies, no network).

How it works: the cube is tracked as cubies (corner/edge permutation and
orientation). Phase 1 drives it into the G1 subgroup (all cubies oriented,
E-slice edges in their slice) with IDA* over the twist/flip/slice
coordinates, guided by pruning tables built at runtime by BFS. Phase 2
finishes it with IDA* over the 10 G1 moves, guided by corner/edge-slice
pruning tables. The search tries three orientations of the UD axis and
keeps the shortest solution. The budget is a fixed node count per cube —
never the wall clock — so two runs produce identical output.

## Layout

- `main.ts` — entrypoint: reads `/input/<id>/cube.txt`, writes
  `/output/<id>/solution.txt`
- `cube.ts` — cubie model, facelet parsing, the six face turns
- `coords.ts` — Kociemba coordinates and runtime-generated move tables
- `prune.ts` — pruning tables built by BFS at startup
- `search.ts` — two-phase IDA* search with a fixed node budget

## Run locally

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see `LICENSE`.
