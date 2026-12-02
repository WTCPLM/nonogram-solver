// Fast exact nonogram solver, written for this entry.
// Line solving by forward/backward DP over block placements, with reusable
// scratch buffers (no per-call allocation); constraint propagation over
// dirty rows/columns; probing (each unknown cell tried both ways); and
// depth-first search guided by exact per-line placement-count marginals.
// Pure and deterministic: work is counted in line solves, never the clock;
// iteration order is fixed and there is no randomness, so two runs on the
// same set write byte-identical answers.
export const UNKNOWN = 0;
export const FILLED = 1;
export const EMPTY = 2;

export function makePuzzle(width, height, rows, cols) {
  return { width, height, rows, cols };
}

export function readPuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return makePuzzle(width, height, rows, cols);
}

export function lineClue(cells) {
  const out = [];
  let run = 0;
  for (const c of cells) {
    if (c === FILLED) run++;
    else if (run > 0) { out.push(run); run = 0; }
  }
  if (run > 0) out.push(run);
  return out;
}

export function verify(puzzle, grid) {
  const { width: W, height: H, rows, cols } = puzzle;
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < H; y++) if (!same(lineClue(grid.subarray(y * W, (y + 1) * W)), rows[y])) return false;
  for (let x = 0; x < W; x++) {
    const col = new Array(H);
    for (let y = 0; y < H; y++) col[y] = grid[y * W + x];
    if (!same(lineClue(col), cols[x])) return false;
  }
  return true;
}

// ---- one line solved exactly, with reusable scratch buffers ----
// line: array-like of length L with values UNKNOWN/FILLED/EMPTY.
// out: Int8Array length L, receives the resolved line (forced values, else
// the input value). Returns false when no placement fits the clue.
export class LineSolver {
  constructor(maxL, maxK) {
    this.fwd = new Uint8Array((maxK + 1) * (maxL + 1));
    this.bwd = new Uint8Array((maxK + 1) * (maxL + 1));
    this.preF = new Int32Array(maxL + 1);
    this.preE = new Int32Array(maxL + 1);
    this.canEmpty = new Uint8Array(maxL);
    this.fillMark = new Int32Array(maxL + 1);
  }

  solve(line, clue, out) {
    const L = line.length;
    const k = clue.length;
    const W = L + 1;
    const { fwd, bwd, preF, preE, canEmpty, fillMark } = this;
    for (let i = 0; i < L; i++) {
      preF[i + 1] = preF[i] + (line[i] === FILLED ? 1 : 0);
      preE[i + 1] = preE[i] + (line[i] === EMPTY ? 1 : 0);
    }
    const noFilled = (a, b) => preF[b] - preF[a] === 0;
    const noEmpty = (a, b) => preE[b] - preE[a] === 0;
    for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1];
      const base = j * W;
      const prev = (j - 1) * W;
      fwd[base] = 0;
      for (let i = 1; i <= L; i++) {
        let ok = fwd[base + i - 1] === 1 && line[i - 1] !== FILLED;
        if (!ok) {
          const s = i - len;
          if (s >= 0 && noEmpty(s, i)) {
            if (j === 1) ok = fwd[s] === 1;
            else ok = s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1] === 1;
          }
        }
        fwd[base + i] = ok ? 1 : 0;
      }
    }
    if (fwd[k * W + L] !== 1) return false;
    const kBase = k * W;
    for (let i = 0; i <= L; i++) bwd[kBase + i] = noFilled(i, L) ? 1 : 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j];
      const base = j * W;
      const next = (j + 1) * W;
      bwd[base + L] = 0;
      for (let i = L - 1; i >= 0; i--) {
        let ok = line[i] !== FILLED && bwd[base + i + 1] === 1;
        if (!ok) {
          const e = i + len;
          if (e <= L && noEmpty(i, e)) {
            if (j === k - 1) ok = bwd[kBase + e] === 1;
            else ok = e < L && line[e] !== FILLED && bwd[next + e + 1] === 1;
          }
        }
        bwd[base + i] = ok ? 1 : 0;
      }
    }
    for (let c = 0; c < L; c++) {
      if (line[c] === FILLED) { canEmpty[c] = 0; continue; }
      let e = 0;
      for (let j = 0; j <= k; j++) {
        if (fwd[j * W + c] === 1 && bwd[j * W + c + 1] === 1) { e = 1; break; }
      }
      canEmpty[c] = e;
    }
    fillMark.fill(0, 0, L + 1);
    for (let j = 0; j < k; j++) {
      const len = clue[j];
      const prev = j * W;
      const next = (j + 1) * W;
      for (let s = 0; s + len <= L; s++) {
        if (!noEmpty(s, s + len)) continue;
        const left = j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1] === 1;
        if (!left) continue;
        const e = s + len;
        const right = j === k - 1 ? bwd[kBase + e] === 1 : e < L && line[e] !== FILLED && bwd[next + e + 1] === 1;
        if (!right) continue;
        fillMark[s]++;
        fillMark[e]--;
      }
    }
    let run = 0;
    for (let c = 0; c < L; c++) {
      run += fillMark[c];
      const f = run > 0;
      const e = canEmpty[c] === 1;
      if (!f && !e) return false;
      out[c] = f && e ? line[c] : f ? FILLED : EMPTY;
    }
    return true;
  }
}

// ---- counting DP: exact placement counts per line (Float64, exact for
// counts below 2^53). Returns {total, fill} where fill[c] counts the
// placements of `clue` in `line` with cell c filled. ----
export class Counter {
  constructor(maxL, maxK) {
    this.fwd = new Float64Array((maxK + 1) * (maxL + 1));
    this.bwd = new Float64Array((maxK + 1) * (maxL + 1));
    this.preF = new Int32Array(maxL + 1);
    this.preE = new Int32Array(maxL + 1);
    this.fill = new Float64Array(maxL);
  }

  count(line, clue) {
    const L = line.length, k = clue.length, W = L + 1;
    const { fwd, bwd, preF, preE, fill } = this;
    for (let i = 0; i < L; i++) {
      preF[i + 1] = preF[i] + (line[i] === FILLED ? 1 : 0);
      preE[i + 1] = preE[i] + (line[i] === EMPTY ? 1 : 0);
    }
    const noFilled = (a, b) => preF[b] - preF[a] === 0;
    const noEmpty = (a, b) => preE[b] - preE[a] === 0;
    for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1];
      const base = j * W, prev = (j - 1) * W;
      for (let i = 1; i <= L; i++) {
        let v = line[i - 1] !== FILLED ? fwd[base + i - 1] : 0;
        const s = i - len;
        if (s >= 0 && noEmpty(s, i)) {
          if (j === 1) v += fwd[s];
          else if (s >= 1 && line[s - 1] !== FILLED) v += fwd[prev + s - 1];
        }
        fwd[base + i] = v;
      }
    }
    const total = fwd[k * W + L];
    const kBase = k * W;
    for (let i = 0; i <= L; i++) bwd[kBase + i] = noFilled(i, L) ? 1 : 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j];
      const base = j * W, next = (j + 1) * W;
      for (let i = L - 1; i >= 0; i--) {
        let v = line[i] !== FILLED ? bwd[base + i + 1] : 0;
        const e = i + len;
        if (e <= L && noEmpty(i, e)) {
          if (j === k - 1) v += bwd[kBase + e];
          else if (e < L && line[e] !== FILLED) v += bwd[next + e + 1];
        }
        bwd[base + i] = v;
      }
    }
    fill.fill(0, 0, L);
    for (let j = 0; j < k; j++) {
      const len = clue[j];
      const prev = j * W, next = (j + 1) * W;
      for (let s = 0; s + len <= L; s++) {
        if (!noEmpty(s, s + len)) continue;
        const left = j === 0 ? (noFilled(0, s) ? 1 : 0)
          : (s >= 1 && line[s - 1] !== FILLED ? fwd[prev + s - 1] : 0);
        if (!left) continue;
        const e = s + len;
        const right = j === k - 1 ? (noFilled(e, L) ? 1 : 0)
          : (e < L && line[e] !== FILLED ? bwd[next + e + 1] : 0);
        if (!right) continue;
        const w = left * right;
        for (let c = s; c < e; c++) fill[c] += w;
      }
    }
    return { total, fill };
  }
}

// ---- puzzle-level propagation, probing, search ----
export class Solver {
  constructor(puzzle) {
    const { width: W, height: H } = puzzle;
    this.p = puzzle;
    let maxK = 0;
    for (const r of puzzle.rows) maxK = Math.max(maxK, r.length);
    for (const c of puzzle.cols) maxK = Math.max(maxK, c.length);
    this.ls = new LineSolver(Math.max(W, H), maxK);
    this.lineBuf = new Int8Array(Math.max(W, H));
    this.outBuf = new Int8Array(Math.max(W, H));
    this.rowDirty = new Uint8Array(H);
    this.colDirty = new Uint8Array(W);
    this.work = 0; // line solves spent
    this.budget = Infinity;
    this.out = false; // budget exhausted
  }

  // Propagate on grid in place. rowDirty/colDirty name the lines to solve
  // first; all lines are solved when all are flagged (default).
  // Returns 'solved' | 'stuck' | 'contradiction'.
  propagate(grid, rowDirty, colDirty) {
    const { width: W, height: H, rows, cols } = this.p;
    const rd = rowDirty ?? this.rowDirty;
    const cd = colDirty ?? this.colDirty;
    if (!rowDirty) { rd.fill(1); cd.fill(1); }
    const { ls, lineBuf, outBuf } = this;
    for (let more = true; more;) {
      more = false;
      for (let y = 0; y < H; y++) {
        if (!rd[y]) continue;
        rd[y] = 0;
        let unknown = 0;
        for (let x = 0; x < W; x++) { lineBuf[x] = grid[y * W + x]; if (lineBuf[x] === UNKNOWN) unknown++; }
        if (unknown === 0) continue;
        if (++this.work > this.budget) { this.out = true; return 'stuck'; }
        if (!ls.solve(lineBuf.subarray(0, W), rows[y], outBuf)) return 'contradiction';
        for (let x = 0; x < W; x++) {
          if (outBuf[x] !== lineBuf[x]) { grid[y * W + x] = outBuf[x]; cd[x] = 1; more = true; }
        }
      }
      for (let x = 0; x < W; x++) {
        if (!cd[x]) continue;
        cd[x] = 0;
        let unknown = 0;
        for (let y = 0; y < H; y++) { lineBuf[y] = grid[y * W + x]; if (lineBuf[y] === UNKNOWN) unknown++; }
        if (unknown === 0) continue;
        if (++this.work > this.budget) { this.out = true; return 'stuck'; }
        if (!ls.solve(lineBuf.subarray(0, H), cols[x], outBuf)) return 'contradiction';
        for (let y = 0; y < H; y++) {
          if (outBuf[y] !== lineBuf[y]) { grid[y * W + x] = outBuf[y]; rd[y] = 1; more = true; }
        }
      }
    }
    for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
    return verify(this.p, grid) ? 'solved' : 'contradiction';
  }

  // One trial: grid copy with cell set to value, propagated from that
  // cell's row and column only. Returns {grid, status}.
  trial(grid, cell, value) {
    const { width: W, height: H } = this.p;
    const g = grid.slice();
    g[cell] = value;
    const rd = new Uint8Array(H);
    const cd = new Uint8Array(W);
    rd[(cell / W) | 0] = 1;
    cd[cell % W] = 1;
    const status = this.propagate(g, rd, cd);
    return { grid: g, status };
  }

  // Full probing on grid in place: every unknown cell tried both ways; a
  // value that contradicts is ruled out, cells both trials agree on are set.
  probe(grid) {
    let r = this.propagate(grid);
    if (r !== 'stuck' || this.out) return r;
    for (let moved = true; moved && !this.out;) {
      moved = false;
      for (let cell = 0; cell < grid.length; cell++) {
        if (grid[cell] !== UNKNOWN) continue;
        const a = this.trial(grid, cell, FILLED);
        if (this.out) return 'stuck';
        if (a.status === 'solved') { grid.set(a.grid); return 'solved'; }
        const b = this.trial(grid, cell, EMPTY);
        if (this.out) return 'stuck';
        if (b.status === 'solved' && a.status === 'contradiction') { grid.set(b.grid); return 'solved'; }
        if (a.status === 'contradiction' && b.status === 'contradiction') return 'contradiction';
        let changed = false;
        if (a.status === 'contradiction') { grid.set(b.grid); changed = true; }
        else if (b.status === 'contradiction') { grid.set(a.grid); changed = true; }
        else {
          for (let i = 0; i < grid.length; i++) {
            if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) {
              grid[i] = a.grid[i]; changed = true;
            }
          }
          if (changed) {
            r = this.propagate(grid);
            if (r !== 'stuck') return r;
            if (this.out) return 'stuck';
          }
        }
        if (changed) moved = true;
      }
    }
    return 'stuck';
  }
}

function branchCell(puzzle, grid) {
  const { width: W, height: H } = puzzle;
  let best = -1;
  let bestCount = Infinity;
  for (let y = 0; y < H; y++) {
    let n = 0, first = -1;
    for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) { n++; if (first < 0) first = y * W + x; }
    if (n > 0 && n < bestCount) { bestCount = n; best = first; }
  }
  for (let x = 0; x < W; x++) {
    let n = 0, first = -1;
    for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) { n++; if (first < 0) first = y * W + x; }
    if (n > 0 && n < bestCount) { bestCount = n; best = first; }
  }
  return best;
}

// Depth-first search for one solution, with probing at every node.
// opts: {budget (line solves), probe}. Returns {solution, work, complete}.
export function search(puzzle, opts = {}) {
  const { budget = Infinity, probe: probeAll = true } = opts;
  const s = new Solver(puzzle);
  s.budget = budget;
  let solution = null;
  const visit = (grid) => {
    if (solution || s.out) return;
    const status = probeAll ? s.probe(grid) : s.propagate(grid);
    if (s.out || status === 'contradiction') return;
    if (status === 'solved') { solution = grid; return; }
    const cell = branchCell(puzzle, grid);
    for (const v of [FILLED, EMPTY]) {
      const g = grid.slice();
      g[cell] = v;
      visit(g);
      if (solution || s.out) return;
    }
  };
  visit(new Int8Array(puzzle.width * puzzle.height));
  return { solution, work: s.work, complete: !s.out };
}

// Depth-first search guided by exact placement-count marginals: at every
// node the unknown cell whose combined row/column marginal is most extreme
// is branched on, likeliest value first. The marginals only order the
// search (both values are always tried), so the search stays exact.
// Returns {solution, work, complete}.
export function searchMarginal(puzzle, opts = {}) {
  const { budget = Infinity } = opts;
  const s = new Solver(puzzle);
  s.budget = budget;
  const { width: W, height: H, rows, cols } = puzzle;
  let maxK = 0;
  for (const r of rows) maxK = Math.max(maxK, r.length);
  for (const c of cols) maxK = Math.max(maxK, c.length);
  const counter = new Counter(Math.max(W, H), maxK);
  const lineBuf = new Int8Array(Math.max(W, H));
  const probs = new Float64Array(W * H);
  let solution = null;

  function pickCell(grid) {
    for (let i = 0; i < probs.length; i++) probs[i] = 0.5;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) lineBuf[x] = grid[y * W + x];
      const { total, fill } = counter.count(lineBuf.subarray(0, W), rows[y]);
      if (total <= 0) continue;
      for (let x = 0; x < W; x++) {
        const cell = y * W + x;
        if (grid[cell] !== UNKNOWN) continue;
        const pr = fill[x] / total;
        const o = (probs[cell] / (1 - probs[cell])) * (pr / (1 - pr));
        probs[cell] = o / (1 + o);
      }
      s.work += 1;
    }
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) lineBuf[y] = grid[y * W + x];
      const { total, fill } = counter.count(lineBuf.subarray(0, H), cols[x]);
      if (total <= 0) continue;
      for (let y = 0; y < H; y++) {
        const cell = y * W + x;
        if (grid[cell] !== UNKNOWN) continue;
        const pr = fill[y] / total;
        const o = (probs[cell] / (1 - probs[cell])) * (pr / (1 - pr));
        probs[cell] = o / (1 + o);
      }
      s.work += 1;
    }
    let best = -1, bestD = -1, bestP = 0.5;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] !== UNKNOWN) continue;
      const d = Math.abs(probs[i] - 0.5);
      if (d > bestD) { bestD = d; best = i; bestP = probs[i]; }
    }
    if (best < 0) return null;
    return { cell: best, p: bestP };
  }

  const visit = (grid) => {
    if (solution || s.out) return;
    const status = s.propagate(grid);
    if (s.out || status === 'contradiction') return;
    if (status === 'solved') { solution = grid; return; }
    const pick = pickCell(grid);
    if (!pick || s.out) return;
    const likely = pick.p >= 0.5 ? FILLED : EMPTY;
    const other = likely === FILLED ? EMPTY : FILLED;
    for (const v of [likely, other]) {
      const g = grid.slice();
      g[pick.cell] = v;
      visit(g);
      if (solution || s.out) return;
    }
  };
  visit(new Int8Array(W * H));
  return { solution, work: s.work, complete: !s.out };
}
