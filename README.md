# Rubik's Cube Solver

[![make.fun bounty](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/Niuyyuy/rubiks-cube-solver-2026/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/Niuyyuy/rubiks-cube-solver-2026/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

A fast, deterministic Rubik's Cube solver for the [make.fun bounty](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129): it answers every instance of a set of 10 scrambled 3×3×3 cubes in one run, inside a 60-second wall budget on one CPU.

## How it works

`solve.js` is a fresh implementation of Kociemba's two-phase algorithm, written from the cube geometry up:

- **Cubie model** — corner/edge permutation and orientation arrays, with the six quarter-turn tables derived from how each face moves the pieces.
- **Phase 1** — reach the subgroup where corners and edges are oriented and the middle-layer edges sit in the middle layer. Guided by two pruning tables (slice×twist, slice×flip) built by breadth-first search, so the search never wanders.
- **Phase 2** — finish inside the subgroup with only quarter/half turns of the six faces that keep it there (U, U2, U′, R2, F2, D, D2, D′, L2, B2), guided by two more pruning tables (slice-perm×corner-perm, slice-perm×edge-perm).
- **Search** — iterative deepening on the phase-1 length, capped at 12 moves into the subgroup, with move-ordering rules (no same face twice, opposite faces in a fixed order) and a fixed node budget per cube. It keeps improving while the budget lasts and stops early once a solution of 15 moves or fewer is found.

**Determinism is a hard requirement of this bounty** — the entry runs twice and the outputs must match byte for byte. The solver therefore uses no wall clock, no `Date.now()`, and no randomness anywhere in the solving path: the same input always produces the same moves, in the same time, because the work is budgeted by nodes searched, never by seconds elapsed.

## Results

On the kit's practice set (10 cubes, scored exactly as `program/scorer/main.ts` does):

| | Score | Mean solution |
|---|---|---|
| This solver | **658,015** | 19.7 moves |
| House baseline two-phase 1.0.0 | 564,967 | 21.7 moves |

All 10 practice instances solved and verified; two runs of the entry on the practice set produce byte-identical outputs. Ten freshly drawn random cubes (16–18 move scrambles, like the scored set) all solved too, mean 20.0 moves, worst cube 3.2 s — total run time about 11 s, comfortably inside the 60 s budget.

## Running it

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, erasable TypeScript) reads `/input/<id>/cube.txt` for every instance id and writes `/output/<id>/solution.txt` — one line of space-separated moves (`U`, `U2`, `U'`, …). `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override the paths when the harness sets them.

## Files

- `main.ts` — entry point: input/output wiring, one fixed node budget per cube.
- `solve.js` — the solver: cubie model, coordinates, move tables, pruning tables, two-phase search.
- `LICENSE` — MIT.

Built as an entry for the make.fun bounty [rubiks-cube-solver-01-run-20261129](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129) by [@niuy-yui](https://make.fun/u/niuy-yui).
