// Rubik's Cube solver: Kociemba two-phase search with work-based budgets.
// Deterministic: no clock reads, no randomness; search is cut off by node count only.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';

// Cubie model (kit cube.mjs): corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB;
// edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR. BASIC holds the six face turns.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

const fIdx = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fIdx('U', 9), fIdx('R', 1), fIdx('F', 3)], [fIdx('U', 7), fIdx('F', 1), fIdx('L', 3)],
  [fIdx('U', 1), fIdx('L', 1), fIdx('B', 3)], [fIdx('U', 3), fIdx('B', 1), fIdx('R', 3)],
  [fIdx('D', 3), fIdx('F', 9), fIdx('R', 7)], [fIdx('D', 1), fIdx('L', 9), fIdx('F', 7)],
  [fIdx('D', 7), fIdx('B', 9), fIdx('L', 7)], [fIdx('D', 9), fIdx('R', 9), fIdx('B', 7)],
];
const EDGE_FACELET = [
  [fIdx('U', 6), fIdx('R', 2)], [fIdx('U', 8), fIdx('F', 2)], [fIdx('U', 4), fIdx('L', 2)], [fIdx('U', 2), fIdx('B', 2)],
  [fIdx('D', 6), fIdx('R', 8)], [fIdx('D', 2), fIdx('F', 8)], [fIdx('D', 4), fIdx('L', 8)], [fIdx('D', 8), fIdx('B', 8)],
  [fIdx('F', 6), fIdx('R', 4)], [fIdx('F', 4), fIdx('L', 6)], [fIdx('B', 6), fIdx('L', 4)], [fIdx('B', 4), fIdx('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const c1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const c2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === c1 && cc[2] === c2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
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
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

// Compose cubie a followed by cubie b.
function compose(a, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) {
    const from = b.cp[to];
    cp[to] = a.cp[from];
    co[to] = (a.co[from] + b.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = b.ep[to];
    ep[to] = a.ep[from];
    eo[to] = (a.eo[from] + b.eo[to]) & 1;
  }
  return { cp, co, ep, eo };
}

// The 18 moves: index face*3 + power (0 quarter, 1 half, 2 counter-quarter).
const MOVES = [];
for (let face = 0; face < 6; face++) {
  const b = BASIC[face];
  const b2 = compose(b, b);
  const b3 = compose(b2, b);
  MOVES.push(b, b2, b3);
}
const P2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16]; // U U2 U' R2 F2 D D2 D' L2 B2

function applyMove(cub, m) {
  const mv = MOVES[m];
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) {
    const from = mv.cp[to];
    cp[to] = cub.cp[from];
    co[to] = (cub.co[from] + mv.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = mv.ep[to];
    ep[to] = cub.ep[from];
    eo[to] = (cub.eo[from] + mv.eo[to]) & 1;
  }
  return { cp, co, ep, eo };
}

// ---- coordinate helpers ----
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const POW3 = [1, 3, 9, 27, 81, 243, 729];
const POW2 = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
const BINOM = [];
for (let n = 0; n <= 12; n++) {
  BINOM.push(new Array(13).fill(0));
  BINOM[n][0] = 1;
  for (let k = 1; k <= n; k++) BINOM[n][k] = BINOM[n - 1][k - 1] + BINOM[n - 1][k];
}
function encodePerm(p) {
  const n = p.length;
  let rank = 0;
  for (let i = 0; i < n; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) cnt++;
    rank += cnt * FACT[n - 1 - i];
  }
  return rank;
}
function decodePerm(rank, n) {
  const elems = [];
  for (let i = 0; i < n; i++) elems.push(i);
  const out = new Array(n);
  for (let pos = 0; pos < n; pos++) {
    const fct = FACT[n - 1 - pos];
    const idx = (rank / fct) | 0;
    rank -= idx * fct;
    out[pos] = elems.splice(idx, 1)[0];
  }
  return out;
}
function twistOf(co) {
  let t = 0;
  for (let i = 0; i < 7; i++) t += co[i] * POW3[i];
  return t;
}
function flipOf(eo) {
  let t = 0;
  for (let i = 0; i < 11; i++) t += eo[i] * POW2[i];
  return t;
}
function sliceOf(ep) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) pos.push(i);
  return BINOM[pos[0]][1] + BINOM[pos[1]][2] + BINOM[pos[2]][3] + BINOM[pos[3]][4];
}
function slicePositions(rank) {
  const pos = new Array(4);
  for (let k = 4; k >= 1; k--) {
    let n = k - 1;
    while (n < 11 && BINOM[n + 1][k] <= rank) n++;
    pos[k - 1] = n;
    rank -= BINOM[n][k];
  }
  return pos;
}

// ---- move tables, derived from cubie representatives ----
const twistMove = new Uint16Array(2187 * 18);
const flipMove = new Uint16Array(2048 * 18);
const sliceMove = new Uint16Array(495 * 18);
const cornerMove = new Uint16Array(40320 * 10);
const udEdgeMove = new Uint16Array(40320 * 10);
const slicePermMove = new Uint16Array(24 * 10);

for (let t = 0; t < 2187; t++) {
  const co = new Array(8);
  let x = t, sum = 0;
  for (let i = 0; i < 7; i++) { co[i] = x % 3; sum += co[i]; x = (x / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
  for (let m = 0; m < 18; m++) {
    const mv = MOVES[m];
    const co2 = new Array(8);
    for (let to = 0; to < 8; to++) co2[to] = (co[mv.cp[to]] + mv.co[to]) % 3;
    twistMove[t * 18 + m] = twistOf(co2);
  }
}
for (let t = 0; t < 2048; t++) {
  const eo = new Array(12);
  let sum = 0;
  for (let i = 0; i < 11; i++) { eo[i] = (t >> i) & 1; sum += eo[i]; }
  eo[11] = sum & 1;
  for (let m = 0; m < 18; m++) {
    const mv = MOVES[m];
    const eo2 = new Array(12);
    for (let to = 0; to < 12; to++) eo2[to] = (eo[mv.ep[to]] + mv.eo[to]) & 1;
    flipMove[t * 18 + m] = flipOf(eo2);
  }
}
for (let s = 0; s < 495; s++) {
  const pos = slicePositions(s);
  const ep = new Array(12).fill(-1);
  for (let i = 0; i < 4; i++) ep[pos[i]] = 8 + i;
  let nxt = 0;
  for (let i = 0; i < 12; i++) if (ep[i] < 0) ep[i] = nxt++;
  for (let m = 0; m < 18; m++) {
    const mv = MOVES[m];
    const ep2 = new Array(12);
    for (let to = 0; to < 12; to++) ep2[to] = ep[mv.ep[to]];
    sliceMove[s * 18 + m] = sliceOf(ep2);
  }
}
for (let c = 0; c < 40320; c++) {
  const cp = decodePerm(c, 8);
  for (let j = 0; j < 10; j++) {
    const mv = MOVES[P2[j]];
    const cp2 = new Array(8);
    for (let to = 0; to < 8; to++) cp2[to] = cp[mv.cp[to]];
    cornerMove[c * 10 + j] = encodePerm(cp2);
  }
}
for (let c = 0; c < 40320; c++) {
  const perm = decodePerm(c, 8);
  const ep = perm.concat([8, 9, 10, 11]);
  for (let j = 0; j < 10; j++) {
    const mv = MOVES[P2[j]];
    const ep2 = new Array(12);
    for (let to = 0; to < 12; to++) ep2[to] = ep[mv.ep[to]];
    udEdgeMove[c * 10 + j] = encodePerm(ep2.slice(0, 8));
  }
}
for (let c = 0; c < 24; c++) {
  const perm = decodePerm(c, 4);
  const ep = [0, 1, 2, 3, 4, 5, 6, 7, 8 + perm[0], 8 + perm[1], 8 + perm[2], 8 + perm[3]];
  for (let j = 0; j < 10; j++) {
    const mv = MOVES[P2[j]];
    const ep2 = new Array(12);
    for (let to = 0; to < 12; to++) ep2[to] = ep[mv.ep[to]];
    slicePermMove[c * 10 + j] = encodePerm([ep2[8] - 8, ep2[9] - 8, ep2[10] - 8, ep2[11] - 8]);
  }
}

// ---- pruning tables by BFS from the goal ----
function buildPrune(nA, nB, moveA, moveB, nMoves, goalA, goalB) {
  const table = new Uint8Array(nA * nB).fill(255);
  const queue = new Int32Array(nA * nB);
  let head = 0, tail = 0;
  const start = goalA * nB + goalB;
  table[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const cur = queue[head++];
    const a = (cur / nB) | 0;
    const b = cur - a * nB;
    const d = table[cur] + 1;
    const aBase = a * nMoves, bBase = b * nMoves;
    for (let mi = 0; mi < nMoves; mi++) {
      const idx = moveA[aBase + mi] * nB + moveB[bBase + mi];
      if (table[idx] === 255) {
        table[idx] = d;
        queue[tail++] = idx;
      }
    }
  }
  return table;
}
const pruneTS = buildPrune(2187, 495, twistMove, sliceMove, 18, 0, 494);
const pruneFS = buildPrune(2048, 495, flipMove, sliceMove, 18, 0, 494);
const pruneTF = buildPrune(2187, 2048, twistMove, flipMove, 18, 0, 0);
const pruneCS = buildPrune(40320, 24, cornerMove, slicePermMove, 10, 0, 0);
const pruneUS = buildPrune(40320, 24, udEdgeMove, slicePermMove, 10, 0, 0);

// ---- search ----
let nodesLeft = 0;
let aborted = false;
let stopFirst = false;
let bestLen = Infinity;
let bestSeq = null;
let d1cur = 0;
let curCubie = null;
const phase1Moves = [];
const phase2Moves = [];

function phase2DFS(cP, uP, sP, depth, lastFace) {
  if (aborted) return;
  if (cP === 0 && uP === 0 && sP === 0) {
    const total = d1cur + depth;
    if (total < bestLen) {
      bestLen = total;
      bestSeq = phase1Moves.concat(phase2Moves);
      if (stopFirst) aborted = true;
    }
    return;
  }
  const hCS = pruneCS[cP * 24 + sP];
  const hUS = pruneUS[uP * 24 + sP];
  const h = hCS > hUS ? hCS : hUS;
  const bound = bestLen === Infinity ? d1cur + 21 : bestLen;
  if (d1cur + depth + h >= bound) return;
  if (--nodesLeft < 0) { aborted = true; return; }
  for (let j = 0; j < 10; j++) {
    const mv = P2[j];
    const face = (mv / 3) | 0;
    if (face === lastFace) continue;
    if (lastFace >= 0 && face === (lastFace < 3 ? lastFace + 3 : lastFace - 3) && face < lastFace) continue;
    const ncP = cornerMove[cP * 10 + j];
    const nuP = udEdgeMove[uP * 10 + j];
    const nsP = slicePermMove[sP * 10 + j];
    const chCS = pruneCS[ncP * 24 + nsP];
    const chUS = pruneUS[nuP * 24 + nsP];
    const ch = chCS > chUS ? chCS : chUS;
    if (d1cur + depth + 1 + ch >= bound) continue;
    phase2Moves.push(mv);
    phase2DFS(ncP, nuP, nsP, depth + 1, face);
    phase2Moves.pop();
    if (aborted) return;
    const bound2 = bestLen === Infinity ? d1cur + 21 : bestLen;
    if (d1cur + depth + h >= bound2) return;
  }
}

function tryPhase2(lastFace) {
  let cub = curCubie;
  for (const m of phase1Moves) cub = applyMove(cub, m);
  const cP = encodePerm(cub.cp);
  const uP = encodePerm(cub.ep.slice(0, 8));
  const sP = encodePerm([cub.ep[8] - 8, cub.ep[9] - 8, cub.ep[10] - 8, cub.ep[11] - 8]);
  const hCS = pruneCS[cP * 24 + sP];
  const hUS = pruneUS[uP * 24 + sP];
  const lb2 = hCS > hUS ? hCS : hUS;
  if (d1cur + lb2 >= bestLen) return;
  phase2Moves.length = 0;
  phase2DFS(cP, uP, sP, 0, lastFace);
}

function phase1DFS(tw, fl, sl, depth, lastFace) {
  if (aborted) return;
  if (tw === 0 && fl === 0 && sl === 494) {
    if (depth === d1cur) tryPhase2(lastFace);
    return;
  }
  if (depth === d1cur) return;
  const hTS = pruneTS[tw * 495 + sl];
  const hFS = pruneFS[fl * 495 + sl];
  const hTF = pruneTF[tw * 2048 + fl];
  const h = Math.max(hTS, hFS, hTF);
  if (depth + h > d1cur) return;
  if (--nodesLeft < 0) { aborted = true; return; }
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === lastFace) continue;
    if (lastFace >= 0 && face === (lastFace < 3 ? lastFace + 3 : lastFace - 3) && face < lastFace) continue;
    const ntw = twistMove[tw * 18 + m];
    const nfl = flipMove[fl * 18 + m];
    const nsl = sliceMove[sl * 18 + m];
    const chTS = pruneTS[ntw * 495 + nsl];
    const chFS = pruneFS[nfl * 495 + nsl];
    const chTF = pruneTF[ntw * 2048 + nfl];
    const ch = Math.max(chTS, chFS, chTF);
    if (depth + 1 + ch > d1cur) continue;
    phase1Moves.push(m);
    phase1DFS(ntw, nfl, nsl, depth + 1, face);
    phase1Moves.pop();
    if (aborted) return;
  }
}

function solveCubie(cub, budget) {
  curCubie = cub;
  bestLen = Infinity;
  bestSeq = null;
  nodesLeft = budget;
  aborted = false;
  stopFirst = false;
  phase1Moves.length = 0;
  const tw = twistOf(cub.co);
  const fl = flipOf(cub.eo);
  const sl = sliceOf(cub.ep);
  const hTS = pruneTS[tw * 495 + sl];
  const hFS = pruneFS[fl * 495 + sl];
  const hTF = pruneTF[tw * 2048 + fl];
  const lb1 = Math.max(hTS, hFS, hTF);
  for (d1cur = lb1; d1cur <= 12 && d1cur < bestLen && !aborted; d1cur++) {
    phase1DFS(tw, fl, sl, 0, -1);
  }
  const used = budget - Math.max(nodesLeft, 0);
  if (bestSeq === null) {
    // Fallback: first-solution search with a generous budget so a valid answer always exists.
    nodesLeft = 200000000;
    aborted = false;
    stopFirst = true;
    for (d1cur = lb1; d1cur <= 12 && bestSeq === null; d1cur++) {
      phase1DFS(tw, fl, sl, 0, -1);
    }
    stopFirst = false;
  }
  return { seq: bestSeq, used };
}

const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// Inverse cubie: solving it and inverting the move sequence solves the original.
function invertCubie(cub) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp[cub.cp[i]] = i;
    co[cub.cp[i]] = (3 - cub.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[cub.ep[i]] = i;
    eo[cub.ep[i]] = cub.eo[i];
  }
  return { cp, co, ep, eo };
}
function invertSeq(seq) {
  return seq.slice().reverse().map((m) => {
    const p = m % 3;
    return ((m / 3) | 0) * 3 + (p === 1 ? 1 : 2 - p);
  });
}

// Whole-cube rotations, used to solve the same cube with a different UD axis.
// Facelet geometry in 3D: x right (R), y up (U), z front (F).
const LETTER_NORMAL = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
const FACELET_GEO = [];
const GEO_MAP = new Map();
for (let face = 0; face < 6; face++) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let pos, n;
      if (face === 0) { pos = [c - 1, 1, r - 1]; n = [0, 1, 0]; }
      else if (face === 1) { pos = [1, 1 - r, 1 - c]; n = [1, 0, 0]; }
      else if (face === 2) { pos = [c - 1, 1 - r, 1]; n = [0, 0, 1]; }
      else if (face === 3) { pos = [c - 1, -1, 1 - r]; n = [0, -1, 0]; }
      else if (face === 4) { pos = [-1, 1 - r, c - 1]; n = [-1, 0, 0]; }
      else { pos = [1 - c, 1 - r, -1]; n = [0, 0, -1]; }
      GEO_MAP.set(pos.join(',') + '|' + n.join(','), FACELET_GEO.length);
      FACELET_GEO.push({ pos, n });
    }
  }
}
const ROT_A = [[0, 1, 0], [-1, 0, 0], [0, 0, 1]]; // UD axis -> RL axis
const ROT_B = [[1, 0, 0], [0, 0, -1], [0, 1, 0]]; // UD axis -> FB axis
function applyRot(R, v) {
  return [
    R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
    R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
    R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2],
  ];
}
function letterOfNormal(n) {
  for (const L of FACES) {
    const ln = LETTER_NORMAL[L];
    if (ln[0] === n[0] && ln[1] === n[1] && ln[2] === n[2]) return L;
  }
  return 'U';
}
function conjugateFacelets(s, R) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    const g = FACELET_GEO[i];
    const p = applyRot(R, g.pos);
    const n = applyRot(R, g.n);
    const j = GEO_MAP.get(p.join(',') + '|' + n.join(','));
    out[j] = letterOfNormal(applyRot(R, LETTER_NORMAL[s[i]]));
  }
  return out.join('');
}
function mapMovesBack(seq, R) {
  // Inverse rotation is the transpose; a turn maps to the turn of the rotated face, same power.
  const Rt = [[R[0][0], R[1][0], R[2][0]], [R[0][1], R[1][1], R[2][1]], [R[0][2], R[1][2], R[2][2]]];
  return seq.map((m) => {
    const faceLetter = FACES[(m / 3) | 0];
    const orig = letterOfNormal(applyRot(Rt, LETTER_NORMAL[faceLetter]));
    return FACES.indexOf(orig) * 3 + (m % 3);
  });
}
function solvesCubie(cub, seq) {
  let c = cub;
  for (const m of seq) c = applyMove(c, m);
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// ---- main ----
const INPUT = process.argv[2] ?? process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.argv[3] ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const IDS = ['i001', 'i002', 'i003', 'i004', 'i005', 'i006', 'i007', 'i008', 'i009', 'i010'];
const BASE_BUDGET = 2000000;
const CAP_BUDGET = 6000000;
let carry = 0;
for (const id of IDS) {
  let text = '';
  try {
    text = readFileSync(join(INPUT, id, 'cube.txt'), 'utf8');
  } catch {
    text = '';
  }
  const m = /[URFDLB]{54}/.exec(text);
  const cub = m ? fromFacelets(m[0]) : null;
  let out = '\n';
  if (cub !== null) {
    const allowance = Math.min(CAP_BUDGET, BASE_BUDGET + carry);
    const s = m[0];
    const conjA = fromFacelets(conjugateFacelets(s, ROT_A));
    const conjB = fromFacelets(conjugateFacelets(s, ROT_B));
    const cands = [
      { cub, map: (q) => q, share: 0.3 },
      { cub: invertCubie(cub), map: invertSeq, share: 0.2 },
      { cub: conjA, map: (q) => mapMovesBack(q, ROT_A), share: 0.15 },
      { cub: conjB, map: (q) => mapMovesBack(q, ROT_B), share: 0.15 },
      { cub: invertCubie(conjA), map: (q) => mapMovesBack(invertSeq(q), ROT_A), share: 0.1 },
      { cub: invertCubie(conjB), map: (q) => mapMovesBack(invertSeq(q), ROT_B), share: 0.1 },
    ];
    let seq = null;
    let used = 0;
    let leftover = 0;
    for (const cd of cands) {
      const budget = Math.floor(allowance * cd.share) + leftover;
      if (budget <= 0 || cd.cub === null) continue;
      const res = solveCubie(cd.cub, budget);
      used += res.used;
      leftover = budget - res.used;
      if (res.seq !== null) {
        const cand = cd.map(res.seq);
        if (solvesCubie(cub, cand) && (seq === null || cand.length < seq.length)) seq = cand;
      }
    }
    carry = BASE_BUDGET + carry - used;
    if (seq !== null) out = seq.map(moveName).join(' ') + '\n';
  }
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), out);
}
