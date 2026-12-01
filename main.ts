// Entry point for the Rubik's Cube solver bounty.
//
// Reads every instance of a set from /input/<id>/cube.txt (or
// MAKEFUN_INPUT_DIR when the harness sets it) and writes the answer as
// /output/<id>/solution.txt (or MAKEFUN_OUTPUT_DIR), one move string per
// cube. A cube the solver cannot answer in its node budget still gets a
// file, so the set stays fully answered in format. Local run:
//   mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { moveName, solveCube } from './solve.js';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const NODES_PER_CUBE = 20000000;

for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const moves = solveCube(facelets, NODES_PER_CUBE);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
}
