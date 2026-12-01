// A Rubik's Cube solver for the make.fun rubiks-cube-solver-01 bounty.
//
// Herbert Kociemba's two-phase algorithm, implemented from scratch here:
// phase 1 drives the cube into the subgroup where every corner and edge is
// oriented and the four middle-layer edges sit in the middle layer; phase 2
// solves inside that subgroup. The search is iterative deepening with
// pruning tables built at run time, and it keeps looking for shorter
// solutions until a fixed node budget is spent. The budget is counted in
// search nodes, never in wall-clock time, so two runs of the same input
// always print the same moves.
//
// Coordinates (all read off a cubie model: 8 corners cp/co, 12 edges ep/eo):
//   twist     corner orientation as a base-3 number, 0..2186
//   flip      edge orientation as a base-2 number, 0..2047
//   slice     which four of the twelve edge slots hold middle-layer edges,
//             ranked as a combination, 0..494
//   slicePerm the order of those four middle-layer edges, 0..23
//   cornerPerm the corner permutation as a Lehmer code, 0..40319
//   edgePerm  the permutation of the eight U/D edges, Lehmer code, 0..40319
//
// Pruning tables (exact distances in a projection of the cube, hence safe
// lower bounds for the search): slice x twist and slice x flip for phase 1;
// slicePerm x cornerPerm and slicePerm x edgePerm for phase 2.

const FACES = 'URFDLB';

// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB; edges UR, UF, UL, UB,
// DR, DF, DL, DB, FR, FL, BL, BR. Facelet numbers are Kociemba's: the
// 54-letter string lists faces U, R, F, D, L, B, nine facelets each, read
// row by row as the face is seen from outside with U up.
const facelet = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [facelet('U', 9), facelet('R', 1), facelet('F', 3)],
  [facelet('U', 7), facelet('F', 1), facelet('L', 3)],
  [facelet('U', 1), facelet('L', 1), facelet('B', 3)],
  [facelet('U', 3), facelet('B', 1), facelet('R', 3)],
  [facelet('D', 3), facelet('F', 9), facelet('R', 7)],
  [facelet('D', 1), facelet('L', 9), facelet('F', 7)],
  [facelet('D', 7), facelet('B', 9), facelet('L', 7)],
  [facelet('D', 9), facelet('R', 9), facelet('B', 7)],
];
const EDGE_FACELET = [
  [facelet('U', 6), facelet('R', 2)],
  [facelet('U', 8), facelet('F', 2)],
  [facelet('U', 4), facelet('L', 2)],
  [facelet('U', 2), facelet('B', 2)],
  [facelet('D', 6), facelet('R', 8)],
  [facelet('D', 2), facelet('F', 8)],
  [facelet('D', 4), facelet('L', 8)],
  [facelet('D', 8), facelet('B', 8)],
  [facelet('F', 6), facelet('R', 4)],
  [facelet('F', 4), facelet('L', 6)],
  [facelet('B', 6), facelet('L', 4)],
  [facelet('B', 4), facelet('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six quarter turns, as cubie permutations and orientation deltas.
// cp[to] says which corner moves into slot `to`; co[to] how much it twists.
// The same shape holds for the edges. U, R, F, D, L, B in that order.
const QUARTER = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// A move number is face * 3 + power: power 0 a quarter turn, 1 a half turn,
// 2 a counter-clockwise quarter turn. A half turn is two quarter turns.
export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// One scratch cubie, reused everywhere so the hot paths allocate nothing.
const S = {
  cp: new Int8Array(8),
  co: new Int8Array(8),
  ep: new Int8Array(12),
  eo: new Int8Array(12),
};

function setSolved() {
  for (let i = 0; i < 8; i++) { S.cp[i] = i; S.co[i] = 0; }
  for (let i = 0; i < 12; i++) { S.ep[i] = i; S.eo[i] = 0; }
}

// Apply one quarter turn of face f (0..5) to the scratch cubie, in place.
function quarterTurn(f) {
  const q = QUARTER[f];
  const cp = S.cp, co = S.co, ep = S.ep, eo = S.eo;
  const ncp = new Int8Array(8), nco = new Int8Array(8);
  const nep = new Int8Array(12), neo = new Int8Array(12);
  for (let to = 0; to < 8; to++) {
    const from = q.cp[to];
    ncp[to] = cp[from];
    nco[to] = (co[from] + q.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = q.ep[to];
    nep[to] = ep[from];
    neo[to] = (eo[from] + q.eo[to]) % 2;
  }
  S.cp.set(ncp); S.co.set(nco); S.ep.set(nep); S.eo.set(neo);
}

// Apply move number m (0..17) to the scratch cubie.
function applyMove(m) {
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) quarterTurn((m / 3) | 0);
}

// The cube a 54-letter facelet string names, read into the scratch cubie.
// Returns false when the string names no reachable cube.
export function loadFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return false;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return false;
  setSolved();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return false;
    const a = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const b = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === a && cc[2] === b);
    if (j < 0 || seenC.has(j)) return false;
    seenC.add(j);
    S.cp[i] = j;
    S.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return false;
    seenE.add(j);
    S.ep[i] = j;
    S.eo[i] = o;
  }
  return true;
}

// --- small combinatorics -------------------------------------------------

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function cnk(n, k) {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

// --- coordinates: read off the scratch cubie -------------------------------

function getTwist() {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + S.co[i];
  return v;
}
function setTwist(t) {
  setSolved();
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    S.co[i] = t % 3;
    t = (t / 3) | 0;
    parity += S.co[i];
  }
  S.co[7] = (3 - (parity % 3)) % 3;
}
function getFlip() {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + S.eo[i];
  return v;
}
function setFlip(f) {
  setSolved();
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    S.eo[i] = f % 2;
    f = (f / 2) | 0;
    parity += S.eo[i];
  }
  S.eo[11] = (2 - (parity % 2)) % 2;
}

// The four middle-layer edges are edge cubies 8..11 (FR, FL, BL, BR).
function isSliceEdge(e) { return e >= 8; }

// Rank of the four slots holding middle-layer edges, 0..494. The ranking
// counts from the far end, so the solved cube -- edges in slots 8..11 --
// ranks 0, which is what the pruning tables take as their solved state.
function getSlice() {
  let v = 0;
  let seen = 0;
  for (let slot = 11; slot >= 0; slot--) {
    if (isSliceEdge(S.ep[slot])) {
      v += cnk(11 - slot, seen + 1);
      seen++;
    }
  }
  return v;
}
function setSlice(s) {
  setSolved();
  // Unrank s in the mirrored combination system: forward-unrank s to get
  // q0<q1<q2<q3, then the slice slots are 11-q3 < 11-q2 < 11-q1 < 11-q0
  // (the ranking above is exactly the forward rank of that mirrored set).
  const q = [];
  let rest = s;
  for (let k = 4; k >= 1; k--) {
    let p = 11;
    while (cnk(p, k) > rest) p--;
    q.unshift(p);
    rest -= cnk(p, k);
  }
  const slots = q.map((v) => 11 - v).sort((a, b) => a - b);
  // Put the slice edges into those slots in order; the rest keep their own.
  const free = [];
  for (let slot = 0; slot < 12; slot++) if (!slots.includes(slot)) free.push(slot);
  const ep = new Int8Array(12);
  for (let i = 0; i < 4; i++) ep[slots[i]] = 8 + i;
  for (let i = 0; i < 8; i++) ep[free[i]] = i;
  S.ep.set(ep);
}

// Order of the four middle-layer edges in slots 8..11, Lehmer code, 0..23.
function getSlicePerm() {
  const a = [S.ep[8] - 8, S.ep[9] - 8, S.ep[10] - 8, S.ep[11] - 8];
  let v = 0;
  for (let i = 0; i < 4; i++) {
    let c = 0;
    for (let j = i + 1; j < 4; j++) if (a[j] < a[i]) c++;
    v += c * FACT[3 - i];
  }
  return v;
}
function setSlicePerm(p) {
  setSolved();
  const pool = [8, 9, 10, 11];
  let rest = p;
  for (let i = 0; i < 4; i++) {
    const f = FACT[3 - i];
    const d = (rest / f) | 0;
    rest -= d * f;
    S.ep[8 + i] = pool.splice(d, 1)[0];
  }
}

// Corner permutation, Lehmer code over cp[0..7], 0..40319.
function getCornerPerm() {
  let v = 0;
  for (let i = 0; i < 8; i++) {
    let c = 0;
    for (let j = i + 1; j < 8; j++) if (S.cp[j] < S.cp[i]) c++;
    v += c * FACT[7 - i];
  }
  return v;
}
function setCornerPerm(p) {
  setSolved();
  const pool = [0, 1, 2, 3, 4, 5, 6, 7];
  let rest = p;
  for (let i = 0; i < 8; i++) {
    const f = FACT[7 - i];
    const d = (rest / f) | 0;
    rest -= d * f;
    S.cp[i] = pool.splice(d, 1)[0];
  }
}

// Permutation of the eight U/D edges (slots 0..7 hold edge cubies 0..7 in a
// subgroup state), Lehmer code, 0..40319.
function getEdgePerm() {
  let v = 0;
  for (let i = 0; i < 8; i++) {
    let c = 0;
    for (let j = i + 1; j < 8; j++) if (S.ep[j] < S.ep[i]) c++;
    v += c * FACT[7 - i];
  }
  return v;
}
function setEdgePerm(p) {
  setSolved();
  const pool = [0, 1, 2, 3, 4, 5, 6, 7];
  let rest = p;
  for (let i = 0; i < 8; i++) {
    const f = FACT[7 - i];
    const d = (rest / f) | 0;
    rest -= d * f;
    S.ep[i] = pool.splice(d, 1)[0];
  }
}

// --- tables ----------------------------------------------------------------

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_SLICE_PERM = 24;
const N_PERM = 40320;

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2 (quarter turns of
// R, L, F, B would leave the subgroup, so only their half turns stay).
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// Moves allowed after a move on face `last` (6 means none yet): never the
// same face twice running, and opposite faces only in the order U D, R L,
// F B, so a pair like U D and D U is never tried both ways.
function nextMoves(moves, last) {
  const out = [];
  for (const m of moves) {
    const face = (m / 3) | 0;
    if (last !== 6 && (face === last || face === last - 3)) continue;
    out.push(m);
  }
  return out;
}
const ALL_MOVES = Array.from({ length: 18 }, (_, m) => m);
const NEXT1 = Array.from({ length: 7 }, (_, last) => nextMoves(ALL_MOVES, last));
// Phase-2 moves allowed after a move on face `last`, as positions in
// MOVES2 (so the phase-2 tables can be indexed without a lookup).
const NEXT2 = Array.from({ length: 7 }, (_, last) =>
  nextMoves(MOVES2, last).map((m) => MOVES2.indexOf(m)));

const T = { ready: false };

// A move table: for every value of a coordinate, the value after each move.
// One quarter turn is applied at a time and the coordinate read after each,
// so power 0, 1 and 2 land one, two and three turns in.
function buildMoveTable(size, set, get) {
  const table = new Uint16Array(size * 18);
  for (let i = 0; i < size; i++) {
    for (let f = 0; f < 6; f++) {
      set(i);
      for (let p = 0; p < 3; p++) {
        quarterTurn(f);
        table[i * 18 + f * 3 + p] = get();
      }
    }
  }
  return table;
}

// A move table over phase 2's ten moves only.
function buildMoveTable2(size, set, get) {
  const table = new Uint16Array(size * 10);
  for (let i = 0; i < size; i++) {
    for (let k = 0; k < 10; k++) {
      set(i);
      applyMove(MOVES2[k]);
      table[i * 10 + k] = get();
    }
  }
  return table;
}

// A pruning table: exact distances in a coordinate pair's own space, by
// breadth-first layers. Unvisited stays 255; every reachable state is
// filled, because the pair's graph is connected.
function buildPruning(size, moves, step) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = step(i, m);
        if (table[j] === 255) {
          table[j] = depth + 1;
          done++;
        }
      }
    }
  }
  return table;
}

export function initTables() {
  if (T.ready) return;
  T.twistMove = buildMoveTable(N_TWIST, setTwist, getTwist);
  T.flipMove = buildMoveTable(N_FLIP, setFlip, getFlip);
  T.sliceMove = buildMoveTable(N_SLICE, setSlice, getSlice);
  T.cornerMove = buildMoveTable2(N_PERM, setCornerPerm, getCornerPerm);
  T.edgeMove = buildMoveTable2(N_PERM, setEdgePerm, getEdgePerm);
  T.slicePermMove = buildMoveTable2(N_SLICE_PERM, setSlicePerm, getSlicePerm);
  const all = ALL_MOVES;
  T.sliceTwist = buildPruning(N_SLICE * N_TWIST, all, (i, m) => {
    const slice = i % N_SLICE;
    const twist = (i / N_SLICE) | 0;
    return T.twistMove[twist * 18 + m] * N_SLICE + T.sliceMove[slice * 18 + m];
  });
  T.sliceFlip = buildPruning(N_SLICE * N_FLIP, all, (i, m) => {
    const slice = i % N_SLICE;
    const flip = (i / N_SLICE) | 0;
    return T.flipMove[flip * 18 + m] * N_SLICE + T.sliceMove[slice * 18 + m];
  });
  const p2 = MOVES2.map((_, k) => k);
  T.sliceCorner = buildPruning(N_SLICE_PERM * N_PERM, p2, (i, m) => {
    const sp = i % N_SLICE_PERM;
    const cp = (i / N_SLICE_PERM) | 0;
    return T.cornerMove[cp * 10 + m] * N_SLICE_PERM + T.slicePermMove[sp * 10 + m];
  });
  T.sliceEdge = buildPruning(N_SLICE_PERM * N_PERM, p2, (i, m) => {
    const sp = i % N_SLICE_PERM;
    const ep = (i / N_SLICE_PERM) | 0;
    return T.edgeMove[ep * 10 + m] * N_SLICE_PERM + T.slicePermMove[sp * 10 + m];
  });
  T.ready = true;
}

// --- the search ------------------------------------------------------------

// How far the cube still is from the phase-1 subgroup (exact in the two
// projections, so never more than the true distance).
const dist1 = (flip, twist, slice) =>
  Math.max(T.sliceFlip[flip * N_SLICE + slice], T.sliceTwist[twist * N_SLICE + slice]);
// How far a subgroup cube still is from solved (same idea, phase 2). The
// pruning tables are laid out corner-major: corner * 24 + slicePerm.
const dist2 = (cp, ep, sp) =>
  Math.max(T.sliceCorner[cp * N_SLICE_PERM + sp], T.sliceEdge[ep * N_SLICE_PERM + sp]);

// Solve one facelet string. Returns the move numbers, or null when the
// node budget runs out before any solution of at most maxLength is found.
// `nodes` is a fixed work budget per cube: the search counts its own
// recursive calls and stops there, so the answer never depends on timing.
export function solveCube(facelets, nodes = 10000000, maxLength = 22) {
  initTables();
  if (!loadFacelets(facelets)) return null;
  const flip0 = getFlip();
  const twist0 = getTwist();
  const slice0 = getSlice();
  // The starting cubie, kept to replay phase-1 paths into phase 2.
  const cp0 = S.cp.slice();
  const co0 = S.co.slice();
  const ep0 = S.ep.slice();
  const eo0 = S.eo.slice();

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  function phase2(depth, togo, cp, ep, sp, last) {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    if (togo === 0) return dist2(cp, ep, sp) === 0;
    if (dist2(cp, ep, sp) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const pos = next[k];
      const m = MOVES2[pos];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.cornerMove[cp * 10 + pos], T.edgeMove[ep * 10 + pos], T.slicePermMove[sp * 10 + pos], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    // Replay the phase-1 path on the starting cubie to reach the subgroup.
    S.cp.set(cp0); S.co.set(co0); S.ep.set(ep0); S.eo.set(eo0);
    for (let i = 0; i < d1; i++) applyMove(path[i]);
    const cp = getCornerPerm();
    const ep = getEdgePerm();
    const sp = getSlicePerm();
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(cp, ep, sp);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, cp, ep, sp, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (bestLen <= 15) stop = true; // near par; further search rarely pays
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    if (togo === 0) {
      // Only start phase 2 when the last phase-1 move is not itself a
      // phase-2 move: the same solution is then found once, at the split
      // where that move belongs to phase 2 instead.
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flipMove[flip * 18 + m], T.twistMove[twist * 18 + m], T.sliceMove[slice * 18 + m], (m / 3) | 0);
      if (stop) return;
    }
  }

  // Phase 1 never needs more than twelve moves: every cube sits within
  // twelve of the subgroup, so longer prefixes only repeat shorter ones.
  for (let d1 = 0; d1 <= 12 && d1 < bestLen && !stop; d1++) {
    phase1(0, d1, flip0, twist0, slice0, 6);
  }
  return best;
}
